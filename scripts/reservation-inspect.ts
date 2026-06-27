// 예약 플로우(날짜·인원·시간 → 시간 그리드) DOM을 떠오는 디버그 헬퍼.
// 시간 selector를 확정하려면 실제 예약 플로우의 HTML이 필요하다.
// headed 브라우저로 shop 페이지를 열고 예약 진입 버튼을 누른 뒤,
// 열린 화면의 HTML과 스크린샷을 파일로 저장한다.
//
// 사용:
//   npx tsx scripts/reservation-inspect.ts --url "https://app.catchtable.co.kr/ct/shop/perehil" --date 2026-07-04 --party 2
//
// 결과:
//   .debug/inspect-<timestamp>.html  (열린 화면 전체 HTML)
//   .debug/inspect-<timestamp>.png   (스크린샷)
//   콘솔에 HH:MM 패턴 후보 텍스트 출력
import fs from 'node:fs';
import path from 'node:path';
import { launchPersistent } from '@/lib/playwright/session';
import { catchtableAdapter } from '@/lib/playwright/adapters/catchtable';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const url = arg('url');
  const date = arg('date') ?? '';
  const party = Number(arg('party') ?? '2');
  if (!url) {
    console.error(
      'Usage: npx tsx scripts/reservation-inspect.ts --url <shopUrl> [--date YYYY-MM-DD] [--party N]',
    );
    process.exit(2);
  }

  const outDir = path.join(process.cwd(), '.debug');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const htmlPath = path.join(outDir, `inspect-${stamp}.html`);
  const pngPath = path.join(outDir, `inspect-${stamp}.png`);

  const context = await launchPersistent('catchtable', { headless: false });
  const page = context.pages()[0] ?? (await context.newPage());

  console.log('[inspect] shop 페이지로 이동...');
  await catchtableAdapter.navigateToShop({ url, date, partySize: party, page });

  // 예약 진입 버튼 클릭 (여러 후보 시도)
  const triggers = [
    'button:has-text("예약하기")',
    'button:has-text("날짜")',
    'a:has-text("예약 가능 날짜 찾기")',
  ];
  let clicked = false;
  for (const sel of triggers) {
    const btn = page.locator(sel).first();
    if ((await btn.count()) > 0) {
      try {
        await btn.click({ timeout: 4000 });
        console.log(`[inspect] 클릭 성공: ${sel}`);
        clicked = true;
        break;
      } catch {
        // 다음 후보
      }
    }
  }
  if (!clicked) console.log('[inspect] 예약 진입 버튼을 못 찾음. 현재 화면 그대로 덤프.');

  // 예약 플로우 렌더 대기
  await page.waitForTimeout(3500);

  const html = await page.content();
  fs.writeFileSync(htmlPath, html, 'utf8');
  await page.screenshot({ path: pngPath, fullPage: true }).catch(() => undefined);

  // HH:MM 패턴 후보 텍스트 추출 (시간 그리드 위치 파악용)
  const candidates = await page.evaluate(() => {
    const out: { tag: string; cls: string; text: string }[] = [];
    const els = Array.from(document.querySelectorAll('button, div, span, li'));
    for (const el of els) {
      const t = (el.textContent ?? '').trim();
      if (/^\d{1,2}:\d{2}$/.test(t)) {
        out.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.className ?? '').toString().slice(0, 80),
          text: t,
        });
      }
    }
    return out.slice(0, 40);
  });

  console.log(`\n[inspect] HTML 저장: ${htmlPath}`);
  console.log(`[inspect] 스샷 저장: ${pngPath}`);
  console.log(`[inspect] HH:MM 후보 ${candidates.length}개:`);
  console.log(JSON.stringify(candidates, null, 2));
  console.log('\n브라우저는 열린 상태로 둡니다. 확인 후 Ctrl+C로 종료하세요.');
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
