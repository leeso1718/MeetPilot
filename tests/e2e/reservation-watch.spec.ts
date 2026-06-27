import { test, expect, request } from '@playwright/test';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

const BASE = 'http://localhost:3000';

test('watch rejects unsupported platform with 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation/watch`, {
    data: {
      bookingUrl: 'https://example.com/x',
      date: '2026-07-04',
      partySize: 2,
      autoBook: false,
    },
  });
  expect(res.status()).toBe(400);
});

test('watch GET unknown job returns 404', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${BASE}/api/reservation/watch?jobId=nope`);
  expect(res.status()).toBe(404);
});

test('@live watch starts, reports status, stops', async () => {
  const ctx = await request.newContext();
  const start = await ctx.post(`${BASE}/api/reservation/watch`, {
    data: {
      bookingUrl: RESERVATION_FIXTURES.catchtable.available,
      date: RESERVATION_FIXTURES.futureDate,
      partySize: 2,
      autoBook: false,
    },
  });
  expect(start.status()).toBe(200);
  const { jobId } = await start.json();

  const status = await ctx.get(`${BASE}/api/reservation/watch?jobId=${jobId}`);
  const job = await status.json();
  expect(['watching', 'found', 'error', 'booked', 'timeout']).toContain(
    job.state,
  );

  const stop = await ctx.delete(`${BASE}/api/reservation/watch?jobId=${jobId}`);
  expect((await stop.json()).stopped).toBe(true);
});
