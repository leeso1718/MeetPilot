import type {
  ReservationCheckRequest,
  ReservationCheckResult,
} from '@/types/reservation';
import { getAdapter, detectPlatform } from './adapters';
import { isPlaywrightEnabled } from './browser';
import { launchPersistent } from './session';

export function unsupportedResult(
  req: ReservationCheckRequest,
): ReservationCheckResult {
  return {
    status: 'unknown',
    platform: 'unsupported',
    bookingUrl: req.bookingUrl,
    message: '지원하지 않는 예약 플랫폼입니다',
    checkedAt: new Date().toISOString(),
  };
}

export async function checkReservation(
  req: ReservationCheckRequest,
): Promise<ReservationCheckResult> {
  const adapter = getAdapter(req.bookingUrl);
  if (!adapter) return unsupportedResult(req);

  // 기존 launchBrowser()가 하던 게이팅을 그대로 유지한다. API 경로는 호출 전에
  // 이미 isPlaywrightEnabled()를 확인하지만, 직접 호출 시의 백스톱으로 둔다.
  if (!isPlaywrightEnabled()) {
    throw new Error('PLAYWRIGHT_DISABLED');
  }

  // 익명 브라우저로는 CatchTable 예약 드로어가 렌더되지 않아 항상 'unknown'이 된다.
  // 로그인된 영속 프로필 + 홈 경유 네비게이션으로 전환한다(watch와 동일한 순서).
  // headless에서는 CatchTable 예약 드로어가 열리지 않아 watch와 동일하게 headed를
  // 기본으로 둔다. RESERVATION_HEADLESS=true로만 명시적으로 headless 전환한다.
  const context = await launchPersistent(adapter.name, {
    headless: process.env.RESERVATION_HEADLESS === 'true',
  });
  try {
    const page = await context.newPage();

    // SPA에 직접 deep URL을 치면 흰화면이 날 수 있어 홈을 먼저 경유한다.
    // navigateToShop이 드로어를 열고 날짜/인원까지 맞춰둔다.
    await adapter.navigateToShop({
      url: req.bookingUrl,
      date: req.date,
      partySize: req.partySize,
      page,
    });

    // 로그인 세션이 없으면 예약 가용성을 확인할 수 없으므로, 던지지 않고
    // 잘 형성된 'unknown' 결과로 정상 degrade 한다(계약 유지).
    if (!(await adapter.isLoggedIn(page))) {
      return {
        status: 'unknown',
        platform: adapter.name,
        bookingUrl: req.bookingUrl,
        message:
          '예약 가용성 확인을 위해 로그인이 필요합니다. 영속 프로필로 먼저 로그인해 주세요.',
        checkedAt: new Date().toISOString(),
      };
    }

    const partial = await adapter.parseSlots({
      page,
      date: req.date,
      partySize: req.partySize,
    });
    return {
      ...partial,
      platform: adapter.name,
      bookingUrl: req.bookingUrl,
      checkedAt: new Date().toISOString(),
    };
  } finally {
    await context.close();
  }
}

export { detectPlatform };
