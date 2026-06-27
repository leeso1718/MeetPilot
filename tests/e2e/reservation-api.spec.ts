import { test, expect, request } from '@playwright/test';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

const BASE = 'http://localhost:3000';

test('rejects missing bookingUrl with 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: { date: '2026-07-04', partySize: 2 },
  });
  expect(res.status()).toBe(400);
});

test('rejects partySize out of range with 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: {
      bookingUrl: 'https://catchtable.co.kr/r/1',
      date: '2026-07-04',
      partySize: 99,
    },
  });
  expect(res.status()).toBe(400);
});

test('unsupported url returns 200 unknown', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: {
      bookingUrl: RESERVATION_FIXTURES.catchtable.unsupported,
      date: '2026-07-04',
      partySize: 2,
    },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.platform).toBe('unsupported');
  expect(body.status).toBe('unknown');
});

test('@live catchtable available url returns 200 with valid status', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: {
      bookingUrl: RESERVATION_FIXTURES.catchtable.available,
      date: RESERVATION_FIXTURES.futureDate,
      partySize: 2,
    },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(['available', 'unavailable', 'unknown']).toContain(body.status);
  if (body.status === 'available') {
    expect(body.slots?.length).toBeGreaterThan(0);
  }
});
