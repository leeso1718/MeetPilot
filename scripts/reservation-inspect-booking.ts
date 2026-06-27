// CatchTable 예약 "폼 + 최종 확인/결제" 직전 DOM을 캡처하는 독립 디버그 스크립트.
//
// scripts/reservation-inspect.ts 는 예약 드로어(시간 그리드)까지만 덤프한다.
// 이 스크립트는 한 단계 더 들어가서:
//   드로어 열기 → 날짜/인원 선택 → 시간 그리드 덤프 →
//   가용 시간 슬롯 클릭 → 예약하기/다음 → 예약 "폼" 덤프 →
//   최종 확인/결제 화면 직전까지 진행 → 그 화면 덤프 → 정지
// 한다. **최종 확정/결제 버튼은 절대 누르지 않는다.**
//
// 로그인 필요: 익명 L1로는 드로어를 못 연다. 반드시 로그인된 영속 프로필을 쓴다.
// (먼저 `npx tsx scripts/reservation-login.ts --platform catchtable` 로 로그인해 둘 것.)
//
// 사용:
//   npx tsx scripts/reservation-inspect-booking.ts \
//     --url "https://app.catchtable.co.kr/ct/shop/perehil" \
//     --date 2026-07-04 --party 2 --time 19:00
//
// 결과: .debug/booking-capture/ 아래에 단계별 HTML + PNG, 그리고 selectors.json
//
// 안전장치: 화면에 "결제/예약 완료" 류 최종 버튼이 보이면 클릭하지 않고 멈춘다.
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext, Page } from 'playwright';
// session.ts 는 동시 편집 대상이 아니므로 read-only import 안전.
import { launchPersistent } from '@/lib/playwright/session';

// ---------------------------------------------------------------------------
// catchtable 어댑터에서 복사한 selector / 로직 (adapters/catchtable.ts 는 동시
// 편집 중이라 import 하지 않고 필요한 부분만 그대로 옮겨 self-contained 하게 둔다).
// ---------------------------------------------------------------------------
const CLICK_TIMEOUT = 5000;
const SLOT_RELOAD_WAIT = 1500;
const TIME_BUTTONS = '.drawer-box .timeslot-swiper button';
const CALENDAR = '.drawer-box .mbsc-calendar';

// 진행(다음 단계로) 후보 버튼 텍스트 — 누르면 중간 단계로만 넘어가는 비파괴적 후보.
// "예약하기"는 최종 확정 버튼일 수 있어 의도적으로 제외(FINAL_TEXTS로 취급).
// "확인"은 "예약금 안내" 같은 안내 다이얼로그를 닫고 진행하는 용도. 단, 활성 드로어
// 제목이 결제/완료류면(FINAL_TITLE_HINTS) 누르지 않고 정지한다.
const PROCEED_TEXTS = ['다음', '선택 완료', '선택완료', '계속', '확인'];

// 활성 드로어 제목이 이 키워드를 포함하면 최종 단계로 간주하고 정지.
const FINAL_TITLE_HINTS = ['결제', '최종 확인', '예약 완료', '예약완료'];

// 최종(돌이킬 수 없는) 버튼 텍스트 — 활성 드로어에 보이면 절대 클릭하지 않고 정지.
const FINAL_TEXTS = [
  '결제하기',
  '결제 진행',
  '결제진행',
  '예약 완료',
  '예약완료',
  '동의하고 예약',
  '동의하고 결제',
  '카드로 결제',
  '간편결제',
  '신용카드 결제',
  '주문하기',
  '결제수단',
  '예약하기',
];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

// "2026-07-04" → "7월 4," (캘린더 aria-label 조각)
function dateAriaFragment(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}월 ${d.getDate()},`;
}

// ---------------------------------------------------------------------------
// 아티팩트 저장 헬퍼
// ---------------------------------------------------------------------------
const OUT_DIR = path.join(process.cwd(), '.debug', 'booking-capture');
let stepCounter = 0;

function ensureOutDir(): void {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

async function dump(page: Page, label: string): Promise<{ html: string; htmlPath: string; pngPath: string }> {
  stepCounter += 1;
  const prefix = `${String(stepCounter).padStart(2, '0')}-${label}`;
  const htmlPath = path.join(OUT_DIR, `${prefix}.html`);
  const pngPath = path.join(OUT_DIR, `${prefix}.png`);
  const html = await page.content();
  fs.writeFileSync(htmlPath, html, 'utf8');
  await page.screenshot({ path: pngPath, fullPage: true }).catch(() => undefined);
  console.log(`[dump] ${prefix}: ${htmlPath}`);
  console.log(`[dump] ${prefix}: ${pngPath}`);
  return { html, htmlPath, pngPath };
}

// ---------------------------------------------------------------------------
// 드로어 / 날짜 / 인원 / 시간
// ---------------------------------------------------------------------------
async function openBooking(page: Page): Promise<boolean> {
  if (await page.$(CALENDAR)) return true;
  const trigger = page
    .locator('aside button:has-text("예약하기"), button:has-text("예약하기")')
    .first();
  await trigger.click({ timeout: CLICK_TIMEOUT }).catch(() => undefined);
  await page.waitForSelector(CALENDAR, { timeout: CLICK_TIMEOUT }).catch(() => undefined);
  return (await page.$(CALENDAR)) !== null;
}

type DateSelectResult = 'ok' | 'disabled' | 'notfound';

async function selectDate(page: Page, date: string): Promise<DateSelectResult> {
  const frag = dateAriaFragment(date);
  if (!frag) return 'notfound';
  const enabled = page.locator(
    `.drawer-box .mbsc-calendar-cell-text[aria-label*="${frag}"]:not([aria-disabled="true"])`,
  );
  if ((await enabled.count()) > 0) {
    await enabled.first().click({ timeout: CLICK_TIMEOUT }).catch(() => undefined);
    return 'ok';
  }
  const any = page.locator(`.drawer-box .mbsc-calendar-cell-text[aria-label*="${frag}"]`);
  if ((await any.count()) > 0) return 'disabled';
  return 'notfound';
}

async function selectParty(page: Page, party: number): Promise<void> {
  const input = page
    .locator(`.drawer-box input[name="personCount"][value="${party}"]`)
    .first();
  if ((await input.count()) === 0) return;
  await input.check({ force: true }).catch(async () => {
    await page
      .locator(`.drawer-box label:has(input[value="${party}"])`)
      .first()
      .click({ timeout: CLICK_TIMEOUT })
      .catch(() => undefined);
  });
}

interface TimeBtn {
  time: string;
  busy: boolean;
}

async function readTimeButtons(page: Page): Promise<TimeBtn[] | null> {
  return page.evaluate((sel) => {
    const btns = Array.from(document.querySelectorAll(sel));
    if (btns.length === 0) return null;
    const out: { time: string; busy: boolean }[] = [];
    for (const b of btns) {
      if (b.getAttribute('aria-hidden') === 'true') continue;
      const text = (b.textContent ?? '').trim();
      const m = text.match(/(오전|오후)?\s*\d{1,2}:\d{2}/);
      if (!m) continue;
      const busy =
        b.getAttribute('data-busy') === 'true' ||
        b.getAttribute('aria-disabled') === 'true';
      out.push({ time: m[0].replace(/\s+/g, ' ').trim(), busy });
    }
    return out;
  }, TIME_BUTTONS);
}

// 캘린더에서 "예약 가능"(enabled)으로 보이는 날짜 조각들 (블로커 보고용)
async function readEnabledDates(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cells = Array.from(
      document.querySelectorAll('.drawer-box .mbsc-calendar-cell-text'),
    );
    const out: string[] = [];
    for (const c of cells) {
      if (c.getAttribute('aria-disabled') === 'true') continue;
      const label = c.getAttribute('aria-label') ?? '';
      if (label) out.push(label.trim());
    }
    return Array.from(new Set(out)).slice(0, 40);
  });
}

// ---------------------------------------------------------------------------
// 폼/버튼 selector 스캐너
// ---------------------------------------------------------------------------
interface ScannedSelectors {
  inputs: { name: string; type: string; id: string; placeholder: string; value: string }[];
  textareas: { name: string; id: string; placeholder: string }[];
  checkboxes: { name: string; id: string; label: string; checked: boolean }[];
  buttons: { text: string; type: string; id: string; cls: string; disabled: boolean }[];
}

// 현재 활성 드로어(.drawer-box 중 마지막=최상단)로 스코프. 없으면 document.
async function scanSelectors(page: Page): Promise<ScannedSelectors> {
  return page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll('.drawer-box'));
    const root: ParentNode = boxes.length > 0 ? boxes[boxes.length - 1] : document;
    const inputs = Array.from(root.querySelectorAll('input')).map((el) => ({
      name: el.getAttribute('name') ?? '',
      type: el.getAttribute('type') ?? 'text',
      id: el.id ?? '',
      placeholder: el.getAttribute('placeholder') ?? '',
      value: (el.getAttribute('value') ?? '').slice(0, 40),
    }));
    const textareas = Array.from(root.querySelectorAll('textarea')).map((el) => ({
      name: el.getAttribute('name') ?? '',
      id: el.id ?? '',
      placeholder: el.getAttribute('placeholder') ?? '',
    }));
    const checkboxes = Array.from(root.querySelectorAll('input[type="checkbox"]')).map(
      (el) => {
        const id = el.id || '';
        let label = '';
        if (id) {
          const forEl = document.querySelector(`label[for="${id}"]`);
          label = forEl ? (forEl.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
        }
        if (!label) {
          const wrap = el.closest('label');
          label = wrap ? (wrap.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
        }
        return {
          name: el.getAttribute('name') ?? '',
          id,
          label: label.slice(0, 80),
          checked: (el as HTMLInputElement).checked,
        };
      },
    );
    const buttons = Array.from(root.querySelectorAll('button, a[role="button"]'))
      .map((el) => ({
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
        type: el.getAttribute('type') ?? '',
        id: el.id ?? '',
        cls: (el.className ?? '').toString().slice(0, 80),
        disabled:
          el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true',
      }))
      .filter((b) => b.text.length > 0);
    return { inputs, textareas, checkboxes, buttons };
  });
}

// 활성 드로어(.drawer-box 마지막)의 제목 텍스트.
async function activeDrawerTitle(page: Page): Promise<string> {
  return page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll('.drawer-box'));
    const box = boxes[boxes.length - 1];
    if (!box) return '';
    const t = box.querySelector('.drawer-box-title, h1, h2, h3');
    return t ? (t.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
  });
}

// 활성 드로어 안에서만 "최종 결제/완료" 버튼을 검사한다.
// (shop 배경 페이지에도 "예약하기" 버튼이 상주하므로 전체 페이지 스캔은 오탐을 낸다.)
async function findFinalButton(page: Page): Promise<string | null> {
  return page.evaluate((finalTexts) => {
    const boxes = Array.from(document.querySelectorAll('.drawer-box'));
    const root: ParentNode = boxes.length > 0 ? boxes[boxes.length - 1] : document;
    const btns = Array.from(root.querySelectorAll('button, a[role="button"]'));
    for (const b of btns) {
      const t = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!t) continue;
      for (const ft of finalTexts) {
        if (t.includes(ft)) return t;
      }
    }
    return null;
  }, FINAL_TEXTS);
}

// 활성 드로어에 라디오 옵션(테이블 타입/좌석 등)이 있고 아직 선택 안 됐으면
// 첫 번째 "활성(aria-disabled=false)" 옵션을 선택한다. 선택했으면 라벨 반환.
async function selectRadioIfNeeded(page: Page): Promise<string | null> {
  const drawer = page.locator('.drawer-box').last();
  const group = drawer.locator('[role="radiogroup"]').first();
  if ((await group.count()) === 0) return null;
  // 이미 선택된 옵션이 있으면 건너뜀
  const checked = group.locator('[role="radio"][aria-checked="true"]');
  if ((await checked.count()) > 0) return null;
  const enabled = group.locator('[role="radio"][aria-disabled="false"]').first();
  if ((await enabled.count()) === 0) return null;
  const label = (await enabled.getAttribute('aria-label')) ?? '(radio)';
  await enabled.click({ timeout: CLICK_TIMEOUT }).catch(() => undefined);
  return label;
}

// 활성 드로어 footer의 "진행" 버튼(다음/선택 완료 등)을 찾아 클릭. 누른 텍스트 반환.
// "예약하기"는 최종 확정일 수 있으므로 PROCEED_TEXTS에서 제외하고 FINAL_TEXTS로 취급.
async function clickProceed(page: Page): Promise<string | null> {
  const drawer = page.locator('.drawer-box').last();
  for (const t of PROCEED_TEXTS) {
    const btn = drawer.getByRole('button', { name: t }).first();
    if ((await btn.count()) === 0) continue;
    const disabled = await btn.isDisabled().catch(() => true);
    if (disabled) continue;
    const clicked = await btn
      .click({ timeout: CLICK_TIMEOUT })
      .then(() => true)
      .catch(() => false);
    if (clicked) return t;
  }
  return null;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main() {
  const url = arg('url') ?? 'https://app.catchtable.co.kr/ct/shop/perehil';
  const date = arg('date') ?? '2026-07-04';
  const party = Number(arg('party') ?? '2');
  const desiredTime = arg('time'); // 예: "19:00"

  ensureOutDir();
  console.log('[booking-inspect] 설정', JSON.stringify({ url, date, party, desiredTime }));

  const summary: Record<string, unknown> = { url, date, party, desiredTime };
  let context: BrowserContext | null = null;

  try {
    context = await launchPersistent('catchtable', { headless: false });
    const page = context.pages()[0] ?? (await context.newPage());

    // 1) 홈 경유 후 shop 진입 (SPA deep-link 흰화면 회피)
    console.log('[booking-inspect] 홈 경유 → shop 이동...');
    await page
      .goto('https://app.catchtable.co.kr', { timeout: 8000, waitUntil: 'domcontentloaded' })
      .catch(() => undefined);
    await page.goto(url, { timeout: 8000, waitUntil: 'domcontentloaded' }).catch(() => undefined);
    await page.waitForTimeout(2000);

    // 2) 드로어 열기
    const opened = await openBooking(page);
    if (!opened) {
      await dump(page, 'no-drawer');
      console.error(
        '\n[blocker] 예약 드로어를 열 수 없습니다. 로그인 안 됨일 가능성이 큽니다.\n' +
          '  먼저 `npx tsx scripts/reservation-login.ts --platform catchtable` 로 로그인하세요.',
      );
      summary.reachedForm = false;
      summary.stoppedAt = 'no-drawer';
      writeSummary(summary);
      console.log('\n브라우저는 열어둡니다. 확인 후 Ctrl+C로 종료하세요.');
      return;
    }

    // 3) 날짜 + 인원 선택
    const dateResult = await selectDate(page, date);
    await selectParty(page, party);
    await page.waitForTimeout(SLOT_RELOAD_WAIT);

    // 시간 그리드 덤프
    await dump(page, 'timegrid');
    const timeBtns = await readTimeButtons(page);
    const freeTimes = timeBtns
      ? Array.from(new Set(timeBtns.filter((b) => !b.busy).map((b) => b.time)))
      : [];
    summary.dateSelect = dateResult;
    summary.timeButtons = timeBtns;
    summary.freeTimes = freeTimes;

    console.log(`\n[booking-inspect] 날짜 선택 결과: ${dateResult}`);
    console.log(`[booking-inspect] 시간 버튼: ${JSON.stringify(timeBtns)}`);
    console.log(`[booking-inspect] 가용 시간: ${JSON.stringify(freeTimes)}`);

    // 날짜 자체가 막혔거나 가용 슬롯이 없으면 블로커 보고 후 종료.
    if (dateResult !== 'ok' || freeTimes.length === 0) {
      const enabledDates = await readEnabledDates(page);
      summary.reachedForm = false;
      summary.stoppedAt = 'no-available-slot';
      summary.enabledDatesInDrawer = enabledDates;
      writeSummary(summary);
      console.error(
        `\n[blocker] No available slot at ${url} / ${date} — to capture the booking-form + ` +
          'confirm DOM we need a shop URL + date that currently has an OPEN reservation slot. ' +
          'Please provide one.',
      );
      if (enabledDates.length > 0) {
        console.error(
          `[hint] 드로어에서 enabled(예약 가능)로 보이는 날짜 후보: ${JSON.stringify(enabledDates)}`,
        );
      }
      console.log('\n브라우저는 열어둡니다. 확인 후 Ctrl+C로 종료하세요.');
      return;
    }

    // 4) 시간 슬롯 클릭 (desiredTime 우선, 없으면 첫 가용)
    const targetTime =
      (desiredTime && freeTimes.find((t) => t.includes(desiredTime))) || freeTimes[0];
    console.log(`\n[booking-inspect] 선택 시간: ${targetTime}`);
    // 스와이퍼가 시간 버튼을 복제하므로 보이는(:visible) 버튼만 클릭한다.
    // 클릭 후 다음 단계 드로어(footer 있는 .drawer-box)가 열릴 때까지 대기. 1회 재시도.
    summary.selectedTime = targetTime;
    summary.timeSlotSelector = `${TIME_BUTTONS}:visible >> text="${targetTime}"`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const slotBtn = page
        .locator(`${TIME_BUTTONS}:visible`, { hasText: targetTime })
        .first();
      if ((await slotBtn.count()) === 0) break;
      await slotBtn.scrollIntoViewIfNeeded().catch(() => undefined);
      await slotBtn.click({ timeout: CLICK_TIMEOUT }).catch(() => undefined);
      const advanced = await page
        .waitForSelector('.drawer-box-footer', { timeout: 6000 })
        .then(() => true)
        .catch(() => false);
      if (advanced) break;
      console.log(`[booking-inspect] 시간 클릭 후 다음 단계 미감지, 재시도(${attempt + 1})`);
      await page.waitForTimeout(1000);
    }
    await page.waitForTimeout(1200);

    // 시간 선택 직후 화면 덤프
    await dump(page, 'after-time-select');

    // 4-b) 단계 진행: 매 단계 (1) 최종버튼 검사 → 있으면 정지,
    //      (2) 라디오 옵션(테이블 타입 등) 선택, (3) 다음/계속 클릭.
    let reachedForm = false;
    let stepIdx = 0;
    for (let step = 0; step < 8; step += 1) {
      // 최종(돌이킬 수 없는) 버튼이 활성 드로어에 보이면 즉시 정지 + 캡처.
      const finalBtn = await findFinalButton(page);
      if (finalBtn) {
        await captureFinal(page, summary, finalBtn);
        return;
      }

      // 드로어 제목이 결제/완료류면 최종 단계로 보고 정지 + 캡처.
      const title = await activeDrawerTitle(page);
      if (title && FINAL_TITLE_HINTS.some((h) => title.includes(h))) {
        await captureFinal(page, summary, `(drawer title) ${title}`);
        return;
      }

      // 라디오 옵션(테이블 타입/좌석 등)이 있으면 선택.
      const picked = await selectRadioIfNeeded(page);
      if (picked) {
        console.log(`[booking-inspect] 옵션 선택: "${picked}"`);
        await page.waitForTimeout(800);
      }

      // 다음/계속 등 비파괴 진행 버튼 클릭.
      const proceeded = await clickProceed(page);
      if (!proceeded) {
        if (picked) {
          // 옵션만 골랐고 진행 버튼이 아직 없으면 한 번 더 루프 돌며 재시도.
          continue;
        }
        console.log('[booking-inspect] 더 누를 진행 버튼이 없습니다.');
        break;
      }
      console.log(`[booking-inspect] 진행 버튼 클릭: "${proceeded}"`);
      await page.waitForLoadState('domcontentloaded').catch(() => undefined);
      await page.waitForTimeout(1800);

      // 진행 후 화면 덤프 + selector 스캔
      stepIdx += 1;
      const label = reachedForm ? `step-${stepIdx}` : 'form';
      await dump(page, label);
      const scanned = await scanSelectors(page);
      if (!reachedForm) {
        summary.formSelectors = scanned;
        reachedForm = true;
      } else {
        summary[`stepSelectors_${stepIdx}`] = scanned;
      }
    }

    // 루프 종료 후 마지막으로 한 번 더 최종 버튼 검사.
    const lateFinal = await findFinalButton(page);
    if (lateFinal) {
      await captureFinal(page, summary, lateFinal);
      return;
    }

    summary.reachedForm = reachedForm;
    summary.stoppedAt = reachedForm ? 'form-no-final-button-found' : 'could-not-reach-form';

    // 마지막 상태 덤프 + selector 스캔
    await dump(page, 'final-state');
    summary.finalStateSelectors = await scanSelectors(page);
    writeSummary(summary);
    printSelectorReport(summary);
    console.log('\n브라우저는 열어둡니다. 확인 후 Ctrl+C로 종료하세요.');
  } catch (err) {
    console.error('[booking-inspect] 오류:', err);
    summary.error = String(err);
    writeSummary(summary);
  }
  // context는 일부러 닫지 않는다 (사람이 화면 확인). 필요시 Ctrl+C.
}

// 최종 확인/결제 화면 캡처 + 정지 (클릭 안 함).
async function captureFinal(
  page: Page,
  summary: Record<string, unknown>,
  finalBtnText: string,
): Promise<void> {
  console.log(`\n[SAFE-STOP] 최종 확인/결제 버튼 감지: "${finalBtnText}" — 클릭하지 않고 정지합니다.`);
  await dump(page, 'final-confirm');
  const scanned = await scanSelectors(page);
  summary.reachedForm = true;
  summary.reachedFinalConfirm = true;
  summary.stoppedAt = 'final-confirm-screen';
  summary.finalButtonText = finalBtnText;
  summary.finalConfirmSelectors = scanned;
  // 최종 버튼 후보 selector 추출
  const matches = scanned.buttons.filter((b) =>
    FINAL_TEXTS.some((ft) => b.text.includes(ft)),
  );
  summary.finalButtonCandidates = matches;
  writeSummary(summary);
  printSelectorReport(summary);
  console.log('\n[SAFE-STOP] 캡처 완료. 예약/결제는 진행하지 않았습니다. Ctrl+C로 종료하세요.');
}

function writeSummary(summary: Record<string, unknown>): void {
  const p = path.join(OUT_DIR, 'selectors.json');
  fs.writeFileSync(p, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`[summary] ${p}`);
}

// 여러 단계 스캔 중 필드가 가장 많은(가장 정보량 많은) 스캔을 고른다.
function richestScan(summary: Record<string, unknown>): ScannedSelectors | undefined {
  const candidates: ScannedSelectors[] = [];
  for (const key of Object.keys(summary)) {
    if (
      key === 'finalConfirmSelectors' ||
      key === 'formSelectors' ||
      key === 'finalStateSelectors' ||
      key.startsWith('stepSelectors_')
    ) {
      const v = summary[key] as ScannedSelectors | undefined;
      if (v) candidates.push(v);
    }
  }
  if (candidates.length === 0) return undefined;
  const score = (s: ScannedSelectors) =>
    s.inputs.length + s.textareas.length + s.checkboxes.length;
  return candidates.sort((a, b) => score(b) - score(a))[0];
}

function printSelectorReport(summary: Record<string, unknown>): void {
  console.log('\n========== KEY SELECTORS ==========');
  console.log(`time slot button : ${summary.timeSlotSelector ?? '(n/a)'}`);
  const form = richestScan(summary);
  if (form) {
    console.log('-- form inputs --');
    for (const i of form.inputs) {
      console.log(`  input name="${i.name}" type="${i.type}" id="${i.id}" ph="${i.placeholder}"`);
    }
    for (const t of form.textareas) {
      console.log(`  textarea name="${t.name}" id="${t.id}" ph="${t.placeholder}"`);
    }
    for (const c of form.checkboxes) {
      console.log(`  checkbox name="${c.name}" id="${c.id}" label="${c.label}"`);
    }
    console.log('-- proceed/next buttons --');
    for (const b of form.buttons) {
      console.log(`  button text="${b.text}" type="${b.type}" id="${b.id}" disabled=${b.disabled}`);
    }
  }
  const finalCands = summary.finalButtonCandidates as ScannedSelectors['buttons'] | undefined;
  if (finalCands && finalCands.length > 0) {
    console.log('-- FINAL confirm/pay button candidates (NOT clicked) --');
    for (const b of finalCands) {
      console.log(`  button text="${b.text}" type="${b.type}" id="${b.id}" cls="${b.cls}"`);
    }
  }
  console.log('===================================');
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
