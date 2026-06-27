import path from 'node:path';
import type { Page, ElementHandle } from 'playwright';

type SlotHandle = ElementHandle<SVGElement | HTMLElement>;
import type {
  ReservationAdapter,
  AdapterCheckParams,
  AdapterResult,
  BookParams,
  EnterBookingResult,
  SlotParseResult,
} from '../types';
import type { BookResult, BookStepShot } from '@/types/reservation';

const LOAD_TIMEOUT = 8000;
const SELECTOR_TIMEOUT = 5000;
const SLOT_SELECTOR =
  '[class*="time"], [class*="Time"], button[class*="slot"]';

export function parseNaverSlots(
  slotTexts: string[],
  slotDisabled: boolean[],
): SlotParseResult {
  if (slotTexts.length === 0) {
    return {
      status: 'unknown',
      message: '예약 페이지 확인 중 오류가 발생했습니다',
    };
  }
  const available = slotTexts.filter((_, i) => !slotDisabled[i]);
  if (available.length === 0) {
    return { status: 'unavailable', message: '해당 날짜 예약이 마감되었습니다' };
  }
  return { status: 'available', slots: available };
}

// 메인 프레임 → 없으면 booking iframe 폴백
async function findSlotHandles(page: Page): Promise<SlotHandle[]> {
  let handles: SlotHandle[] = await page.$$(SLOT_SELECTOR);
  if (handles.length === 0) {
    for (const f of page.frames()) {
      const fh = await f.$$(SLOT_SELECTOR).catch(() => [] as SlotHandle[]);
      if (fh.length > 0) {
        handles = fh;
        break;
      }
    }
  } else {
    await page
      .waitForSelector(SLOT_SELECTOR, { timeout: SELECTOR_TIMEOUT })
      .catch(() => undefined);
  }
  return handles;
}

async function extractSlots(page: Page): Promise<SlotParseResult> {
  const handles = await findSlotHandles(page);
  const slotTexts: string[] = [];
  const slotDisabled: boolean[] = [];
  for (const h of handles) {
    const text = (await h.textContent())?.trim() ?? '';
    const disabled = await h.evaluate(
      (el) =>
        (el as HTMLButtonElement).disabled ||
        el.getAttribute('aria-disabled') === 'true' ||
        el.className.toLowerCase().includes('disabled'),
    );
    const m = text.match(/\d{1,2}:\d{2}/);
    if (m) {
      slotTexts.push(m[0]);
      slotDisabled.push(disabled);
    }
  }
  return parseNaverSlots(slotTexts, slotDisabled);
}

export const naverAdapter: ReservationAdapter = {
  name: 'naver',

  canHandle(url: string): boolean {
    try {
      return new URL(url).hostname.includes('booking.naver.com');
    } catch {
      return false;
    }
  },

  async check({ url, page }: AdapterCheckParams): Promise<AdapterResult> {
    try {
      await page.goto(url, {
        timeout: LOAD_TIMEOUT,
        waitUntil: 'domcontentloaded',
      });
      return await extractSlots(page);
    } catch {
      return {
        status: 'unknown',
        message: '예약 페이지 확인 중 오류가 발생했습니다',
      };
    }
  },

  async navigateToShop({ url, page }: AdapterCheckParams): Promise<void> {
    // TODO(impl-time): 필요 시 홈 경유 + 날짜/인원 선택.
    await page.goto(url, {
      timeout: LOAD_TIMEOUT,
      waitUntil: 'domcontentloaded',
    });
  },

  async parseSlots({ page }): Promise<SlotParseResult> {
    return extractSlots(page);
  },

  async isLoggedIn(page: Page): Promise<boolean> {
    // 디버깅/셀렉터 미확정 동안 우회: RESERVATION_SKIP_LOGIN_CHECK=true
    if (process.env.RESERVATION_SKIP_LOGIN_CHECK === 'true') return true;
    // 휴리스틱: 로그인 유도가 보이면 미로그인으로 판단.
    // TODO(impl-time): 네이버 로그인 상태 요소로 더 정확히 보정.
    const loginTrigger = await page
      .$('a[href*="nidlogin"], a[href*="login"], button:has-text("로그인"), a:has-text("로그인")')
      .catch(() => null);
    return loginTrigger === null;
  },

  async enterBooking({
    page,
    slot,
    screenshotPath,
  }): Promise<EnterBookingResult> {
    try {
      const slotBtn = page.locator(`text=${slot}`).first();
      await slotBtn.click({ timeout: SELECTOR_TIMEOUT });
      await page.waitForLoadState('domcontentloaded');
      // 안전: 결제/확정 버튼을 클릭하지 않는다.
      await page.screenshot({ path: screenshotPath, fullPage: true });
      return {
        ok: true,
        screenshotPath,
        message: '결제가 필요합니다. 스크린샷 확인 후 직접 진행하세요.',
      };
    } catch {
      return { ok: false, message: '예약 폼 진입 실패' };
    }
  },

  // ⚠️ Naver 예약 폼/확정 DOM은 아직 미확인이다. 시간 선택까지만 시도하고,
  // 폼/확정 셀렉터가 확정되지 않았으므로 추측 클릭 없이 'unknown'으로 안전 정지한다.
  async completeBooking(params: BookParams): Promise<BookResult> {
    const { page, slot, shotDir, onStep } = params;
    const steps: BookStepShot[] = [];
    const shot = async (ok: boolean, detail?: string): Promise<void> => {
      const screenshotPath = path.join(shotDir, `time_selected.png`);
      await page
        .screenshot({ path: screenshotPath, fullPage: true })
        .catch(() => undefined);
      const s: BookStepShot = {
        step: 'time_selected',
        ok,
        detail,
        screenshotPath,
        at: new Date().toISOString(),
      };
      steps.push(s);
      onStep?.(s);
    };

    try {
      const slotBtn = page.locator(`text=${slot}`).first();
      if ((await slotBtn.count()) === 0) {
        await shot(false, `시간 버튼 미발견: "${slot}"`);
        return {
          outcome: 'unknown',
          matchedTime: slot,
          steps,
          message: `예상한 시간 버튼("${slot}")을 찾지 못해 정지했습니다.`,
        };
      }
      await slotBtn.click({ timeout: SELECTOR_TIMEOUT });
      await page.waitForLoadState('domcontentloaded').catch(() => undefined);
      await shot(true, slot);
    } catch {
      await shot(false, '시간 선택 실패');
    }

    // 폼/확정 셀렉터 미확정 → 안전 정지.
    return {
      outcome: 'unknown',
      matchedTime: slot,
      steps,
      message:
        'Naver 예약 폼/확정 DOM이 아직 확정되지 않았습니다. ' +
        'reservation-inspect로 실제 셀렉터를 확인하기 전까지 안전 정지합니다.',
    };
  },
};
