import type {
  WatchJobState,
  WatchStartRequest,
  WatchJob,
} from '@/types/reservation';
import type { SlotParseResult } from './types';
import { getAdapter } from './adapters';
import { launchPersistent } from './session';
import { matchDesiredTime } from './booking-logic';

export const POLL_INTERVAL_MS = 30_000;
export const MAX_WATCH_MS = 7_200_000; // 2h

export function decideNext(input: {
  slot: SlotParseResult;
  autoBook: boolean;
  elapsedMs: number;
  maxMs: number;
  stopped: boolean;
  // 원하는 시간 매칭 여부. undefined = 필터 없음(가용이면 무조건 hit).
  desiredMatched?: boolean;
}): WatchJobState {
  if (input.stopped) return 'stopped';
  if (input.elapsedMs >= input.maxMs) return 'timeout';
  const hit =
    input.slot.status === 'available' &&
    (input.desiredMatched === undefined || input.desiredMatched === true);
  if (hit) {
    return input.autoBook ? 'booking' : 'found';
  }
  return 'watching';
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runWatch(
  req: WatchStartRequest,
  onUpdate: (patch: Partial<WatchJob>) => void,
  isStopped: () => boolean,
): Promise<void> {
  const adapter = getAdapter(req.bookingUrl);
  if (!adapter) {
    onUpdate({ state: 'error', message: '지원하지 않는 예약 플랫폼입니다' });
    return;
  }

  const context = await launchPersistent(adapter.name);
  try {
    const page = await context.newPage();

    // 식당 페이지를 먼저 열어야 로그인 상태가 DOM에 반영된다.
    await adapter.navigateToShop({
      url: req.bookingUrl,
      date: req.date,
      partySize: req.partySize,
      page,
    });

    if (!(await adapter.isLoggedIn(page))) {
      onUpdate({
        state: 'error',
        message:
          '로그인이 필요합니다. 브라우저에서 직접 로그인 후 다시 시도하세요.',
      });
      return;
    }

    const start = Date.now();
    let pollCount = 0;
    for (;;) {
      const slot = await adapter.parseSlots({
        page,
        date: req.date,
        partySize: req.partySize,
      });
      pollCount += 1;
      const hasDesired = !!req.desiredTimes && req.desiredTimes.length > 0;
      const match = matchDesiredTime(slot.slots ?? [], req.desiredTimes);
      const next = decideNext({
        slot,
        autoBook: req.autoBook,
        elapsedMs: Date.now() - start,
        maxMs: MAX_WATCH_MS,
        stopped: isStopped(),
        desiredMatched: hasDesired ? match !== null : undefined,
      });
      onUpdate({ state: next, slots: slot.slots, pollCount });

      if (next === 'stopped' || next === 'timeout' || next === 'found') return;
      if (next === 'booking') {
        // 원하는 시간이 가용해진 순간 자동으로 예약 플로우 진입.
        // 최종 확정은 RESERVATION_AUTO_CONFIRM + req.confirm 게이팅을 모두
        // 통과할 때만 실행된다(기본은 결제 직전 정지).
        const { runBook } = await import('./book-reservation');
        await runBook({
          adapter,
          page,
          slots: slot.slots ?? [],
          desiredTimes: req.desiredTimes,
          confirm: req.confirm ?? false,
          partySize: req.partySize,
          onUpdate,
        });
        return;
      }

      await page
        .reload({ waitUntil: 'domcontentloaded' })
        .catch(() => undefined);
      await sleep(POLL_INTERVAL_MS);
    }
  } finally {
    await context.close();
  }
}
