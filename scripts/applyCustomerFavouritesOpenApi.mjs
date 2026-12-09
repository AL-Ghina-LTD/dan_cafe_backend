#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const masterPath = path.join(root, 'src/swagger/source/openapi.master.json');
const fragmentPath = path.join(__dirname, 'openapi-fragments/customerFavourites.fragment.json');
const schemasPath = path.join(__dirname, 'openapi-fragments/customerFavourites.schemas.json');

const master = JSON.parse(readFileSync(masterPath, 'utf8'));
const fragment = JSON.parse(readFileSync(fragmentPath, 'utf8'));
const schemas = JSON.parse(readFileSync(schemasPath, 'utf8'));

if (!master.tags.some((t) => t.name === fragment.tag.name)) {
  master.tags.push(fragment.tag);
}

Object.assign(master.paths, fragment.paths);
Object.assign(master.components.schemas, schemas);

const menuProduct = master.components.schemas.CustomerMenuProduct;
if (!menuProduct) {
  throw new Error('CustomerMenuProduct schema missing');
}
Object.assign(menuProduct.properties, fragment.customerMenuProductExtras);
if (!menuProduct.required.includes('isFavourite')) {
  menuProduct.required.push('isFavourite');
}

master.info.version = '1.31.0';

writeFileSync(masterPath, `${JSON.stringify(master, null, 2)}\n`, 'utf8');
console.log('Applied customer favourites OpenAPI fragment; version', master.info.version);