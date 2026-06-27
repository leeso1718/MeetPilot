import { describe, it, expect } from 'vitest';
import { parseReservationBody } from './route';

describe('parseReservationBody', () => {
  it('parses valid body', () => {
    const r = parseReservationBody({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      date: '2026-07-04',
      partySize: 2,
    });
    expect(r.success).toBe(true);
  });
  it('rejects missing bookingUrl', () => {
    const r = parseReservationBody({ date: '2026-07-04', partySize: 2 });
    expect(r.success).toBe(false);
  });
  it('rejects partySize out of range', () => {
    const r = parseReservationBody({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      date: '2026-07-04',
      partySize: 99,
    });
    expect(r.success).toBe(false);
  });
});
