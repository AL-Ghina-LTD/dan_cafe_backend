import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  adminDanServicesCornerChoiceUpsertBodySchema,
  adminDanServicesCornerUpsertBodySchema,
  adminDanServicesCropUpsertBodySchema,
  adminDanServicesPackageUpsertBodySchema,
  adminDanServicesRoasteryUpdateBodySchema,
} from './danServices.schema';

const cropBase = {
  nameEn: 'Brazil',
  nameAr: 'برازيل',
  processEn: 'Natural',
  processAr: 'طبيعي',
  roastEn: 'Medium',
  roastAr: 'متوسط',
  notesEn: 'Notes',
  notesAr: 'ملاحظات',
  brewEn: 'V60',
  brewAr: 'في٦٠',
  form: 'WHOLE_BEAN',
  packWeightKg: 1,
  currencyCode: 'SAR',
  illustrative: true,
  priceLineEn: 'Illustrative',
  priceLineAr: 'توضيحي',
  packLineEn: '1 kg',
  packLineAr: '١ كجم',
  disclaimerEn: 'Disclaimer',
  disclaimerAr: 'إخلاء',
  sortOrder: 0,
};

const cornerBase = {
  nameEn: 'Espresso',
  nameAr: 'اسبريسو',
  sizeEn: '2m',
  sizeAr: '٢م',
  setupEn: 'Setup',
  setupAr: 'إعداد',
  detailEn: 'Detail',
  detailAr: 'تفاصيل',
  baristas: 2,
  currencyCode: 'SAR',
  illustrative: true,
  noticeEn: 'Notice',
  noticeAr: 'إشعار',
  conceptNoticeEn: 'Concept',
  conceptNoticeAr: 'مفهوم',
  sortOrder: 0,
};

const packageBase = {
  nameEn: 'Gathering',
  nameAr: 'تجمع',
  cups: 50,
  hours: 4,
  baristas: 2,
  cornerId: 'espresso',
  currencyCode: 'SAR',
  illustrative: true,
  noticeEn: 'Notice',
  noticeAr: 'إشعار',
  conceptNoticeEn: 'Concept',
  conceptNoticeAr: 'مفهوم',
  sortOrder: 0,
};

describe('admin Dan Services catalogue price validation', () => {
  it('normalizes crop prices from integer, one-decimal, and two-decimal inputs', () => {
    const cases: Array<[unknown, string]> = [
      [150, '150.00'],
      ['150', '150.00'],
      [150.5, '150.50'],
      ['150.50', '150.50'],
      ['140.00', '140.00'],
    ];
    for (const [raw, expected] of cases) {
      const { error, value } = adminDanServicesCropUpsertBodySchema.validate({
        ...cropBase,
        price: raw,
      });
      assert.ifError(error);
      assert.equal(value.price, expected);
    }
  });

  it('rejects invalid crop prices', () => {
    for (const raw of [-1, 'abc', '10.999', '150.555']) {
      const { error } = adminDanServicesCropUpsertBodySchema.validate({
        ...cropBase,
        price: raw,
      });
      assert.ok(error, String(raw));
    }
  });

  it('normalizes corner and package prices', () => {
    const corner = adminDanServicesCornerUpsertBodySchema.validate({
      ...cornerBase,
      price: 1200,
    });
    assert.ifError(corner.error);
    assert.equal(corner.value.price, '1200.00');

    const pkg = adminDanServicesPackageUpsertBodySchema.validate({
      ...packageBase,
      price: '99.9',
    });
    assert.ifError(pkg.error);
    assert.equal(pkg.value.price, '99.90');
  });

  it('requires normalized price when corner choice is priced', () => {
    const { error, value } = adminDanServicesCornerChoiceUpsertBodySchema.validate({
      nameEn: 'Custom',
      nameAr: 'مخصص',
      priced: true,
      price: 200,
      currencyCode: 'SAR',
      sortOrder: 1,
    });
    assert.ifError(error);
    assert.equal(value.price, '200.00');
  });

  it('allows null price when corner choice is not priced', () => {
    const { error, value } = adminDanServicesCornerChoiceUpsertBodySchema.validate({
      nameEn: 'Dan booth',
      nameAr: 'جناح دان',
      priced: false,
      price: null,
      currencyCode: null,
      sortOrder: 0,
    });
    assert.ifError(error);
    assert.equal(value.price, null);
  });
});

describe('admin Dan Services catalogue PUT bodies', () => {
  it('rejects id and isActive in request body (path-only slug)', () => {
    const withId = adminDanServicesCornerUpsertBodySchema.validate({
      ...cornerBase,
      price: '100.00',
      id: 'new-corner',
    });
    assert.ok(withId.error);
    assert.equal(withId.error?.details[0]?.type, 'object.unknown');

    const withActive = adminDanServicesCropUpsertBodySchema.validate({
      ...cropBase,
      price: '100.00',
      isActive: true,
    });
    assert.ok(withActive.error);

    const pkg = adminDanServicesPackageUpsertBodySchema.validate({
      ...packageBase,
      price: '50.00',
      id: 'gathering',
    });
    assert.ok(pkg.error);
  });

  it('accepts valid corner create body without id', () => {
    const { error, value } = adminDanServicesCornerUpsertBodySchema.validate({
      ...cornerBase,
      price: 150,
    });
    assert.ifError(error);
    assert.equal(value.price, '150.00');
    assert.equal(value.id, undefined);
  });
});

describe('adminDanServicesRoasteryUpdateBodySchema', () => {
  const practicalOnly = {
    googleListingNameEn: 'Dan Beverages',
    googleListingNameAr: 'دان',
    addressEn: 'EN address',
    addressAr: 'AR address',
    phoneE164: '+966512345678',
    phoneDisplay: '+966 51 234 5678',
    latitude: 24.8,
    longitude: 46.8,
    mapsUrl: 'https://maps.example',
    timezone: 'Asia/Riyadh',
    isActive: true,
    hours: [
      { day: 'SUNDAY', closed: false, open: '09:00', close: '17:00', sortOrder: 0 },
    ],
  };

  it('accepts practical-only partial body without marketing or display lines', () => {
    const { error } = adminDanServicesRoasteryUpdateBodySchema.validate(practicalOnly);
    assert.ifError(error);
  });

  it('still accepts legacy full ERP body with marketing and hoursDisplayLines', () => {
    const { error } = adminDanServicesRoasteryUpdateBodySchema.validate({
      ...practicalOnly,
      titleEn: 'Dan roastery',
      titleAr: 'محمصة',
      headlineEn: 'Headline',
      headlineAr: 'عنوان',
      sublineEn: 'Sub',
      sublineAr: 'فرعي',
      noticeEn: 'Notice',
      noticeAr: 'إشعار',
      hoursDisplayLines: [{ textEn: 'Sun 9–5', textAr: 'أحد ٩–٥', sortOrder: 0 }],
    });
    assert.ifError(error);
  });
});