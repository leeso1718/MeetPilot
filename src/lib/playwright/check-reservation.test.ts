import { describe, it, expect } from 'vitest';
import { unsupportedResult } from './check-reservation';

describe('unsupportedResult', () => {
  it('builds an unknown/unsupported result preserving bookingUrl', () => {
    const r = unsupportedResult({
      bookingUrl: 'https://example.com/x',
      date: '2026-07-04',
      partySize: 2,
    });
    expect(r.status).toBe('unknown');
    expect(r.platform).toBe('unsupported');
    expect(r.bookingUrl).toBe('https://example.com/x');
    expect(typeof r.checkedAt).toBe('string');
    expect(r.message).toBe('지원하지 않는 예약 플랫폼입니다');
  });
});
