/**
 * Playwright 예약 확인 CLI 테스트
 *
 * Usage:
 *   npm run reservation-check -- https://example.com/reservation
 */

const url = process.argv[2];

if (!url) {
  console.error("Usage: npm run reservation-check -- <reservation-url>");
  process.exit(1);
}

async function main() {
  // TODO: Playwright 설치 후 구현
  // import { chromium } from "playwright";
  console.log(`[reservation-check] Checking: ${url}`);
  console.log("Playwright 연동 예정");
}

main().catch(console.error);
