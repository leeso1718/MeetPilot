import { test, expect } from '@playwright/test';
import { checkReservation } from '@/lib/playwright/check-reservation';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

test.beforeAll(() => {
  process.env.PLAYWRIGHT_ENABLED = 'true';
});

// 로그인 영속 프로필로 전환했으므로 L1은 실제 가용성을 resolve 해야 한다.
// 'unknown'은 더 이상 통과시키지 않는다 — 로그인 세션이 없거나 드로어가 안 떠야만
// 'unknown'이 나오며, 그 경우 라이브 테스트는 실패해야 한다.
test('@live catchtable available fixture: resolves real availability (not unknown)', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.catchtable.available,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(r.platform).toBe('catchtable');
  expect(['available', 'unavailable']).toContain(r.status);
  if (r.status === 'available') expect(r.slots?.length).toBeGreaterThan(0);
});

test('@live catchtable unavailable fixture: resolves to unavailable (not unknown)', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.catchtable.unavailable,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(r.platform).toBe('catchtable');
  expect(r.status).not.toBe('unknown');
  expect(r.status).toBe('unavailable');
});
