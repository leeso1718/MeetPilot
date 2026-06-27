// 원하는 시간이 가용하면 예약 폼까지 진행하는 단발성 CLI.
//
// ⚠️ 안전: 최종 확정/결제는 다음 두 조건이 모두 충족될 때만 실행된다.
//   1) 환경변수 RESERVATION_AUTO_CONFIRM=true
//   2) CLI 플래그 --confirm
// 둘 중 하나라도 없으면 결제 직전에서 정지하고 스크린샷만 남긴다.
//
// 사용:
//   npx tsx scripts/reservation-book.ts \
//     --url "https://app.catchtable.co.kr/ct/shop/perehil" \
//     --date 2026-07-04 --party 2 \
//     --desired-time "오후 9:00" --desired-time 21:30 \
//     [--name 홍길동] [--phone 01012345678] [--confirm]
import os from 'node:os';
import path from 'node:path';
import type { WatchJob } from '@/types/reservation';
import { getAdapter } from '@/lib/playwright/adapters';
import { launchPersistent } from '@/lib/playwright/session';
import { runBook } from '@/lib/playwright/book-reservation';
import { readAutoConfirmEnv } from '@/lib/playwright/booking-logic';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function argAll(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === `--${name}`) {
      const v = process.argv[i + 1];
      if (v && !v.startsWith('--')) out.push(v);
    }
  });
  return out;
}
const has = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const url = arg('url');
  const date = arg('date');
  const party = arg('party');
  if (!url || !date || !party) {
    console.error(
      'Usage: npm run reservation-book -- --url <URL> --date YYYY-MM-DD --party <N> ' +
        '[--desired-time HH:MM ...] [--name <NAME>] [--phone <PHONE>] [--confirm]',
    );
    process.exit(2);
  }

  const desiredTimes = argAll('desired-time')
    .flatMap((s) => s.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  const confirm = has('confirm');
  const partySize = Number(party);

  const adapter = getAdapter(url);
  if (!adapter) {
    console.error('지원하지 않는 예약 플랫폼입니다:', url);
    process.exit(2);
    return;
  }

  // 게이팅 상태를 시작 시 명확히 안내.
  const envOk = readAutoConfirmEnv();
  if (confirm && envOk) {
    console.warn(
      '⚠️ 자동 최종 확정이 활성화되어 있습니다 (RESERVATION_AUTO_CONFIRM=true + --confirm).',
    );
  } else {
    console.log(
      `[gate] 최종 확정 비활성 — 결제 직전 정지 예정 ` +
        `(RESERVATION_AUTO_CONFIRM=${envOk}, --confirm=${confirm})`,
    );
  }

  const context = await launchPersistent(adapter.name, { headless: false });
  const shotDir = path.join(os.tmpdir(), `meetpilot-book-${Date.now()}`);

  let exitCode = 2;
  try {
    const page = context.pages()[0] ?? (await context.newPage());

    await adapter.navigateToShop({ url, date, partySize, page });

    if (!(await adapter.isLoggedIn(page))) {
      console.error(
        `로그인이 필요합니다. \`npm run reservation-login -- --platform ${adapter.name}\` 로 먼저 로그인하세요.`,
      );
      exitCode = 3;
      return;
    }

    const parsed = await adapter.parseSlots({ page, date, partySize });
    console.log('[slots]', JSON.stringify(parsed));
    if (parsed.status !== 'available' || !parsed.slots?.length) {
      console.error('현재 예약 가능한 시간이 없습니다.');
      exitCode = 1;
      return;
    }

    const result = await runBook({
      adapter,
      page,
      slots: parsed.slots,
      desiredTimes,
      confirm,
      partySize,
      form: { name: arg('name'), phone: arg('phone') },
      shotDir,
      onUpdate: (patch: Partial<WatchJob>) =>
        console.log('[update]', JSON.stringify(patch)),
    });

    if (!result) {
      console.error('원하는 시간이 가용 목록에 없어 예약을 진행하지 않았습니다.');
      exitCode = 1;
      return;
    }

    console.log('\n[result]', JSON.stringify(result, null, 2));
    exitCode =
      result.outcome === 'confirmed' ||
      result.outcome === 'stopped_before_confirm'
        ? 0
        : 2;
  } finally {
    await context.close().catch(() => undefined);
    process.exit(exitCode);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
