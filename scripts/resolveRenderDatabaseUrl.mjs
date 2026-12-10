import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';

const urlFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tmp/render_database_url');

/**
 * Render CLI connection URL (external SSL).
 * Set RENDER_DATABASE_URL, or place the full URL in tmp/render_database_url (gitignored).
 */
export function resolveRenderDatabaseUrl() {
  let fromEnv = process.env.RENDER_DATABASE_URL?.trim();
  if (!fromEnv && existsSync(urlFile)) {
    fromEnv = readFileSync(urlFile, 'utf8').trim().split('\n')[0]?.trim();
  }
  if (!fromEnv) {
    throw new Error(
      'Set RENDER_DATABASE_URL or tmp/render_database_url with the Render external PostgreSQL URL',
    );
  }
  if (fromEnv.includes('.render.com')) {
    return fromEnv;
  }
  return externalRenderPostgresUrl(fromEnv);
}