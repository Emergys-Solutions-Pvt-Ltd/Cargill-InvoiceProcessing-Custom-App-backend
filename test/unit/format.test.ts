import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDateTime, toIsoDate, toIsoDateTime } from '../../src/core/utils/format.js';

describe('date / time values in the API (stored in UTC, shown in the user time zone by the UI)', () => {
  it('returns timestamps as ISO 8601 UTC', () => {
    assert.equal(toIsoDateTime(new Date(Date.UTC(2026, 10, 24, 13, 5))), '2026-11-24T13:05:00.000Z');
    assert.equal(toIsoDateTime(null), null);
  });

  it('keeps date-only values as YYYY-MM-DD (no time zone shift)', () => {
    assert.equal(toIsoDate(new Date('2026-11-24T00:00:00Z')), '2026-11-24');
  });

  it('parses the local time the UI sends (ISO with Z or an offset) to the right instant', () => {
    assert.equal(parseDateTime('2026-11-24T10:00:00.000Z')?.toISOString(), '2026-11-24T10:00:00.000Z');
    // 10:00 in Buenos Aires (UTC-3) = 13:00 UTC
    assert.equal(parseDateTime('2026-11-24T10:00:00-03:00')?.toISOString(), '2026-11-24T13:00:00.000Z');
  });

  it('takes values without a zone as UTC (CSV / API clients)', () => {
    assert.equal(parseDateTime('2026-11-24 10:00 AM')?.toISOString(), '2026-11-24T10:00:00.000Z');
    assert.equal(parseDateTime('2026-11-24')?.toISOString(), '2026-11-24T00:00:00.000Z');
    assert.equal(parseDateTime('not a date'), null);
  });
});
