import { runWatch } from '@/lib/playwright/watch-reservation';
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
      'Usage: npm run reservation-watch -- --url <URL> --date YYYY-MM-DD --party <N> ' +
        '[--book] [--desired-time HH:MM ...] [--confirm]',
    );
    process.exit(2);
  }

  const desiredTimes = argAll('desired-time')
    .flatMap((s) => s.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  const confirm = has('confirm');

  if (confirm && readAutoConfirmEnv()) {
    console.warn(
      '⚠️ 자동 최종 확정 활성화 (RESERVATION_AUTO_CONFIRM=true + --confirm).',
    );
  }

  let stopped = false;
  process.on('SIGINT', () => {
    stopped = true;
    console.log('\n중단 요청...');
  });

  await runWatch(
    {
      bookingUrl: url,
      date,
      partySize: Number(party),
      autoBook: has('book'),
      desiredTimes: desiredTimes.length > 0 ? desiredTimes : undefined,
      confirm,
    },
    (patch) => console.log(new Date().toISOString(), JSON.stringify(patch)),
    () => stopped,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
