import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';

import { Prisma } from '@prisma/client-organization';
import express from 'express';

import { signOrgAccessToken } from '../../../../modules/auth/jwt/signOrgAccessToken';
import productsRoutes from '../../../../routes/admin/products.route';

type Row = Record<string, string | number>;
type StoredProduct = Record<string, unknown> & { id: string; code: string; price: Prisma.Decimal };

const CATEGORY_NAMES = ['Cold Drinks', 'Hot Drinks', 'Desserts', 'Bakery', 'Sandwiches', 'Snacks'];
const categoryId = (index: number) => `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${index}`;

/** In-memory organization database whose transactions roll back on error, like PostgreSQL. */
class FakeOrganizationDb {
  categories = CATEGORY_NAMES.map((nameEn, i) => ({
    id: categoryId(i),
    code: `CAT-${i}`,
    nameEn,
    nameAr: `فئة ${i}`,
    isActive: true,
  }));
  products: StoredProduct[] = [];
  roles = ['ADMIN'];
  writes = 0;
  failAfterInsert: Error | null = null;

  organizationUser = {
    findFirst: async () => ({ id: 'user-1', status: 'ACTIVE', deletedAt: null, lockedUntil: null }),
  };
  userRole = { findMany: async () => this.roles.map((key) => ({ role: { key } })) };
  staffBranchAssignment = { findMany: async () => [] };
  category = {
    findMany: async () => this.categories,
    findUnique: async ({ where }: { where: { id: string } }) =>
      this.categories.find((category) => category.id === where.id) ?? null,
  };
  product = {
    findMany: async ({ where }: { where: { code: { in: string[] } } }) => {
      const codes = where.code.in.map((code) => code.toLowerCase());
      return this.products.filter((product) => codes.includes(product.code.toLowerCase()));
    },
    createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
      this.writes += 1;
      for (const item of data) {
        if (this.products.some((product) => product.code === item.code)) {
          throw new Prisma.PrismaClientKnownRequestError('Unique', {
            code: 'P2002',
            clientVersion: 'test',
          });
        }
        this.products.push({
          ...item,
          id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(this.products.length).padStart(12, '0')}`,
          code: String(item.code),
          price: new Prisma.Decimal(String(item.price)),
        });
      }
      if (this.failAfterInsert) throw this.failAfterInsert;
      return { count: data.length };
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const product = this.products.find((item) => item.id === where.id)!;
      Object.assign(product, data);
      product.price = new Prisma.Decimal(String(product.price));
      return { ...product, category: this.categories.find((c) => c.id === product.categoryId) };
    },
  };
  $transaction = async (fn: (tx: this) => Promise<unknown>) => {
    const snapshot = [...this.products];
    try {
      return await fn(this);
    } catch (error) {
      this.products = snapshot;
      throw error;
    }
  };
}

/** Same shape as the client's 15-product file: Arabic text, "True", and no image URLs. */
function fifteenRows(): Row[] {
  return Array.from({ length: 15 }, (_, i) => ({
    rowNumber: i + 2,
    category: CATEGORY_NAMES[i % CATEGORY_NAMES.length]!,
    code: `DC-${String(i + 1).padStart(3, '0')}`,
    nameEn: `Product ${i + 1}`,
    nameAr: `موهيتو أخضر ${i + 1}`,
    price: '18.00',
    sortOrder: String(i + 1),
    descriptionEn: 'Zesty lime, fresh mint and "crushed" ice.',
    descriptionAr: 'إسبريسو غني، يقدم مع الثلج.',
    imageUrl: '',
    isActive: 'True',
  }));
}

function rowsWith(index: number, changes: Row): Row[] {
  return fifteenRows().map((row, i) => (i === index ? { ...row, ...changes } : row));
}

describe('bulk product import API', () => {
  const envBackup = { ...process.env };
  let server: ReturnType<express.Express['listen']>;
  let base: string;
  let db: FakeOrganizationDb;
  let otherDb: FakeOrganizationDb;

  before(async () => {
    process.env.ORG_JWT_SECRET = 'test-org-jwt-secret-min-16-chars';
    const app = express();
    app.use(express.json({ limit: '2mb' }));
    app.use((req, _res, next) => {
      const slug = String(req.headers['x-organization-slug']);
      Object.assign(req, {
        tenant: {
          organizationId: slug,
          organizationSlug: slug,
          organizationPrisma: slug === 'dan-cafe' ? db : otherDb,
        },
      });
      next();
    });
    app.use('/products', productsRoutes);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/products`;
  });

  after(async () => {
    process.env = envBackup;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    db = new FakeOrganizationDb();
    otherDb = new FakeOrganizationDb();
  });

  async function call(
    path: string,
    body: unknown,
    options: { method?: string; token?: string | null; organization?: string } = {},
  ): Promise<{ status: number; body: any }> {
    const token =
      options.token === undefined
        ? signOrgAccessToken({
            userId: 'user-1',
            organizationId: 'dan-cafe',
            organizationSlug: 'dan-cafe',
            roles: ['ADMIN'],
          }).accessToken
        : options.token;
    const response = await fetch(`${base}${path}`, {
      method: options.method ?? 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Organization-Slug': options.organization ?? 'dan-cafe',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  /** The import must refuse the file, save nothing, and report the given row. */
  async function expectRejected(rows: Row[], rowNumber: number, status: string, message: RegExp) {
    const existing = db.products.length;
    const result = await call('/import', { rows });
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'PRODUCT_IMPORT_INVALID');
    assert.equal(db.products.length, existing);
    const row = result.body.data.report.rows.find((r: any) => r.rowNumber === rowNumber);
    assert.equal(row.status, status);
    assert.match(row.issues.map((issue: any) => issue.message).join('\n'), message);
    return result.body.data.report;
  }

  it('previews 15 products without saving, then imports them all', async () => {
    const preview = await call('/import/validate', { rows: fifteenRows() });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.report.canImport, true);
    assert.deepEqual(preview.body.data.report.summary, {
      total: 15,
      valid: 15,
      invalid: 0,
      duplicate: 0,
    });
    assert.equal(db.writes, 0);

    const result = await call('/import', { rows: fifteenRows() });
    assert.equal(result.status, 201);
    assert.deepEqual(result.body.data, { importedCount: 15 });
    assert.equal(db.products.length, 15);
    assert.equal(db.writes, 1);
  });

  it('keeps English and Arabic text and stores missing images as null', async () => {
    await call('/import', { rows: fifteenRows() });
    const { price, id: _id, ...product } = db.products[0]!;
    assert.equal(price.toFixed(2), '18.00');
    assert.deepEqual(product, {
      categoryId: categoryId(0),
      code: 'DC-001',
      nameEn: 'Product 1',
      nameAr: 'موهيتو أخضر 1',
      descriptionEn: 'Zesty lime, fresh mint and "crushed" ice.',
      descriptionAr: 'إسبريسو غني، يقدم مع الثلج.',
      imageUrl: null,
      sortOrder: 1,
      isActive: true,
    });
    assert.ok(db.products.every((item) => item.imageUrl === null));
  });

  it('uses defaults for blank optional fields and reads false', async () => {
    const blank = { sortOrder: '', descriptionEn: '', descriptionAr: '', isActive: '' };
    await call('/import', { rows: rowsWith(0, blank).slice(0, 1) });
    const { sortOrder, descriptionEn, descriptionAr, isActive } = db.products[0]!;
    assert.deepEqual(
      { sortOrder, descriptionEn, descriptionAr, isActive },
      { sortOrder: 0, descriptionEn: null, descriptionAr: null, isActive: true },
    );
    await call('/import', { rows: rowsWith(1, { isActive: 'FALSE' }).slice(1, 2) });
    assert.equal(db.products[1]!.isActive, false);
  });

  it('matches a category by id, code, or name in either language', async () => {
    for (const [i, category] of [categoryId(2), 'cat-2', ' desserts ', 'فئة 2'].entries()) {
      const rows = [{ ...fifteenRows()[0]!, code: `C-${i}`, category }];
      assert.equal((await call('/import', { rows })).status, 201);
    }
    assert.ok(db.products.every((product) => product.categoryId === categoryId(2)));
  });

  it('rejects unknown, inactive, and ambiguous categories without creating any', async () => {
    const report = await expectRejected(
      rowsWith(3, { category: 'Smoothies' }),
      5,
      'invalid',
      /Category "Smoothies" does not exist/,
    );
    assert.deepEqual(report.unmatchedCategories, [
      { name: 'Smoothies', reason: 'NOT_FOUND', rowNumbers: [5] },
    ]);
    db.categories[0]!.isActive = false;
    await expectRejected(fifteenRows(), 2, 'invalid', /is inactive/);
    db.categories[0]!.isActive = true;
    db.categories[1]!.nameEn = 'Cold Drinks';
    await expectRejected(fifteenRows(), 2, 'invalid', /Use the category code/);
    assert.equal(db.categories.length, 6);
  });

  it('rejects invalid prices, including ones that would be rounded', async () => {
    for (const price of ['0', '0.00', '-5', '12.345', 'abc', '1e3', '1,200', '100000000', '']) {
      await expectRejected(rowsWith(0, { price }), 2, 'invalid', /^Price \(SAR\)/);
    }
  });

  it('rejects empty required fields and other bad values, all at once', async () => {
    const changes = {
      category: '',
      code: ' ',
      nameEn: '',
      nameAr: '',
      sortOrder: '1.5',
      imageUrl: 'image.png',
      isActive: 'maybe',
    };
    const report = await expectRejected(rowsWith(14, changes), 16, 'invalid', /./);
    assert.deepEqual(
      report.rows[14].issues.map((issue: any) => issue.message).sort(),
      [
        'Active status must be true or false',
        'Category is required',
        'Image URL must be an http or https URL',
        'Name (Arabic) is required',
        'Name (English) is required',
        'Product code is required',
        'Sort order must be a whole number of 0 or more',
      ],
    );
    assert.deepEqual(report.summary, { total: 15, valid: 14, invalid: 1, duplicate: 0 });
  });

  it('rejects codes that already exist, ignoring case, and leaves the product alone', async () => {
    await call('/import', { rows: fifteenRows().slice(0, 1) });
    const before = { ...db.products[0]! };
    const rows = rowsWith(0, { code: 'dc-001', price: '99.00' });
    const report = await expectRejected(rows, 2, 'duplicate', /already exists/);
    assert.equal(report.summary.duplicate, 1);
    assert.deepEqual(db.products[0], before);
  });

  it('rejects a code repeated inside the file and names the first row', async () => {
    const report = await expectRejected(
      rowsWith(4, { code: 'DC-001' }),
      6,
      'duplicate',
      /already used in row 2/,
    );
    assert.equal(report.rows[0].status, 'valid');
  });

  it('reports every row as a duplicate when the same file is imported again', async () => {
    await call('/import', { rows: fifteenRows() });
    const report = await expectRejected(fifteenRows(), 2, 'duplicate', /already exists/);
    assert.deepEqual(report.summary, { total: 15, valid: 0, invalid: 0, duplicate: 15 });
  });

  it('rolls back everything when saving fails', async () => {
    db.failAfterInsert = new Error('connection lost');
    const result = await call('/import', { rows: fifteenRows() });
    assert.equal(result.status, 500);
    assert.equal(result.body.error, 'INTERNAL_ERROR');
    assert.equal(db.products.length, 0);
  });

  it('reports a conflict when another import wins the race', async () => {
    db.failAfterInsert = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
    });
    const result = await call('/import', { rows: fifteenRows() });
    assert.equal(result.status, 409);
    assert.equal(result.body.error, 'PRODUCT_CODE_ALREADY_EXISTS');
    assert.equal(db.products.length, 0);
  });

  it('requires an organization administrator', async () => {
    for (const path of ['/import', '/import/validate']) {
      assert.equal((await call(path, { rows: fifteenRows() }, { token: null })).status, 401);
      for (const role of ['MANAGER', 'EMPLOYEE']) {
        db.roles = [role];
        assert.equal((await call(path, { rows: fifteenRows() })).status, 403);
      }
      db.roles = ['ADMIN'];
    }
    assert.equal(db.writes, 0);
  });

  it('keeps organizations apart', async () => {
    const crossTenant = await call(
      '/import',
      { rows: fifteenRows() },
      { organization: 'other-cafe' },
    );
    assert.equal(crossTenant.status, 403);
    assert.equal(crossTenant.body.error, 'AUTH_ACCESS_TENANT_MISMATCH');

    otherDb.categories.push({
      id: categoryId(9),
      code: 'OTHER',
      nameEn: 'Other cafe only',
      nameAr: 'أخرى',
      isActive: true,
    });
    await expectRejected(
      rowsWith(0, { category: 'Other cafe only' }),
      2,
      'invalid',
      /does not exist/,
    );
    await call('/import', { rows: fifteenRows() });
    assert.equal(otherDb.products.length, 0);
  });

  it('rejects empty, oversized, and malformed requests', async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({ rowNumber: i + 2 }));
    for (const body of [{}, { rows: [] }, { rows: many }, { rows: [{ rowNumber: 2, extra: 'x' }] }]) {
      const result = await call('/import', body);
      assert.equal(result.status, 400);
      assert.equal(result.body.error, 'VALIDATION_ERROR');
    }
  });

  it('allows adding an image later with the ERP edit form', async () => {
    await call('/import', { rows: fifteenRows() });
    const before = { ...db.products[0]! };
    const imageUrl = 'https://cdn.example.com/mojito.png';
    // The edit form sends every field except isActive.
    const { categoryId, code, nameEn, nameAr, descriptionEn, descriptionAr, sortOrder } = before;
    const form = { categoryId, code, nameEn, nameAr, descriptionEn, descriptionAr, sortOrder };
    const result = await call(
      `/${before.id}`,
      { ...form, imageUrl, price: '18.00' },
      { method: 'PUT' },
    );
    assert.equal(result.status, 200);
    assert.deepEqual(db.products[0], { ...before, imageUrl });
  });
});
