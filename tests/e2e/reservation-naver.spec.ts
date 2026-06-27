import { test, expect } from '@playwright/test';
import { checkReservation } from '@/lib/playwright/check-reservation';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

test.beforeAll(() => {
  process.env.PLAYWRIGHT_ENABLED = 'true';
});

test('@live naver available fixture: valid status, never throws', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.naver.available,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(r.platform).toBe('naver');
  expect(['available', 'unavailable', 'unknown']).toContain(r.status);
  if (r.status === 'available') expect(r.slots?.length).toBeGreaterThan(0);
});

test('@live naver unavailable fixture: unavailable or unknown', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.naver.unavailable,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(['unavailable', 'unknown']).toContain(r.status);
});
