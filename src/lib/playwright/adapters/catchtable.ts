import path from 'node:path';
import type { Page, Locator } from 'playwright';
import type {
  ReservationAdapter,
  AdapterCheckParams,
  AdapterResult,
  BookParams,
  EnterBookingResult,
  SlotParseResult,
} from '../types';
import type { BookResult, BookStepName, BookStepShot } from '@/types/reservation';

const LOAD_TIMEOUT = 8000;
const CLICK_TIMEOUT = 5000;
const SLOT_RELOAD_WAIT = 1500;
const FORM_TIMEOUT = 6000;

// 예약 드로어 내부 시간 그리드 (shop 페이지 날짜 띠와 클래스가 같아 .drawer-box로 스코프)
const TIME_BUTTONS = '.drawer-box .timeslot-swiper button';
const CALENDAR = '.drawer-box .mbsc-calendar';

// ⚠️ TODO(live-inspect): 아래 셀렉터들은 실제 CatchTable 예약 폼/확정/결제 DOM을
// 아직 확인하지 않은 PLACEHOLDER다. `npm run reservation-inspect`로 실제 예약 폼
// HTML을 떠서 반드시 확정해야 한다. 확정 전까지는 매칭되지 않으므로 completeBooking은
// 절대 추측 클릭을 하지 않고 'unknown' 상태로 안전하게 정지한다.
const BOOKING_FORM = {
  // 시간 선택 직후 나타나는 예약자 정보/요청사항 폼 컨테이너
  container: '[data-testid="booking-form"]', // TODO(live-inspect)
  nameInput: 'input[name="reserverName"]', // TODO(live-inspect)
  phoneInput: 'input[name="reserverPhone"]', // TODO(live-inspect)
  requestInput: 'textarea[name="request"]', // TODO(live-inspect)
} as const;

const BOOKING_CONFIRM = {
  // 최종 "예약 확정"/"결제하기" 버튼 — 이 클릭이 곧 비가역 확정이다.
  finalButton: 'button[data-testid="booking-confirm-final"]', // TODO(live-inspect)
  // 확정 성공 후에만 나타나는 지표 (완료 페이지/예약번호 등)
  successIndicator: '[data-testid="booking-success"]', // TODO(live-inspect)
} as const;

export interface TimeBtn {
  time: string; // "오후 9:00"
  busy: boolean;
}

// 요청 날짜를 캘린더 aria-label 조각으로 변환 ("2026-07-04" → "7월 4,")
export function dateAriaFragment(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}월 ${d.getDate()},`;
}

// 순수 로직: 시간 버튼 목록 → 예약 가능 여부
export function summarizeTimes(btns: TimeBtn[] | null): SlotParseResult {
  if (btns === null) {
    return { status: 'unknown', message: '시간 정보를 찾을 수 없습니다' };
  }
  const free = Array.from(new Set(btns.filter((b) => !b.busy).map((b) => b.time)));
  if (free.length > 0) {
    return { status: 'available', slots: free };
  }
  return { status: 'unavailable', message: '예약 가능한 시간이 없습니다' };
}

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
  const any = page.locator(
    `.drawer-box .mbsc-calendar-cell-text[aria-label*="${frag}"]`,
  );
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

async function readBookingTimes(
  page: Page,
  date: string,
  party: number,
): Promise<SlotParseResult> {
  if (!(await openBooking(page))) {
    return { status: 'unknown', message: '예약 화면을 열 수 없습니다' };
  }
  const sel = await selectDate(page, date);
  if (sel === 'disabled') {
    return { status: 'unavailable', message: '해당 날짜는 예약할 수 없습니다' };
  }
  if (sel === 'notfound') {
    return { status: 'unknown', message: '해당 날짜를 캘린더에서 찾을 수 없습니다' };
  }
  await selectParty(page, party);
  await page.waitForTimeout(SLOT_RELOAD_WAIT);
  const btns = await readTimeButtons(page);
  if (process.env.RESERVATION_DEBUG === 'true') {
    console.error('[catchtable:debug] time buttons', JSON.stringify(btns));
  }
  return summarizeTimes(btns);
}

export const catchtableAdapter: ReservationAdapter = {
  name: 'catchtable',

  canHandle(url: string): boolean {
    try {
      return new URL(url).hostname.includes('catchtable.co.kr');
    } catch {
      return false;
    }
  },

  async check({
    url,
    date,
    partySize,
    page,
  }: AdapterCheckParams): Promise<AdapterResult> {
    try {
      await page.goto(url, {
        timeout: LOAD_TIMEOUT,
        waitUntil: 'domcontentloaded',
      });
      return await readBookingTimes(page, date, partySize);
    } catch {
      return {
        status: 'unknown',
        message: '예약 페이지 확인 중 오류가 발생했습니다',
      };
    }
  },

  async navigateToShop({ url, date, partySize, page }: AdapterCheckParams): Promise<void> {
    // CatchTable은 SPA. 직접 deep URL은 흰화면이 날 수 있어 홈을 먼저 경유한다.
    await page
      .goto('https://app.catchtable.co.kr', {
        timeout: LOAD_TIMEOUT,
        waitUntil: 'domcontentloaded',
      })
      .catch(() => undefined);
    await page.goto(url, {
      timeout: LOAD_TIMEOUT,
      waitUntil: 'domcontentloaded',
    });
    // 예약 드로어를 미리 열고 날짜/인원까지 맞춰둔다 (이후 parseSlots가 빠르게 동작).
    await openBooking(page);
    await selectDate(page, date).catch(() => undefined);
    await selectParty(page, partySize).catch(() => undefined);
  },

  async parseSlots({ page, date, partySize }): Promise<SlotParseResult> {
    return readBookingTimes(page, date, partySize);
  },

  async isLoggedIn(page: Page): Promise<boolean> {
    if (process.env.RESERVATION_SKIP_LOGIN_CHECK === 'true') return true;
    const loginTrigger = await page
      .$('a[href*="login"], button:has-text("로그인"), a:has-text("로그인")')
      .catch(() => null);
    return loginTrigger === null;
  },

  async enterBooking({
    page,
    slot,
    screenshotPath,
  }): Promise<EnterBookingResult> {
    try {
      // 시간 버튼 클릭 → 예약 폼 진입. 결제/확정은 절대 누르지 않는다.
      const btn = page
        .locator(TIME_BUTTONS, { hasText: slot })
        .first();
      await btn.click({ timeout: CLICK_TIMEOUT });
      await page.waitForLoadState('domcontentloaded').catch(() => undefined);
      await page.screenshot({ path: screenshotPath, fullPage: true });
      return {
        ok: true,
        screenshotPath,
        message: `${slot} 시간 선택 완료. 결제 직전 단계입니다. 스크린샷 확인 후 직접 진행하세요.`,
      };
    } catch {
      return { ok: false, message: '시간 선택/예약 폼 진입 실패' };
    }
  },

  async completeBooking(params: BookParams): Promise<BookResult> {
    return completeCatchtableBooking(params);
  },
};

// 단계별 스크린샷 + 구조화 로그를 남기는 헬퍼.
function makeStepRecorder(
  page: Page,
  shotDir: string,
  steps: BookStepShot[],
  onStep?: (s: BookStepShot) => void,
) {
  return async (
    step: BookStepName,
    ok: boolean,
    detail?: string,
  ): Promise<BookStepShot> => {
    const screenshotPath = path.join(shotDir, `${step}.png`);
    await page
      .screenshot({ path: screenshotPath, fullPage: true })
      .catch(() => undefined);
    const shot: BookStepShot = {
      step,
      ok,
      detail,
      screenshotPath,
      at: new Date().toISOString(),
    };
    steps.push(shot);
    if (process.env.RESERVATION_DEBUG === 'true') {
      console.error('[catchtable:book]', JSON.stringify(shot));
    }
    onStep?.(shot);
    return shot;
  };
}

// 폼 필드가 존재할 때만 best-effort로 채운다(없으면 조용히 건너뜀).
async function fillIfPresent(
  page: Page,
  selector: string,
  value?: string,
): Promise<void> {
  if (!value) return;
  const field = page.locator(selector).first();
  if ((await field.count()) === 0) return;
  await field.fill(value, { timeout: CLICK_TIMEOUT }).catch(() => undefined);
}

async function completeCatchtableBooking(
  params: BookParams,
): Promise<BookResult> {
  const { page, slot, confirm, form, shotDir, onStep } = params;
  const steps: BookStepShot[] = [];
  const record = makeStepRecorder(page, shotDir, steps, onStep);

  try {
    // 1) 시간 슬롯 선택 (실제 셀렉터 — 검증됨)
    const timeBtn: Locator = page
      .locator(TIME_BUTTONS, { hasText: slot })
      .first();
    if ((await timeBtn.count()) === 0) {
      await record('time_selected', false, `시간 버튼 미발견: "${slot}"`);
      return {
        outcome: 'unknown',
        matchedTime: slot,
        steps,
        message: `예상한 시간 버튼("${slot}")을 찾지 못해 정지했습니다.`,
      };
    }
    await timeBtn.click({ timeout: CLICK_TIMEOUT });
    await page.waitForLoadState('domcontentloaded').catch(() => undefined);
    await record('time_selected', true, slot);

    // 2) 예약 폼 — ⚠️ TODO 셀렉터. 미발견 시 추측하지 않고 안전 정지.
    await page
      .waitForSelector(BOOKING_FORM.container, { timeout: FORM_TIMEOUT })
      .catch(() => undefined);
    const formEl = page.locator(BOOKING_FORM.container).first();
    if ((await formEl.count()) === 0) {
      await record(
        'form_filled',
        false,
        `예약 폼 컨테이너(${BOOKING_FORM.container}) 미발견 — 셀렉터 미확정(live-inspect 필요).`,
      );
      return {
        outcome: 'unknown',
        matchedTime: slot,
        steps,
        message:
          '시간 선택까지는 성공했으나 예약 폼 DOM을 확인하지 못했습니다. ' +
          'reservation-inspect로 실제 폼 셀렉터를 확정해야 합니다(안전 정지).',
      };
    }
    await fillIfPresent(page, BOOKING_FORM.nameInput, form?.name);
    await fillIfPresent(page, BOOKING_FORM.phoneInput, form?.phone);
    await fillIfPresent(page, BOOKING_FORM.requestInput, form?.request);
    await record('form_filled', true);

    // 3) 최종 확정 버튼 존재 확인 — ⚠️ TODO 셀렉터. 미발견 시 안전 정지.
    const confirmBtn = page.locator(BOOKING_CONFIRM.finalButton).first();
    if ((await confirmBtn.count()) === 0) {
      await record(
        'pre_confirm',
        false,
        `최종 확정 버튼(${BOOKING_CONFIRM.finalButton}) 미발견 — 셀렉터 미확정(live-inspect 필요).`,
      );
      return {
        outcome: 'unknown',
        matchedTime: slot,
        steps,
        message:
          '폼 작성까지는 진행했으나 최종 확정 버튼 DOM을 확인하지 못했습니다(안전 정지).',
      };
    }
    await record('pre_confirm', true);

    // 4) 게이팅: confirm=false면 여기서 정지 (기본/안전 동작).
    if (!confirm) {
      return {
        outcome: 'stopped_before_confirm',
        matchedTime: slot,
        steps,
        message:
          '결제/확정 직전에서 정지했습니다. 자동 확정이 비활성화되어 있어 클릭하지 않았습니다.',
      };
    }

    // 5) 게이팅 통과 — 최종 확정 클릭 후 성공 지표 검증.
    await confirmBtn.click({ timeout: CLICK_TIMEOUT });
    const success = page.locator(BOOKING_CONFIRM.successIndicator).first();
    const confirmed = await success
      .waitFor({ state: 'visible', timeout: FORM_TIMEOUT })
      .then(() => true)
      .catch(() => false);
    await record('post_confirm', confirmed);
    if (!confirmed) {
      return {
        outcome: 'unknown',
        matchedTime: slot,
        steps,
        message:
          '최종 확정을 시도했으나 성공 지표를 확인하지 못했습니다. 수동 확인이 필요합니다.',
      };
    }
    return {
      outcome: 'confirmed',
      matchedTime: slot,
      steps,
      message: `${slot} 예약을 최종 확정했습니다.`,
    };
  } catch (err) {
    await record(
      'pre_confirm',
      false,
      err instanceof Error ? err.message : String(err),
    );
    return {
      outcome: 'error',
      matchedTime: slot,
      steps,
      message: '예약 진행 중 예외가 발생해 정지했습니다.',
    };
  }
}
