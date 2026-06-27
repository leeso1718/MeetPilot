// CLI는 환경변수와 무관하게 항상 실제 스크래핑한다.
process.env.PLAYWRIGHT_ENABLED = 'true';

import { checkReservation } from '@/lib/playwright/check-reservation';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const url = arg('url');
  const date = arg('date');
  const party = arg('party');
  if (!url || !date || !party) {
    console.error(
      'Usage: npm run reservation-check -- --url <URL> --date YYYY-MM-DD --party <N>',
    );
    process.exit(2);
  }

  const result = await checkReservation({
    bookingUrl: url,
    date,
    partySize: Number(party),
  });
  console.log(JSON.stringify(result, null, 2));

  const code =
    result.status === 'available' ? 0 : result.status === 'unavailable' ? 1 : 2;
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
