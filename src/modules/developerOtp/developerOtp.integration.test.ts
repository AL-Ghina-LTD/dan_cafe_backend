import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

import type { Express } from 'express';
import { Client } from 'pg';
import { io as connectSocket } from 'socket.io-client';

import { TAQNYAT_TOKEN_ENV } from '../auth/sms/smsConfig';
import { TAQNYAT_MESSAGES_URL } from '../auth/sms/taqnyatSmsProvider';

/**
 * Real app, real PostgreSQL, NODE_ENV=production, fake Taqnyat. Runs only when this points at an
 * EMPTY local throwaway database, for example:
 *   docker run --rm -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55443:5432 postgres:16-alpine
 *   DEVELOPER_OTP_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55443/postgres
 */
const DATABASE_URL = process.env.DEVELOPER_OTP_TEST_DATABASE_URL;

const HOST = 'api.developer-otp.test';
const ADMIN = { email: 'admin@example.com', password: 'Throwaway-Pass-123' };
const OTP = '482913';
const PK = '+923001234567';
const SA = '+966501112233';
const CUSTOMER = '+966509998877';
const BASE = '/api/admin/developer-otp';

const loadSockets = () => require('../../sockets') as typeof import('../../sockets');

interface Reply {
  status: number;
  body: any;
  text: string;
}

describe('Developer OTP in production mode', { skip: !DATABASE_URL, timeout: 120_000 }, () => {
  const envBackup = { ...process.env };
  const realFetch = globalThis.fetch;
  const consoleBackup = { log: console.log, error: console.error, warn: console.warn };
  const sms: Array<{ to: string; body: string }> = [];
  const output: string[] = [];
  let db: Client;
  let port: number;
  let server: import('node:http').Server;
  let admin: string;

  async function call(
    method: string,
    url: string,
    options: { body?: unknown; token?: string; ip?: string; headers?: Record<string, string> } = {},
  ): Promise<Reply> {
    const reply = await new Promise<Reply>((resolve, reject) => {
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port,
          method,
          path: url,
          headers: {
            Host: HOST,
            'Content-Type': 'application/json',
            'X-Forwarded-For': options.ip ?? '203.0.113.1',
            ...(options.token && { Authorization: `Bearer ${options.token}` }),
            ...options.headers,
          },
        },
        (res) => {
          let text = '';
          res.on('data', (chunk) => (text += chunk));
          res.on('end', () =>
            resolve({ status: res.statusCode ?? 0, text, body: text ? JSON.parse(text) : null }),
          );
        },
      );
      req.on('error', reject);
      req.end(options.body === undefined ? undefined : JSON.stringify(options.body));
    });
    // Holds for every response in this file: no code or hash ever leaves the server.
    assert.doesNotMatch(reply.text, /otpHash|codeHash|devOtp|482913|907215/);
    return reply;
  }

  const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
  const requestOtp = (phone: string, extra: Parameters<typeof call>[2] = {}) =>
    call('POST', '/api/auth/customer/otp/request', { body: { phone }, ...extra });
  const verify = (challengeId: string, otp: string, phone = PK) =>
    call('POST', '/api/auth/customer/otp/verify', { body: { challengeId, otp, phone } });
  const me = (token: string) => call('GET', '/api/auth/me', { token });
  const setEnabled = (enabled: boolean) =>
    call('PUT', `${BASE}/settings`, { token: admin, body: { enabled } });

  async function addEntry(phone: string, otp = OTP): Promise<string> {
    const reply = await call('POST', `${BASE}/entries`, {
      token: admin,
      body: { phone, label: 'QA', otp },
    });
    assert.equal(reply.status, 201, reply.text);
    return reply.body.data.entry.id;
  }

  async function login(phone: string, otp = OTP) {
    const challenge = await requestOtp(phone);
    assert.equal(challenge.status, 200, challenge.text);
    const reply = await verify(challenge.body.data.challengeId, otp, phone);
    assert.equal(reply.status, 200, reply.text);
    const token = reply.body.data.accessToken as string;
    assert.equal((await me(token)).status, 200);
    return { token, refreshToken: reply.body.data.refreshToken as string, userId: reply.body.data.user.id as string };
  }

  async function smsLogin(phone: string) {
    const challenge = await requestOtp(phone);
    assert.equal(challenge.status, 200, challenge.text);
    const reply = await verify(challenge.body.data.challengeId, sms.at(-1)!.body.match(/\d{6}/)![0], phone);
    assert.equal(reply.status, 200, reply.text);
    return reply.body.data as { accessToken: string; user: { id: string } };
  }

  async function assertSessionEnded(session: { token: string; refreshToken: string }) {
    assert.equal((await me(session.token)).status, 403);
    const refresh = await call('POST', '/api/auth/token/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    assert.ok([401, 403].includes(refresh.status), `refresh ${refresh.status}`);
  }

  before(async () => {
    const url = new URL(DATABASE_URL!);
    assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'use a local throwaway database');
    db = new Client(DATABASE_URL);
    await db.connect();
    const tables = await q("select 1 from information_schema.tables where table_schema = 'public'");
    assert.equal(tables.length, 0, 'the database must be empty');

    const root = path.resolve(__dirname, '../../..');
    const migrations = path.join(root, 'prisma/organization/migrations');
    for (const entry of readdirSync(migrations, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) {
        const sql = readFileSync(path.join(migrations, entry.name, 'migration.sql'), 'utf8');
        await db.query(sql.replace(/^\uFEFF/, ''));
      }
    }

    Object.assign(process.env, {
      DATABASE_URL,
      ORGANIZATION_DATABASE_URL: DATABASE_URL,
      PLATFORM_DATABASE_URL: DATABASE_URL,
      PLATFORM_API_HOSTNAMES: HOST,
      ORG_JWT_SECRET: 'throwaway-secret-min-16-chars',
      OTP_PEPPER: 'throwaway-pepper-min-16-chars',
      ORGANIZATION_ADMIN_EMAIL: ADMIN.email,
      ORGANIZATION_ADMIN_PASSWORD: ADMIN.password,
      ORGANIZATION_ADMIN_FULL_NAME: 'Test Admin',
      SMS_PROVIDER: 'taqnyat',
      [TAQNYAT_TOKEN_ENV]: 'fake-token',
      TAQNYAT_USE_TEMPLATES: 'false',
      OTP_ALLOWED_COUNTRIES: 'SA,PK',
      OTP_DEV_MODE: 'true', // removed setting: must have no effect
      TRUST_PROXY: '1',
    });
    const seed = spawnSync(
      process.execPath,
      ['--require', 'ts-node/register/transpile-only', 'prisma/organization/seed.ts'],
      { cwd: root, env: { ...process.env, NODE_ENV: 'development' }, encoding: 'utf8' },
    );
    assert.equal(seed.status, 0, seed.stderr);

    process.env.NODE_ENV = 'production';
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), TAQNYAT_MESSAGES_URL);
      const message = JSON.parse(String(init?.body));
      sms.push({ to: String(message.recipients), body: message.body });
      return new Response(JSON.stringify({ statusCode: 201, messageId: 1 }), { status: 201 });
    };
    for (const method of ['log', 'error', 'warn'] as const) {
      console[method] = (...args: unknown[]) => void output.push(args.map(String).join(' '));
    }

    // Loaded here, not at the top: these modules read the environment prepared above.
    const app = (require('../../server') as { default: Express }).default;
    const { initializeSocketIo } = loadSockets();
    server = app.listen(0, '127.0.0.1');
    initializeSocketIo(server);
    await new Promise((resolve) => server.once('listening', resolve));
    port = (server.address() as AddressInfo).port;

    const staff = await call('POST', '/api/auth/staff/login', { body: ADMIN });
    assert.equal(staff.status, 200, staff.text);
    admin = staff.body.data.accessToken;
  });

  beforeEach(async () => {
    Object.assign(process.env, {
      DEVELOPER_OTP_ENABLED: 'true',
      OTP_RESEND_COOLDOWN_SECONDS: '0',
      OTP_PHONE_HOURLY_LIMIT: '1000',
      OTP_IP_HOURLY_LIMIT: '1000',
    });
    sms.length = 0;
    await db.query('delete from developer_otp_entries; delete from developer_otp_audits; delete from otp_challenges');
    await db.query('delete from users where phone_e164 is not null or is_developer_account');
    await db.query('update developer_otp_settings set enabled = false');
  });

  after(async () => {
    Object.assign(console, consoleBackup);
    globalThis.fetch = realFetch;
    process.env = envBackup;
    if (server) {
      await loadSockets().closeSocketIo();
      server.closeAllConnections();
      server.close();
      await (require('../../config/database') as typeof import('../../config/database')).disconnectPrisma();
    }
    await db?.end();
  });

  it('is off by default and works once an admin enables it', async () => {
    const initial = await call('GET', `${BASE}/settings`, { token: admin });
    assert.deepEqual(initial.body.data, { available: true, enabled: false });
    await addEntry(PK);
    await addEntry(SA);
    assert.equal((await requestOtp(PK)).body.error, 'AUTH_INVALID_PHONE');
    assert.equal((await requestOtp(SA)).body.error, 'AUTH_ACCOUNT_NOT_AVAILABLE');

    assert.equal((await setEnabled(true)).status, 200);
    for (const phone of [PK, SA]) {
      const session = await login(phone);
      const [user] = await q('select is_developer_account, status from users where id = $1', [session.userId]);
      assert.deepEqual(user, { is_developer_account: true, status: 'ACTIVE' });
      const again = await login(phone);
      assert.equal(again.userId, session.userId);
      // Normal token rotation still works.
      const refreshed = await call('POST', '/api/auth/token/refresh', {
        body: { refreshToken: again.refreshToken },
      });
      assert.equal(refreshed.status, 200, refreshed.text);
      assert.equal((await me(refreshed.body.data.accessToken)).status, 200);
    }
    assert.equal(sms.length, 0);
  });

  it('stays closed without the server flag, whatever the admin switch says', async () => {
    await addEntry(PK);
    await setEnabled(true);
    const session = await login(PK);
    const pending = (await requestOtp(PK)).body.data.challengeId;

    process.env.DEVELOPER_OTP_ENABLED = 'false';
    assert.equal((await me(session.token)).status, 403);
    assert.equal((await requestOtp(PK)).status, 400);
    assert.equal((await verify(pending, OTP)).status, 403);
    assert.equal((await setEnabled(true)).body.error, 'DEVELOPER_OTP_NOT_AVAILABLE');
    // Switching off and cleaning up always work.
    assert.deepEqual((await setEnabled(false)).body.data, { available: false, enabled: false });
  });

  it('sends every other Saudi customer a real SMS and rejects unlisted Pakistani numbers', async () => {
    await addEntry(PK);
    await setEnabled(true);
    const arabic = await requestOtp(CUSTOMER);
    assert.deepEqual(Object.keys(arabic.body.data).sort(), ['challengeId', 'expiresIn', 'retryAfter']);
    assert.match(sms[0]!.body, /^رمز التحقق/);
    await requestOtp(CUSTOMER, { headers: { 'Accept-Language': 'en' } });
    assert.match(sms[1]!.body, /^Your Dan Cafe verification code/);
    assert.ok(sms.every((message) => message.to === CUSTOMER.slice(1)));

    // The developer code is useless on a normal number.
    const challenge = await requestOtp(CUSTOMER);
    assert.equal((await verify(challenge.body.data.challengeId, OTP, CUSTOMER)).status, 401);
    const customer = await smsLogin(CUSTOMER);
    const [user] = await q('select is_developer_account from users where id = $1', [customer.user.id]);
    assert.equal(user.is_developer_account, false);

    const count = sms.length;
    for (const phone of ['+923007654321', '923007654321', '+923001234568', '03001234567']) {
      assert.equal((await requestOtp(phone)).body.error, 'AUTH_INVALID_PHONE', phone);
    }
    assert.equal(sms.length, count);
  });

  it('allows only administrators to manage it', async () => {
    const id = await addEntry(PK);
    await setEnabled(true);
    const developer = await login(PK);
    const customer = await smsLogin(CUSTOMER);
    const routes: Array<[string, string, unknown?]> = [
      ['GET', '/settings'],
      ['PUT', '/settings', { enabled: false }],
      ['GET', '/entries'],
      ['POST', '/entries', { phone: SA, label: 'x', otp: '907215' }],
      ['PATCH', `/entries/${id}`, { isActive: false }],
      ['PUT', `/entries/${id}/otp`, { otp: '907215' }],
      ['DELETE', `/entries/${id}`],
      ['GET', '/audits'],
    ];
    const attempt = async (token: string | undefined, expected: number, who: string) => {
      for (const [method, route, body] of routes) {
        const reply = await call(method, BASE + route, { body, token });
        assert.equal(reply.status, expected, `${who} ${method} ${route}`);
      }
    };
    await attempt(undefined, 401, 'anonymous');
    await attempt('not-a-token', 401, 'bad token');
    await attempt(customer.accessToken, 403, 'customer');
    await attempt(developer.token, 403, 'developer');

    // Roles come from the database, so the admin's own token stops working when demoted.
    const demote = "update user_roles set role_id = (select id from roles where key = $1) where user_id = (select id from users where email = $2)";
    for (const role of ['MANAGER', 'EMPLOYEE']) {
      await db.query(demote, [role, ADMIN.email]);
      try {
        await attempt(admin, 403, role);
      } finally {
        await db.query(demote, ['ADMIN', ADMIN.email]);
      }
    }
    // A developer account given a staff role gains nothing.
    await db.query("insert into user_roles (id, user_id, role_id) select gen_random_uuid(), $1, id from roles where key = 'ADMIN'", [developer.userId]);
    await attempt(developer.token, 403, 'developer with staff role');
    const challenge = await requestOtp(PK);
    assert.equal((await verify(challenge.body.data.challengeId, OTP)).body.error, 'AUTH_ACCOUNT_NOT_AVAILABLE');

    assert.equal((await q('select 1 from developer_otp_entries where is_active')).length, 1);
  });

  it('never takes over an existing customer, closed, or staff account', async () => {
    const customer = await smsLogin(CUSTOMER);
    const add = (phone: string) =>
      call('POST', `${BASE}/entries`, { token: admin, body: { phone, label: 'x', otp: OTP } });
    assert.equal((await add('0509998877')).body.error, 'DEVELOPER_PHONE_IN_USE');

    await db.query('update users set deleted_at = now() where id = $1', [customer.user.id]);
    assert.equal((await add(CUSTOMER)).body.error, 'DEVELOPER_PHONE_IN_USE');

    await db.query("update users set phone_e164 = '+966508887766' where email = $1", [ADMIN.email]);
    try {
      assert.equal((await add('+966508887766')).body.error, 'DEVELOPER_PHONE_IN_USE');
      const id = await addEntry(PK);
      const move = await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { phone: '+966508887766' } });
      assert.equal(move.body.error, 'DEVELOPER_PHONE_IN_USE');
    } finally {
      await db.query('update users set phone_e164 = null where email = $1', [ADMIN.email]);
    }

    // Even if a real account somehow appears on a listed number, both steps refuse it.
    await addEntry(SA);
    await setEnabled(true);
    const pending = (await requestOtp(SA)).body.data.challengeId;
    await db.query("insert into users (id, phone_e164, status, updated_at) values (gen_random_uuid(), $1, 'ACTIVE', now())", [SA]);
    assert.equal((await requestOtp(SA)).body.error, 'AUTH_ACCOUNT_NOT_AVAILABLE');
    assert.equal((await verify(pending, OTP, SA)).body.error, 'AUTH_ACCOUNT_NOT_AVAILABLE');
  });

  it('cannot race a customer who is signing up with the same number', async () => {
    await setEnabled(true);
    for (let i = 0; i < 8; i += 1) {
      const phone = `+96650333440${i}`;
      const challenge = await requestOtp(phone);
      const code = sms.at(-1)!.body.match(/\d{6}/)![0];
      const [signup, entry] = await Promise.all([
        verify(challenge.body.data.challengeId, code, phone),
        call('POST', `${BASE}/entries`, { token: admin, body: { phone, label: 'x', otp: OTP } }),
      ]);
      assert.equal([signup.status === 200, entry.status === 201].filter(Boolean).length, 1, `${signup.text} ${entry.text}`);
    }
  });

  it('uses each login challenge once and only while valid', async () => {
    await addEntry(PK);
    await setEnabled(true);
    const first = (await requestOtp(PK)).body.data.challengeId;
    const second = (await requestOtp(PK)).body.data.challengeId;
    assert.equal((await verify(first, OTP)).body.error, 'AUTH_OTP_ALREADY_USED');
    assert.equal((await verify(second, OTP, SA)).body.error, 'AUTH_PHONE_MISMATCH');
    const both = await Promise.all([verify(second, OTP), verify(second, OTP)]);
    assert.deepEqual(both.map((reply) => reply.status).sort(), [200, 400]);

    const expired = (await requestOtp(PK)).body.data.challengeId;
    await db.query("update otp_challenges set expires_at = now() - interval '1 second' where id = $1", [expired]);
    assert.equal((await verify(expired, OTP)).body.error, 'AUTH_OTP_EXPIRED');
  });

  it('applies the same request limits as customers, per phone and per network', async () => {
    await addEntry(PK);
    await addEntry(SA);
    await setEnabled(true);
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '60';
    assert.equal((await requestOtp(PK)).status, 200);
    assert.equal((await requestOtp(PK)).body.error, 'AUTH_OTP_RESEND_TOO_SOON');

    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.OTP_PHONE_HOURLY_LIMIT = '3';
    assert.equal((await requestOtp(PK)).status, 200);
    assert.equal((await requestOtp(PK)).status, 200);
    assert.equal((await requestOtp(PK)).body.error, 'AUTH_OTP_RATE_LIMITED');

    process.env.OTP_IP_HOURLY_LIMIT = '3';
    assert.equal((await requestOtp(SA)).body.error, 'AUTH_OTP_RATE_LIMITED');
    assert.equal((await requestOtp(SA, { ip: '203.0.113.77' })).status, 200);
  });

  it('limits wrong codes per challenge and locks the entry after ten in a row', async () => {
    const id = await addEntry(PK);
    await setEnabled(true);
    const session = await login(PK);
    const attempts = async (challengeId: string, count: number) => {
      const codes: string[] = [];
      for (let i = 0; i < count; i += 1) codes.push((await verify(challengeId, '000001')).body.error);
      return codes;
    };
    const first = (await requestOtp(PK)).body.data.challengeId;
    assert.deepEqual(await attempts(first, 6), [...Array(5).fill('AUTH_OTP_INVALID'), 'AUTH_OTP_MAX_ATTEMPTS']);
    assert.equal((await verify(first, OTP)).body.error, 'AUTH_OTP_MAX_ATTEMPTS');
    assert.equal((await me(session.token)).status, 200);

    const second = (await requestOtp(PK)).body.data.challengeId;
    assert.deepEqual(await attempts(second, 5), Array(5).fill('AUTH_OTP_INVALID'));
    await assertSessionEnded(session);
    assert.equal((await verify(second, OTP)).status, 400);
    assert.equal((await requestOtp(PK)).status, 400);

    const list = await call('GET', `${BASE}/entries`, { token: admin });
    assert.equal(list.body.data.entries[0].isActive, false);
    assert.ok(list.body.data.entries[0].lockedAt);
    // Editing the label does not unlock it; re-enabling does.
    await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { label: 'New' } });
    assert.equal((await requestOtp(PK)).status, 400);
    const enabled = await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { isActive: true } });
    assert.equal(enabled.body.data.entry.lockedAt, null);
    await login(PK);
  });

  it('ends sessions, live connections, and pending logins on disable, code change, switch-off, and delete', async () => {
    const id = await addEntry(PK);
    await setEnabled(true);
    const edit = (body: unknown) => call('PATCH', `${BASE}/entries/${id}`, { token: admin, body });
    let code = OTP;
    const actions: Array<[string, () => Promise<Reply>, () => Promise<unknown>]> = [
      ['disable', () => edit({ isActive: false }), () => edit({ isActive: true })],
      ['switch off', () => setEnabled(false), () => setEnabled(true)],
      ['change code', () => call('PUT', `${BASE}/entries/${id}/otp`, { token: admin, body: { otp: '907215' } }), async () => { code = '907215'; }],
      ['delete', () => call('DELETE', `${BASE}/entries/${id}`, { token: admin }), async () => undefined],
    ];
    for (const [name, act, restore] of actions) {
      const session = await login(PK, code);
      const pending = (await requestOtp(PK)).body.data.challengeId;
      const socket = connectSocket(`http://127.0.0.1:${port}`, {
        auth: { token: session.token },
        extraHeaders: { Host: HOST },
        transports: ['websocket'],
        reconnection: false,
      });
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', reject);
      });
      const disconnected = new Promise<void>((resolve) => socket.once('disconnect', () => resolve()));

      assert.equal((await act()).status, 200, name);
      await disconnected;
      assert.notEqual((await verify(pending, code)).status, 200, name);
      await restore();
      // Switching it back on must not bring the old session or login back.
      await assertSessionEnded(session);
      assert.notEqual((await verify(pending, code)).status, 200, name);
    }
    assert.equal((await requestOtp(PK)).status, 400);
    const left = await q('select 1 from users where is_developer_account and (deleted_at is null or phone_e164 is not null)');
    assert.equal(left.length, 0);
  });

  it('gives the real owner a clean SMS account after an entry is deleted or moved', async () => {
    const id = await addEntry(SA);
    await setEnabled(true);
    const developer = await login(SA);
    const moved = await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { phone: PK } });
    assert.equal(moved.body.data.entry.phone, PK);
    await assertSessionEnded(developer);
    const owner = await smsLogin(SA);
    assert.notEqual(owner.user.id, developer.userId);
    await login(PK);
  });

  it('validates input without echoing the code', async () => {
    const post = (body: unknown) => call('POST', `${BASE}/entries`, { token: admin, body });
    for (const otp of ['48291', '4829134', 482913, 'abcdef', '', null, '٤٨٢٩١٣', '123456', '000000']) {
      const reply = await post({ phone: PK, label: 'x', otp });
      assert.equal(reply.status, 400, String(otp));
      assert.equal(reply.body.error, 'VALIDATION_ERROR');
      if (otp) assert.ok(!reply.text.includes(String(otp)), reply.text);
    }
    for (const phone of ['+14155552671', '+971501234567', 'abc', '+92300']) {
      assert.equal((await post({ phone, label: 'x', otp: OTP })).body.error, 'AUTH_INVALID_PHONE', phone);
    }
    await addEntry(PK);
    assert.equal((await post({ phone: '00923001234567', label: 'x', otp: OTP })).body.error, 'DEVELOPER_ENTRY_EXISTS');
    const missing = `${BASE}/entries/00000000-0000-4000-8000-000000000000`;
    assert.equal((await call('DELETE', missing, { token: admin })).status, 404);
  });

  it('records every change and login, never the code or the full number', async () => {
    const id = await addEntry(PK);
    await setEnabled(true);
    await login(PK);
    const challenge = (await requestOtp(PK)).body.data.challengeId;
    await verify(challenge, '000001');
    await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { label: 'Renamed' } });
    await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { isActive: false } });
    await call('PATCH', `${BASE}/entries/${id}`, { token: admin, body: { isActive: true } });
    await call('PUT', `${BASE}/entries/${id}/otp`, { token: admin, body: { otp: '907215' } });
    await call('DELETE', `${BASE}/entries/${id}`, { token: admin });
    await setEnabled(false);

    const audits = await call('GET', `${BASE}/audits?limit=50`, { token: admin });
    const items = audits.body.data.items as Array<Record<string, unknown>>;
    assert.deepEqual(items.map((item) => item.action).reverse(), [
      'ENTRY_CREATED', 'FEATURE_ENABLED', 'LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'ENTRY_UPDATED',
      'ENTRY_DISABLED', 'ENTRY_ENABLED', 'OTP_CHANGED', 'ENTRY_DELETED', 'FEATURE_DISABLED',
    ]);
    assert.ok(items.every((item) => item.ipAddress === '203.0.113.1'));
    assert.ok(items.every((item) => String(item.action).startsWith('LOGIN') === (item.actorName === null)));
    assert.ok(!audits.text.includes(PK));
    assert.equal((await call('GET', `${BASE}/audits?limit=2&page=2`, { token: admin })).body.data.items.length, 2);
  });

  it('never logs a code or stores one in plain text', async () => {
    await addEntry(PK);
    await setEnabled(true);
    await login(PK);
    await smsLogin(CUSTOMER);
    const smsCodes = sms.map((message) => message.body.match(/\d{6}/)![0]);
    const logged = output.join('\n');
    for (const code of [OTP, '907215', ...smsCodes]) {
      assert.ok(!logged.includes(code));
    }
    for (const table of ['developer_otp_entries', 'developer_otp_audits', 'otp_challenges']) {
      assert.ok(!JSON.stringify(await q(`select * from ${table}`)).includes(OTP), table);
    }
  });
});
