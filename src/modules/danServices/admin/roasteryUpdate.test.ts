import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildRoasteryScalarUpdate } from './roasteryUpdate';

describe('buildRoasteryScalarUpdate', () => {
  it('updates only provided practical fields', () => {
    const data = buildRoasteryScalarUpdate({
      googleListingNameEn: 'Dan Beverages',
      googleListingNameAr: 'دان',
      addressEn: 'Street',
      addressAr: 'شارع',
      phoneE164: '+966112755554',
      phoneDisplay: '+966 11 275 5554',
      latitude: 24.82,
      longitude: 46.87,
      mapsUrl: 'https://maps.example',
      timezone: 'Asia/Riyadh',
      isActive: true,
    });
    assert.equal(data.googleListingNameEn, 'Dan Beverages');
    assert.equal(data.isActive, true);
    assert.equal('titleEn' in data, false);
    assert.equal('noticeEn' in data, false);
  });

  it('preserves omitted legacy marketing fields', () => {
    const data = buildRoasteryScalarUpdate({ phoneDisplay: '+966 11 000 0000' });
    assert.deepEqual(Object.keys(data).sort(), ['phoneDisplay']);
  });

  it('accepts legacy marketing fields when ERP still sends them', () => {
    const data = buildRoasteryScalarUpdate({
      titleEn: 'Title',
      headlineEn: 'Headline',
      noticeEn: 'Notice',
    });
    assert.equal(data.titleEn, 'Title');
    assert.equal(data.headlineEn, 'Headline');
    assert.equal(data.noticeEn, 'Notice');
  });

  it('clears nullable source metadata when sent empty', () => {
    const data = buildRoasteryScalarUpdate({
      sourceCheckedOn: '',
      sourceNoteEn: '',
      sourceNoteAr: null,
    });
    assert.equal(data.sourceCheckedOn, null);
    assert.equal(data.sourceNoteEn, null);
    assert.equal(data.sourceNoteAr, null);
  });
});