#!/usr/bin/env node
/**
 * Merges Dan Services into openapi.master.json (project OpenAPI source of truth).
 * Bumps info.version, adds DanServices tag/paths/schemas, and extends menu product category fields.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const masterPath = path.join(root, 'src/swagger/source/openapi.master.json');
const fragmentPath = path.join(__dirname, 'openapi-fragments/danServices.fragment.json');
const schemasPath = path.join(__dirname, 'openapi-fragments/danServices.schemas.json');
const adminFragmentPath = path.join(__dirname, 'openapi-fragments/danServicesAdmin.fragment.json');
const adminSchemasPath = path.join(__dirname, 'openapi-fragments/danServicesAdmin.schemas.json');

const master = JSON.parse(readFileSync(masterPath, 'utf8'));
const fragment = JSON.parse(readFileSync(fragmentPath, 'utf8'));
const schemas = JSON.parse(readFileSync(schemasPath, 'utf8'));
const adminFragment = JSON.parse(readFileSync(adminFragmentPath, 'utf8'));
const adminSchemas = JSON.parse(readFileSync(adminSchemasPath, 'utf8'));

function bumpMinor(version) {
  const parts = String(version).split('.').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`Unexpected OpenAPI version: ${version}`);
  }
  parts[1] += 1;
  parts[2] = 0;
  return parts.join('.');
}

const alreadyApplied = master.tags.some((t) => t.name === 'DanServices');
const prevVersion = master.info.version;
if (!alreadyApplied) {
  master.info.version = bumpMinor(prevVersion);
  master.tags.push(fragment.tag);
}

Object.assign(master.paths, fragment.paths);
Object.assign(master.components.schemas, schemas);
Object.assign(master.paths, adminFragment.paths);
Object.assign(master.components.schemas, adminSchemas);
if (!master.tags.some((t) => t.name === adminFragment.tag.name)) {
  master.tags.push(adminFragment.tag);
}
master.info.version = '1.30.0';

const menuProduct = master.components.schemas.CustomerMenuProduct;
if (!menuProduct) {
  throw new Error('CustomerMenuProduct schema missing');
}
Object.assign(menuProduct.properties, fragment.customerMenuProductExtras);
for (const key of ['categoryId', 'categoryCode']) {
  if (!menuProduct.required.includes(key)) {
    menuProduct.required.push(key);
  }
}

const menuGet = master.paths['/api/branches/{branchId}/menu']?.get;
if (!menuGet) {
  throw new Error('GET /api/branches/{branchId}/menu missing');
}
const already = (menuGet.parameters || []).some((p) => p.name === 'excludeCategoryCodes');
if (!already) {
  menuGet.parameters.push(fragment.menuExcludeCategoryCodesParam);
}
const desc = menuGet.description || '';
if (!desc.includes('excludeCategoryCodes')) {
  menuGet.description = `${desc} Optional excludeCategoryCodes filters out products by category code (case-insensitive) so callers can request drinks-only lists for Dan Services event forms without a second drink menu.`.trim();
}

const infoDesc = master.info.description || '';
if (!infoDesc.includes('Dan Services')) {
  master.info.description = `${infoDesc} Dan Services content and enquiry APIs live under /api/customer/services and /api/staff/services (tag DanServices). Sample catalogue prices are illustrative only.`.trim();
}

writeFileSync(masterPath, `${JSON.stringify(master, null, 2)}\n`, 'utf8');
if (alreadyApplied) {
  console.log(`Dan Services paths/schemas refreshed in openapi.master.json (version unchanged: ${master.info.version})`);
} else {
  console.log(`Dan Services merged into openapi.master.json (${prevVersion} → ${master.info.version})`);
}
console.log(`Paths: ${Object.keys(fragment.paths).length}; schemas: ${Object.keys(schemas).length}`);
