import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { haversineDistanceKm, roundDistanceKm } from './geo.utils';

describe('geo.utils', () => {
  it('haversineDistanceKm matches known Riyadh ? Jeddah distance (~845 km)', () => {
    const riyadhLat = 24.7136;
    const riyadhLon = 46.6753;
    const jeddahLat = 21.4858;
    const jeddahLon = 39.1925;
    const km = haversineDistanceKm(riyadhLat, riyadhLon, jeddahLat, jeddahLon);
    assert.ok(km > 830 && km < 860, `expected ~845 km, got ${km}`);
  });

  it('roundDistanceKm uses two decimal places', () => {
    assert.equal(roundDistanceKm(1.823456), 1.82);
    assert.equal(roundDistanceKm(0.004), 0);
  });
});
