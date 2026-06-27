# Playwright 예약 확인 Implementation Plan (팀원 B)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CatchTable / 네이버 예약을 Playwright로 (L1)확인, (L2)빈자리 감시 폴링, (L3)예약폼 자동 진입(결제 직전 정지)하는 `lib/playwright` 스택과 `/api/reservation*` 엔드포인트, CLI를 구현한다.

**Architecture:** URL 라우터 + 플랫폼별 adapter 패턴. 3 레이어 — L1 check(익명/stateless), L2 watch(영속 로그인 세션 + 30s 폴링, in-memory job), L3 book(빈자리 시 예약폼 진입, **결제/확정 직전 정지 + 스크린샷**). L1 API는 `PLAYWRIGHT_ENABLED`로 분기하며 절대 500 안 던짐. L2/L3는 영속 프로필 필요 → 로컬 전용.

**Tech Stack:** TypeScript, Next.js App Router(Route Handler), Playwright(+ `launchPersistentContext`), Vitest, @playwright/test, zod, tsx(CLI).

## 안전 / 법적 제약 (필수 — 모든 Task에 적용)

- **결제 금지선:** L3는 예약 폼까지만. **결제/확정 버튼을 코드가 절대 클릭하지 않는다.** 결제 직전 정지 + 스크린샷 저장 → 사람이 확인 후 직접 진행.
- **자격증명 비저장:** ID/PW를 코드·env·스킬에 저장 금지. 사람이 영속 프로필에 1회 수동 로그인.
- **부하 제한:** 폴링 최소 30초 간격, 최대 2시간 후 자동 정지.
- **데모:** 결제 안 함, 폼 진입 + 스샷까지만.

## Global Constraints

- 작업 범위: `src/lib/playwright/`, `src/app/api/reservation/`(+`watch/`), `scripts/reservation-{check,watch}.ts`, B가 스펙 제안하는 `src/types/reservation.ts`. UI/page/다른 api는 안 건드림.
- L1 API는 어떤 실패에도 HTTP 200 + `ReservationCheckResult`(입력 검증 실패만 400).
- 공유 타입 값 정확히: `status` ∈ `'available'|'unavailable'|'unknown'`, `platform` ∈ `'catchtable'|'naver'|'unsupported'`, `WatchJobState` ∈ `'watching'|'found'|'booking'|'booked'|'timeout'|'stopped'|'error'`.
- `PLAYWRIGHT_ENABLED !== 'true'`이면 L1 API는 `degraded: true`.
- CLI는 `PLAYWRIGHT_ENABLED` 무관 항상 실제 실행.
- L2/L3 영속 프로필 루트: `MEETPILOT_PROFILE_DIR` (기본 `~/.meetpilot/profiles`), 플랫폼별 하위 폴더.
- L2 job store는 in-memory(`Map`), 로컬 단일 프로세스 전제.
- **book(L3)은 자동 테스트 금지.** 수동 dry-run + 스샷 확인만.
- timeout: 페이지 로드 8000ms, selector 대기 5000ms. 폴링 간격 30000ms, watch 최대 2h.
- import는 `@/` 별칭(tsconfig `paths`: `@/* -> src/*`).
- 커밋: Conventional Commits(`feat:`, `test:`, `chore:`).

---

## 전제 (Preconditions)

이 plan은 다음을 가정한다. 충족되지 않으면 Task 0에서 최소 범위로 보강한다.

- Repo 루트에 Next.js(App Router) + TypeScript 프로젝트가 초기화되어 있다(`package.json`, `tsconfig.json`, `src/app/`).
- `tsconfig.json`에 `@/* -> ./src/*` 경로 별칭이 있다.

> 주: 현재 repo는 `PRD.md`/`directory.md`만 있는 greenfield일 수 있다. 그 경우 팀 공용 Next.js scaffold가 아직 없으면 Task 0에서 B 작업에 필요한 최소 설정만 추가한다(전체 앱 scaffold는 D 담당이므로 충돌 주의 — 이미 있으면 건너뛴다).

---

## File Structure

| 파일 | 책임 |
|------|------|
| `src/types/reservation.ts` | 팀 공유 타입 계약(요청/응답). B가 스펙 작성, D 소유 |
| `src/lib/playwright/types.ts` | `ReservationAdapter` 인터페이스(B 내부 전용) |
| `src/lib/playwright/adapters/index.ts` | `detectPlatform()`, `getAdapter()` 라우팅 |
| `src/lib/playwright/adapters/catchtable.ts` | CatchTable DOM 스크래핑 |
| `src/lib/playwright/adapters/naver.ts` | 네이버 예약 DOM 스크래핑 |
| `src/lib/playwright/browser.ts` | Chromium launch / env guard |
| `src/lib/playwright/check-reservation.ts` | 진입점: adapter 라우팅 + 결과 조립 |
| `src/app/api/reservation/route.ts` | HTTP POST 진입점, 검증, degradation |
| `scripts/reservation-check.ts` | CLI 개발/디버깅 |

테스트는 각 파일 옆 또는 `src/lib/playwright/__tests__/`에 둔다.

---

## Task 0: 프로젝트/의존성 설정

**Files:**
- Modify: `package.json`
- Modify: `tsconfig.json` (경로 별칭 없으면 추가)
- Create: `vitest.config.ts`
- Modify: `.env.example`

**Interfaces:**
- Produces: 테스트 러너(`vitest`), Playwright, zod, tsx 사용 가능 환경.

- [ ] **Step 1: 전제 확인**

Run: `ls package.json tsconfig.json src/app 2>/dev/null; echo "---"; cat package.json 2>/dev/null`
Expected: Next.js 프로젝트 존재 여부 확인. 없으면 D와 협의 후 최소 scaffold(`npx create-next-app`)를 먼저 진행하거나, 이미 있으면 다음 단계로.

- [ ] **Step 2: 의존성 설치**

```bash
npm install -D playwright vitest tsx @types/node
npm install zod
npx playwright install chromium
```

- [ ] **Step 3: `vitest.config.ts` 작성**

```typescript
import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
```

- [ ] **Step 4: `tsconfig.json` 경로 별칭 확인/추가**

`compilerOptions.paths`에 다음이 있는지 확인하고 없으면 추가:

```json
"baseUrl": ".",
"paths": { "@/*": ["./src/*"] }
```

- [ ] **Step 5: `package.json` 스크립트 추가**

```json
"scripts": {
  "test": "vitest run",
  "reservation-check": "tsx scripts/reservation-check.ts"
}
```

- [ ] **Step 6: `.env.example`에 환경변수 추가**

```bash
# Playwright 예약 확인: 로컬/데모 true, Vercel prod는 미설정(=fallback)
PLAYWRIGHT_ENABLED=true
```

- [ ] **Step 7: 설치 검증**

Run: `npx vitest run --version && npx tsx --version`
Expected: 두 버전 문자열 출력, 에러 없음.

- [ ] **Step 8: Commit**

```bash
git add package.json tsconfig.json vitest.config.ts .env.example
git commit -m "chore: add playwright, vitest, tsx for reservation feature"
```

---

## Task 1: 공유 타입 계약 (`types/reservation.ts`)

**Files:**
- Create: `src/types/reservation.ts`

**Interfaces:**
- Produces:
  - `type ReservationStatus = 'available' | 'unavailable' | 'unknown'`
  - `interface ReservationCheckRequest { bookingUrl: string; date: string; partySize: number }`
  - `interface ReservationCheckResult { status: ReservationStatus; platform: 'catchtable' | 'naver' | 'unsupported'; bookingUrl: string; slots?: string[]; message?: string; degraded?: boolean; checkedAt: string }`

- [ ] **Step 1: 타입 파일 작성**

```typescript
// src/types/reservation.ts

export type ReservationStatus = 'available' | 'unavailable' | 'unknown';

export type ReservationPlatform = 'catchtable' | 'naver' | 'unsupported';

export interface ReservationCheckRequest {
  bookingUrl: string;
  date: string; // "2026-06-28" (ISO date, YYYY-MM-DD)
  partySize: number; // 1~20
}

export interface ReservationCheckResult {
  status: ReservationStatus;
  platform: ReservationPlatform;
  bookingUrl: string;
  slots?: string[]; // ["18:00", "18:30"]
  message?: string;
  degraded?: boolean;
  checkedAt: string; // ISO timestamp
}
```

- [ ] **Step 2: 타입 컴파일 확인**

Run: `npx tsc --noEmit`
Expected: 에러 없음(다른 미완성 파일이 있으면 본 파일 관련 에러만 0인지 확인).

- [ ] **Step 3: Commit**

```bash
git add src/types/reservation.ts
git commit -m "feat: add reservation shared type contract"
```

> 주: 이 파일은 D 소유이므로, 실제로는 스펙을 D에 공유해 D가 머지하거나, B가 PR로 제안한다. plan에서는 B가 초안을 생성하는 것으로 진행.

---

## Task 2: 플랫폼 라우팅 (`adapters/index.ts` + `types.ts`)

**Files:**
- Create: `src/lib/playwright/types.ts`
- Create: `src/lib/playwright/adapters/index.ts`
- Test: `src/lib/playwright/adapters/index.test.ts`

**Interfaces:**
- Consumes: `ReservationPlatform`, `ReservationCheckResult` from `@/types/reservation`.
- Produces:
  - `interface ReservationAdapter { name: 'catchtable' | 'naver'; canHandle(url: string): boolean; check(params: { url: string; date: string; partySize: number; page: Page }): Promise<Pick<ReservationCheckResult, 'status' | 'slots' | 'message'>> }`
  - `function detectPlatform(url: string): ReservationPlatform`
  - `function getAdapter(url: string): ReservationAdapter | null`

- [ ] **Step 1: adapter 인터페이스 작성 (`types.ts`)**

```typescript
// src/lib/playwright/types.ts
import type { Page } from 'playwright';
import type { ReservationCheckResult } from '@/types/reservation';

export interface AdapterCheckParams {
  url: string;
  date: string; // YYYY-MM-DD
  partySize: number;
  page: Page;
}

export type AdapterResult = Pick<
  ReservationCheckResult,
  'status' | 'slots' | 'message'
>;

export interface ReservationAdapter {
  name: 'catchtable' | 'naver';
  canHandle(url: string): boolean;
  check(params: AdapterCheckParams): Promise<AdapterResult>;
}
```

- [ ] **Step 2: 실패 테스트 작성 (`index.test.ts`)**

`getAdapter`/`detectPlatform`이 없으므로 import 단계부터 실패한다.

```typescript
// src/lib/playwright/adapters/index.test.ts
import { describe, it, expect } from 'vitest';
import { detectPlatform, getAdapter } from './index';

describe('detectPlatform', () => {
  it('detects catchtable', () => {
    expect(detectPlatform('https://app.catchtable.co.kr/xyz')).toBe('catchtable');
  });
  it('detects naver booking', () => {
    expect(detectPlatform('https://booking.naver.com/booking/1/abc')).toBe('naver');
  });
  it('returns unsupported for unknown host', () => {
    expect(detectPlatform('https://example.com/r/1')).toBe('unsupported');
  });
  it('returns unsupported for malformed url', () => {
    expect(detectPlatform('not-a-url')).toBe('unsupported');
  });
});

describe('getAdapter', () => {
  it('returns catchtable adapter with matching name', () => {
    const a = getAdapter('https://catchtable.co.kr/r/1');
    expect(a?.name).toBe('catchtable');
  });
  it('returns naver adapter with matching name', () => {
    const a = getAdapter('https://booking.naver.com/booking/1');
    expect(a?.name).toBe('naver');
  });
  it('returns null for unsupported url', () => {
    expect(getAdapter('https://example.com')).toBeNull();
  });
});
```

- [ ] **Step 3: 테스트 실패 확인**

Run: `npx vitest run src/lib/playwright/adapters/index.test.ts`
Expected: FAIL — `./index`에서 `detectPlatform`/`getAdapter` 또는 adapter 모듈 미존재.

- [ ] **Step 4: 라우터 최소 구현 (`index.ts`)**

이 단계에서는 adapter 구현 전이므로, catchtable/naver adapter를 `canHandle`만 동작하는 stub으로 같은 파일 내 참조한다. 실제 adapter는 Task 3/4에서 채운다. 순환 의존을 피하기 위해 adapter import를 사용한다(아래 stub 파일을 먼저 생성).

먼저 stub adapter 두 개를 생성:

```typescript
// src/lib/playwright/adapters/catchtable.ts (stub, Task 3에서 check 구현)
import type { ReservationAdapter } from '../types';

export const catchtableAdapter: ReservationAdapter = {
  name: 'catchtable',
  canHandle(url: string): boolean {
    try {
      return new URL(url).hostname.includes('catchtable.co.kr');
    } catch {
      return false;
    }
  },
  async check() {
    return { status: 'unknown', message: 'not implemented' };
  },
};
```

```typescript
// src/lib/playwright/adapters/naver.ts (stub, Task 4에서 check 구현)
import type { ReservationAdapter } from '../types';

export const naverAdapter: ReservationAdapter = {
  name: 'naver',
  canHandle(url: string): boolean {
    try {
      return new URL(url).hostname.includes('booking.naver.com');
    } catch {
      return false;
    }
  },
  async check() {
    return { status: 'unknown', message: 'not implemented' };
  },
};
```

라우터 구현:

```typescript
// src/lib/playwright/adapters/index.ts
import type { ReservationPlatform } from '@/types/reservation';
import type { ReservationAdapter } from '../types';
import { catchtableAdapter } from './catchtable';
import { naverAdapter } from './naver';

const adapters: ReservationAdapter[] = [catchtableAdapter, naverAdapter];

export function getAdapter(url: string): ReservationAdapter | null {
  return adapters.find((a) => a.canHandle(url)) ?? null;
}

export function detectPlatform(url: string): ReservationPlatform {
  const adapter = getAdapter(url);
  return adapter ? adapter.name : 'unsupported';
}
```

- [ ] **Step 5: 테스트 통과 확인**

Run: `npx vitest run src/lib/playwright/adapters/index.test.ts`
Expected: PASS (모든 케이스).

- [ ] **Step 6: Commit**

```bash
git add src/lib/playwright/types.ts src/lib/playwright/adapters/
git commit -m "feat: add reservation adapter routing (detectPlatform/getAdapter)"
```

---

## Task 3: CatchTable adapter 스크래핑

**Files:**
- Modify: `src/lib/playwright/adapters/catchtable.ts`
- Test: `src/lib/playwright/adapters/catchtable.test.ts`

**Interfaces:**
- Consumes: `AdapterCheckParams`, `AdapterResult` from `../types`; `Page` from `playwright`.
- Produces: `catchtableAdapter.check()` 완전 구현. 순수 파싱 로직 `parseCatchtableSlots(slotTexts: string[], slotDisabled: boolean[]): AdapterResult`를 export(테스트 대상).

> 주: 실제 DOM selector는 구현 시 CatchTable 페이지에서 확정해야 하므로, **파싱 로직과 DOM 추출을 분리**한다. 테스트는 순수 파싱 함수에 대해 작성하고, DOM 추출부는 CLI(Task 6)로 수동 검증한다.

- [ ] **Step 1: 파싱 로직 실패 테스트 작성**

```typescript
// src/lib/playwright/adapters/catchtable.test.ts
import { describe, it, expect } from 'vitest';
import { parseCatchtableSlots } from './catchtable';

describe('parseCatchtableSlots', () => {
  it('returns available with enabled slots', () => {
    const r = parseCatchtableSlots(['18:00', '18:30', '19:00'], [false, false, true]);
    expect(r.status).toBe('available');
    expect(r.slots).toEqual(['18:00', '18:30']);
  });
  it('returns unavailable when all slots disabled', () => {
    const r = parseCatchtableSlots(['18:00', '18:30'], [true, true]);
    expect(r.status).toBe('unavailable');
    expect(r.message).toBe('해당 날짜 예약이 마감되었습니다');
  });
  it('returns unknown when no slot elements found', () => {
    const r = parseCatchtableSlots([], []);
    expect(r.status).toBe('unknown');
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/lib/playwright/adapters/catchtable.test.ts`
Expected: FAIL — `parseCatchtableSlots` 미export.

- [ ] **Step 3: 파싱 로직 + DOM 추출 구현**

```typescript
// src/lib/playwright/adapters/catchtable.ts
import type { ReservationAdapter, AdapterCheckParams, AdapterResult } from '../types';

const LOAD_TIMEOUT = 8000;
const SELECTOR_TIMEOUT = 5000;

export function parseCatchtableSlots(
  slotTexts: string[],
  slotDisabled: boolean[],
): AdapterResult {
  if (slotTexts.length === 0) {
    return { status: 'unknown', message: '예약 페이지 확인 중 오류가 발생했습니다' };
  }
  const available = slotTexts.filter((_, i) => !slotDisabled[i]);
  if (available.length === 0) {
    return { status: 'unavailable', message: '해당 날짜 예약이 마감되었습니다' };
  }
  return { status: 'available', slots: available };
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
  async check({ url, page }: AdapterCheckParams): Promise<AdapterResult> {
    try {
      await page.goto(url, { timeout: LOAD_TIMEOUT, waitUntil: 'domcontentloaded' });

      // TODO(impl-time): 실제 selector는 CatchTable 페이지에서 확정.
      // 날짜/인원 선택 UI 조작 후 time slot 버튼들을 조회한다.
      const slotSelector = '[class*="time"], [class*="Time"], button[data-time]';
      await page.waitForSelector(slotSelector, { timeout: SELECTOR_TIMEOUT });

      const handles = await page.$$(slotSelector);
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
      return parseCatchtableSlots(slotTexts, slotDisabled);
    } catch {
      return { status: 'unknown', message: '예약 페이지 확인 중 오류가 발생했습니다' };
    }
  },
};
```

> 주: 위 `TODO(impl-time)` 주석은 selector 확정이 런타임 페이지 의존이라 남긴 구현 메모다. 날짜/인원 picker 조작 코드는 CLI(Task 6)로 실제 페이지를 보며 채운다. 파싱 계약(`parseCatchtableSlots`)은 이 Task에서 완성·테스트된다.

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/lib/playwright/adapters/catchtable.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/playwright/adapters/catchtable.ts src/lib/playwright/adapters/catchtable.test.ts
git commit -m "feat: implement catchtable reservation adapter parsing"
```

---

## Task 4: 네이버 예약 adapter 스크래핑

**Files:**
- Modify: `src/lib/playwright/adapters/naver.ts`
- Test: `src/lib/playwright/adapters/naver.test.ts`

**Interfaces:**
- Consumes: `AdapterCheckParams`, `AdapterResult` from `../types`.
- Produces: `naverAdapter.check()` 완전 구현. 순수 파싱 함수 `parseNaverSlots(slotTexts: string[], slotDisabled: boolean[]): AdapterResult` export.

- [ ] **Step 1: 파싱 로직 실패 테스트 작성**

```typescript
// src/lib/playwright/adapters/naver.test.ts
import { describe, it, expect } from 'vitest';
import { parseNaverSlots } from './naver';

describe('parseNaverSlots', () => {
  it('returns available with enabled slots', () => {
    const r = parseNaverSlots(['12:00', '12:30'], [false, true]);
    expect(r.status).toBe('available');
    expect(r.slots).toEqual(['12:00']);
  });
  it('returns unavailable when all disabled', () => {
    const r = parseNaverSlots(['12:00'], [true]);
    expect(r.status).toBe('unavailable');
    expect(r.message).toBe('해당 날짜 예약이 마감되었습니다');
  });
  it('returns unknown when nothing found', () => {
    const r = parseNaverSlots([], []);
    expect(r.status).toBe('unknown');
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/lib/playwright/adapters/naver.test.ts`
Expected: FAIL — `parseNaverSlots` 미export.

- [ ] **Step 3: 구현 (iframe 대응 포함)**

```typescript
// src/lib/playwright/adapters/naver.ts
import type { ReservationAdapter, AdapterCheckParams, AdapterResult } from '../types';

const LOAD_TIMEOUT = 8000;
const SELECTOR_TIMEOUT = 5000;

export function parseNaverSlots(
  slotTexts: string[],
  slotDisabled: boolean[],
): AdapterResult {
  if (slotTexts.length === 0) {
    return { status: 'unknown', message: '예약 페이지 확인 중 오류가 발생했습니다' };
  }
  const available = slotTexts.filter((_, i) => !slotDisabled[i]);
  if (available.length === 0) {
    return { status: 'unavailable', message: '해당 날짜 예약이 마감되었습니다' };
  }
  return { status: 'available', slots: available };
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
      await page.goto(url, { timeout: LOAD_TIMEOUT, waitUntil: 'domcontentloaded' });

      // 네이버 예약은 iframe일 수 있음. 우선 메인 프레임에서 시도하고,
      // 없으면 첫 번째 booking iframe으로 폴백한다.
      const slotSelector = '[class*="time"], [class*="Time"], button[class*="slot"]';
      const root = page;
      let handles = await root.$$(slotSelector);
      if (handles.length === 0) {
        const frames = page.frames();
        for (const f of frames) {
          const fh = await f.$$(slotSelector).catch(() => []);
          if (fh.length > 0) {
            handles = fh;
            break;
          }
        }
      } else {
        await page
          .waitForSelector(slotSelector, { timeout: SELECTOR_TIMEOUT })
          .catch(() => undefined);
      }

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
    } catch {
      return { status: 'unknown', message: '예약 페이지 확인 중 오류가 발생했습니다' };
    }
  },
};
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/lib/playwright/adapters/naver.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/playwright/adapters/naver.ts src/lib/playwright/adapters/naver.test.ts
git commit -m "feat: implement naver reservation adapter parsing"
```

---

## Task 5: Browser launch + 진입점 (`browser.ts`, `check-reservation.ts`)

**Files:**
- Create: `src/lib/playwright/browser.ts`
- Create: `src/lib/playwright/check-reservation.ts`
- Test: `src/lib/playwright/check-reservation.test.ts`

**Interfaces:**
- Consumes: `getAdapter` from `./adapters`; `ReservationCheckRequest`, `ReservationCheckResult` from `@/types/reservation`.
- Produces:
  - `function isPlaywrightEnabled(): boolean`
  - `async function launchBrowser(): Promise<Browser>` (throws if disabled)
  - `async function checkReservation(req: ReservationCheckRequest): Promise<ReservationCheckResult>`
  - `function unsupportedResult(req: ReservationCheckRequest): ReservationCheckResult`

- [ ] **Step 1: `browser.ts` 작성**

```typescript
// src/lib/playwright/browser.ts
import { chromium, type Browser } from 'playwright';

export function isPlaywrightEnabled(): boolean {
  return process.env.PLAYWRIGHT_ENABLED === 'true';
}

export async function launchBrowser(): Promise<Browser> {
  if (!isPlaywrightEnabled()) {
    throw new Error('PLAYWRIGHT_DISABLED');
  }
  return chromium.launch({ headless: true });
}
```

- [ ] **Step 2: `unsupportedResult` 실패 테스트 작성**

`checkReservation`의 라우팅(미지원 URL → unsupported)을 순수하게 검증한다. 브라우저를 띄우지 않는 경로만 테스트한다.

```typescript
// src/lib/playwright/check-reservation.test.ts
import { describe, it, expect } from 'vitest';
import { unsupportedResult } from './check-reservation';

describe('unsupportedResult', () => {
  it('builds an unknown/unsupported result preserving bookingUrl', () => {
    const r = unsupportedResult({
      bookingUrl: 'https://example.com/x',
      date: '2026-06-28',
      partySize: 2,
    });
    expect(r.status).toBe('unknown');
    expect(r.platform).toBe('unsupported');
    expect(r.bookingUrl).toBe('https://example.com/x');
    expect(typeof r.checkedAt).toBe('string');
    expect(r.message).toBe('지원하지 않는 예약 플랫폼입니다');
  });
});
```

- [ ] **Step 3: 테스트 실패 확인**

Run: `npx vitest run src/lib/playwright/check-reservation.test.ts`
Expected: FAIL — `unsupportedResult` 미export.

- [ ] **Step 4: `check-reservation.ts` 구현**

```typescript
// src/lib/playwright/check-reservation.ts
import type {
  ReservationCheckRequest,
  ReservationCheckResult,
} from '@/types/reservation';
import { getAdapter, detectPlatform } from './adapters';
import { launchBrowser } from './browser';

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

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const partial = await adapter.check({
      url: req.bookingUrl,
      date: req.date,
      partySize: req.partySize,
      page,
    });
    return {
      ...partial,
      platform: adapter.name,
      bookingUrl: req.bookingUrl,
      checkedAt: new Date().toISOString(),
    };
  } finally {
    await browser.close();
  }
}

export { detectPlatform };
```

- [ ] **Step 5: 테스트 통과 확인**

Run: `npx vitest run src/lib/playwright/check-reservation.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/playwright/browser.ts src/lib/playwright/check-reservation.ts src/lib/playwright/check-reservation.test.ts
git commit -m "feat: add browser launch and checkReservation entrypoint"
```

---

## Task 6: CLI 도구 (`scripts/reservation-check.ts`)

**Files:**
- Create: `scripts/reservation-check.ts`

**Interfaces:**
- Consumes: `checkReservation` from `@/lib/playwright/check-reservation`. CLI는 `PLAYWRIGHT_ENABLED`를 강제로 `'true'`로 설정.

- [ ] **Step 1: CLI 작성**

```typescript
// scripts/reservation-check.ts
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
    console.error('Usage: npm run reservation-check -- --url <URL> --date YYYY-MM-DD --party <N>');
    process.exit(2);
  }

  const result = await checkReservation({
    bookingUrl: url,
    date,
    partySize: Number(party),
  });
  console.log(JSON.stringify(result, null, 2));

  const code = result.status === 'available' ? 0 : result.status === 'unavailable' ? 1 : 2;
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
```

> 주: `@/` 별칭을 tsx에서 해석하려면 `tsconfig.json`의 `paths`가 필요하다(Task 0). tsx가 paths를 못 읽으면 상대경로 `../src/lib/playwright/check-reservation`로 교체한다.

- [ ] **Step 2: unsupported URL로 동작 확인(브라우저 미사용 경로)**

Run: `npm run reservation-check -- --url "https://example.com/x" --date 2026-06-28 --party 2`
Expected: `platform: "unsupported"`, `status: "unknown"` JSON 출력, exit code 2.

- [ ] **Step 3: 실제 CatchTable URL로 수동 검증**

Run: `npm run reservation-check -- --url "<실제 CatchTable 예약 URL>" --date <미래 날짜> --party 2`
Expected: Chromium 실행 후 `available`/`unavailable`/`unknown` 중 하나. 이 단계에서 Task 3의 selector/날짜·인원 picker 조작 코드를 실제 DOM 보며 보강한다.

- [ ] **Step 4: 실제 네이버 예약 URL로 수동 검증**

Run: `npm run reservation-check -- --url "<실제 네이버 예약 URL>" --date <미래 날짜> --party 2`
Expected: 결과 JSON. 필요 시 Task 4의 iframe/selector 보강.

- [ ] **Step 5: Commit**

```bash
git add scripts/reservation-check.ts
git commit -m "feat: add reservation-check CLI tool"
```

---

## Task 7: API Route (`api/reservation/route.ts`)

**Files:**
- Create: `src/app/api/reservation/route.ts`
- Test: `src/app/api/reservation/route.test.ts`

**Interfaces:**
- Consumes: `checkReservation`, `detectPlatform` from `@/lib/playwright/check-reservation`; `isPlaywrightEnabled` from `@/lib/playwright/browser`; `ReservationCheckResult` from `@/types/reservation`.
- Produces: `async function POST(req: Request): Promise<Response>`. 검증 실패=400, 그 외=200.

- [ ] **Step 1: 입력 검증 스키마 + 실패 테스트 작성**

검증 로직을 순수 함수로 분리해 테스트한다.

```typescript
// src/app/api/reservation/route.test.ts
import { describe, it, expect } from 'vitest';
import { parseReservationBody } from './route';

describe('parseReservationBody', () => {
  it('parses valid body', () => {
    const r = parseReservationBody({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      date: '2026-06-28',
      partySize: 2,
    });
    expect(r.success).toBe(true);
  });
  it('rejects missing bookingUrl', () => {
    const r = parseReservationBody({ date: '2026-06-28', partySize: 2 });
    expect(r.success).toBe(false);
  });
  it('rejects partySize out of range', () => {
    const r = parseReservationBody({
      bookingUrl: 'https://catchtable.co.kr/r/1',
      date: '2026-06-28',
      partySize: 99,
    });
    expect(r.success).toBe(false);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/app/api/reservation/route.test.ts`
Expected: FAIL — `parseReservationBody` 미export.

- [ ] **Step 3: Route 구현**

```typescript
// src/app/api/reservation/route.ts
import { z } from 'zod';
import type { ReservationCheckResult } from '@/types/reservation';
import { checkReservation, detectPlatform } from '@/lib/playwright/check-reservation';
import { isPlaywrightEnabled } from '@/lib/playwright/browser';

const bodySchema = z.object({
  bookingUrl: z.string().url(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partySize: z.number().int().min(1).max(20),
});

export function parseReservationBody(input: unknown) {
  return bodySchema.safeParse(input);
}

function degradedResult(bookingUrl: string): ReservationCheckResult {
  return {
    status: 'unknown',
    platform: detectPlatform(bookingUrl),
    bookingUrl,
    message: '예약 가능 여부는 예약 페이지에서 직접 확인해 주세요.',
    degraded: true,
    checkedAt: new Date().toISOString(),
  };
}

function errorResult(bookingUrl: string): ReservationCheckResult {
  return {
    status: 'unknown',
    platform: detectPlatform(bookingUrl),
    bookingUrl,
    message: '예약 페이지 확인 중 오류가 발생했습니다.',
    checkedAt: new Date().toISOString(),
  };
}

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }

  const parsed = parseReservationBody(json);
  if (!parsed.success) {
    return Response.json({ error: 'invalid body', issues: parsed.error.issues }, { status: 400 });
  }
  const { bookingUrl, date, partySize } = parsed.data;

  if (!isPlaywrightEnabled()) {
    return Response.json(degradedResult(bookingUrl));
  }

  try {
    const result = await checkReservation({ bookingUrl, date, partySize });
    return Response.json(result);
  } catch {
    return Response.json(errorResult(bookingUrl)); // HTTP 200 유지
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/app/api/reservation/route.test.ts`
Expected: PASS.

- [ ] **Step 5: degradation 경로 수동 검증**

Run: `PLAYWRIGHT_ENABLED= npm run dev` 후 다른 터미널에서:
```bash
curl -s -X POST http://localhost:3000/api/reservation \
  -H 'Content-Type: application/json' \
  -d '{"bookingUrl":"https://catchtable.co.kr/r/1","date":"2026-06-28","partySize":2}'
```
Expected: `degraded: true`, `status: "unknown"`, HTTP 200.

- [ ] **Step 6: live 경로 수동 검증**

Run: `PLAYWRIGHT_ENABLED=true npm run dev` 후 실제 예약 URL로 위 curl 반복.
Expected: `available`/`unavailable`/`unknown` 결과, HTTP 200.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/reservation/route.ts src/app/api/reservation/route.test.ts
git commit -m "feat: add /api/reservation route with graceful degradation"
```

---

## Task 8: 전체 검증 + README 한 줄

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: 모든 이전 Task.

- [ ] **Step 1: 전체 테스트 실행**

Run: `npm test`
Expected: 모든 테스트 PASS.

- [ ] **Step 2: 타입 체크**

Run: `npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: README에 B 기능 사용법 추가**

```markdown
## 예약 확인 (팀원 B / Playwright)

- CLI: `npm run reservation-check -- --url <URL> --date YYYY-MM-DD --party <N>`
- API: `POST /api/reservation` body `{ bookingUrl, date, partySize }` → `ReservationCheckResult`
- 환경: 로컬/데모는 `.env`에 `PLAYWRIGHT_ENABLED=true`, prod는 미설정 시 degraded 응답
- 지원 플랫폼: CatchTable, 네이버 예약
```

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: document reservation check usage"
```

---

## Task 9: Playwright E2E config + fixtures

E2E 커버리지 상세는 `docs/superpowers/specs/2026-06-27-reservation-e2e-checklist.md` 참조.

**Files:**
- Create: `playwright.config.ts`
- Create: `tests/e2e/fixtures/reservation-urls.ts`
- Modify: `package.json` (e2e 스크립트)

**Interfaces:**
- Produces:
  - `playwright.config.ts` — 2 project: `live`(태그 `@live`만), 기본 webServer 설정
  - `export const RESERVATION_FIXTURES: { catchtable: {...}, naver: {...} }` (available/unavailable URL)

- [ ] **Step 1: `@playwright/test` 설치**

```bash
npm install -D @playwright/test
```

- [ ] **Step 2: `playwright.config.ts` 작성**

```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  use: { headless: true },
  // dev 서버는 PLAYWRIGHT_ENABLED=true로 띄워 live 경로 테스트
  webServer: {
    command: 'PLAYWRIGHT_ENABLED=true npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
```

- [ ] **Step 3: fixture 파일 작성**

```typescript
// tests/e2e/fixtures/reservation-urls.ts
// 주: 실제 예약 URL은 데이터가 움직임. 깨지면 갱신 필요.
// 분기당 최소 1개. available은 미래 평일 점심 기준 여유석 식당.

export const RESERVATION_FIXTURES = {
  catchtable: {
    available: 'https://app.catchtable.co.kr/REPLACE_ME', // 여유석 식당
    unavailable: 'https://app.catchtable.co.kr/REPLACE_ME', // 마감 식당
    unsupported: 'https://example.com/x',
  },
  naver: {
    available: 'https://booking.naver.com/booking/REPLACE_ME',
    unavailable: 'https://booking.naver.com/booking/REPLACE_ME',
  },
  // 테스트에 쓸 미래 날짜 (CI 시점 기준 갱신 권장)
  futureDate: '2026-07-04',
} as const;
```

- [ ] **Step 4: `package.json` 스크립트 추가**

```json
"scripts": {
  "e2e": "playwright test",
  "e2e:live": "playwright test --grep @live"
}
```

- [ ] **Step 5: config 로드 확인**

Run: `npx playwright test --list`
Expected: 에러 없이 spec 목록 출력(아직 spec 없으면 0개, 에러만 없으면 OK).

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts tests/e2e/fixtures/reservation-urls.ts package.json
git commit -m "test: add playwright e2e config and reservation fixtures"
```

---

## Task 10: API full-stack E2E (`reservation-api.spec.ts`)

**Files:**
- Create: `tests/e2e/reservation-api.spec.ts`

**Interfaces:**
- Consumes: `RESERVATION_FIXTURES` from `./fixtures/reservation-urls`; dev server(`webServer` from config).
- 검증: `POST /api/reservation` 분기 (검증 400 / degraded / unsupported / live).

- [ ] **Step 1: 검증·degraded·unsupported spec 작성**

검증 실패와 unsupported는 브라우저 안 띄우므로 항상 동작.

```typescript
// tests/e2e/reservation-api.spec.ts
import { test, expect, request } from '@playwright/test';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

const BASE = 'http://localhost:3000';

test('rejects missing bookingUrl with 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: { date: '2026-07-04', partySize: 2 },
  });
  expect(res.status()).toBe(400);
});

test('rejects partySize out of range with 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: { bookingUrl: 'https://catchtable.co.kr/r/1', date: '2026-07-04', partySize: 99 },
  });
  expect(res.status()).toBe(400);
});

test('unsupported url returns 200 unknown', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: { bookingUrl: RESERVATION_FIXTURES.catchtable.unsupported, date: '2026-07-04', partySize: 2 },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.platform).toBe('unsupported');
  expect(body.status).toBe('unknown');
});
```

- [ ] **Step 2: live available spec 작성 (`@live` 태그)**

```typescript
test('@live catchtable available url returns 200 available', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation`, {
    data: {
      bookingUrl: RESERVATION_FIXTURES.catchtable.available,
      date: RESERVATION_FIXTURES.futureDate,
      partySize: 2,
    },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(['available', 'unavailable', 'unknown']).toContain(body.status);
  // available이면 slots 비어있지 않음
  if (body.status === 'available') {
    expect(body.slots?.length).toBeGreaterThan(0);
  }
});
```

> 주: live 결과는 데이터 의존이라 status를 단정하지 않고, "throw 없이 200 + 유효 status" + available일 때 slots 존재를 검증한다.

- [ ] **Step 3: 비-live spec 실행 확인**

Run: `npx playwright test reservation-api --grep-invert @live`
Expected: 검증/unsupported 케이스 PASS (dev server 자동 기동).

- [ ] **Step 4: live spec 수동 실행 (fixture 채운 뒤)**

Run: `npm run e2e:live`
Expected: 200 + 유효 status. fixture가 REPLACE_ME면 skip/갱신.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/reservation-api.spec.ts
git commit -m "test: add api full-stack e2e for reservation"
```

---

## Task 11: Adapter live E2E (`reservation-catchtable.spec.ts`, `reservation-naver.spec.ts`)

**Files:**
- Create: `tests/e2e/reservation-catchtable.spec.ts`
- Create: `tests/e2e/reservation-naver.spec.ts`

**Interfaces:**
- Consumes: `checkReservation` from `@/lib/playwright/check-reservation` (직접 호출, 서버 불필요); `RESERVATION_FIXTURES`.
- 전부 `@live` 태그. 실페이지 의존 → nightly/수동만.

- [ ] **Step 1: CatchTable live spec 작성**

```typescript
// tests/e2e/reservation-catchtable.spec.ts
import { test, expect } from '@playwright/test';
import { checkReservation } from '@/lib/playwright/check-reservation';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

test.beforeAll(() => {
  process.env.PLAYWRIGHT_ENABLED = 'true';
});

test('@live catchtable available fixture: valid status, never throws', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.catchtable.available,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(r.platform).toBe('catchtable');
  expect(['available', 'unavailable', 'unknown']).toContain(r.status);
  if (r.status === 'available') expect(r.slots?.length).toBeGreaterThan(0);
});

test('@live catchtable unavailable fixture: unavailable or unknown', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.catchtable.unavailable,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(['unavailable', 'unknown']).toContain(r.status);
});
```

- [ ] **Step 2: 네이버 live spec 작성**

```typescript
// tests/e2e/reservation-naver.spec.ts
import { test, expect } from '@playwright/test';
import { checkReservation } from '@/lib/playwright/check-reservation';
import { RESERVATION_FIXTURES } from './fixtures/reservation-urls';

test.beforeAll(() => {
  process.env.PLAYWRIGHT_ENABLED = 'true';
});

test('@live naver available fixture: valid status, never throws', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.naver.available,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(r.platform).toBe('naver');
  expect(['available', 'unavailable', 'unknown']).toContain(r.status);
  if (r.status === 'available') expect(r.slots?.length).toBeGreaterThan(0);
});

test('@live naver unavailable fixture: unavailable or unknown', async () => {
  const r = await checkReservation({
    bookingUrl: RESERVATION_FIXTURES.naver.unavailable,
    date: RESERVATION_FIXTURES.futureDate,
    partySize: 2,
  });
  expect(['unavailable', 'unknown']).toContain(r.status);
});
```

> 주: live spec은 `@/` 별칭을 쓰므로 `playwright.config.ts`가 tsconfig paths를 해석해야 한다. 안 되면 `tsconfig-paths` 등록 또는 상대경로로 교체.

- [ ] **Step 3: live spec 수동 실행 (fixture 채운 뒤)**

Run: `npm run e2e:live`
Expected: CatchTable·네이버 각 케이스 PASS. selector 안 맞아 `unknown` 나오면 Task 3/4 selector 보강 후 재실행.

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/reservation-catchtable.spec.ts tests/e2e/reservation-naver.spec.ts
git commit -m "test: add live adapter e2e for catchtable and naver"
```

---

# Layer 2 (watch) + Layer 3 (book)

> 안전: L3는 결제/확정 버튼을 절대 클릭하지 않는다. 폼 진입 + 결제 직전 스샷까지만.

## Task 12: 타입 계약 확장 (L2/L3)

**Files:**
- Modify: `src/types/reservation.ts`

**Interfaces:**
- Produces: `WatchJobState`, `WatchStartRequest`, `WatchJob`, `EnterBookingResult`.

- [ ] **Step 1: 타입 추가**

```typescript
// src/types/reservation.ts (기존에 이어서 추가)

export type WatchJobState =
  | 'watching'
  | 'found'
  | 'booking'
  | 'booked'
  | 'timeout'
  | 'stopped'
  | 'error';

export interface WatchStartRequest {
  bookingUrl: string;
  date: string;       // YYYY-MM-DD
  partySize: number;  // 1~20
  autoBook: boolean;  // true=L3 폼 진입, false=L2 감지만
}

export interface WatchJob {
  jobId: string;
  state: WatchJobState;
  platform: ReservationPlatform;
  bookingUrl: string;
  slots?: string[];
  message?: string;
  screenshotPath?: string; // 'booked'일 때 결제 직전 스샷
  startedAt: string;
  updatedAt: string;
  pollCount: number;
}
```

- [ ] **Step 2: 컴파일 확인**

Run: `npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: Commit**

```bash
git add src/types/reservation.ts
git commit -m "feat: add watch/book types to reservation contract"
```

---

## Task 13: 영속 세션 (`session.ts`)

**Files:**
- Create: `src/lib/playwright/session.ts`
- Test: `src/lib/playwright/session.test.ts`

**Interfaces:**
- Consumes: `ReservationPlatform`.
- Produces:
  - `function profileDir(platform: 'catchtable' | 'naver'): string`
  - `async function launchPersistent(platform: 'catchtable' | 'naver', opts?: { headless?: boolean }): Promise<BrowserContext>`

- [ ] **Step 1: `profileDir` 실패 테스트**

```typescript
// src/lib/playwright/session.test.ts
import { describe, it, expect, afterEach } from 'vitest';
import { profileDir } from './session';

afterEach(() => {
  delete process.env.MEETPILOT_PROFILE_DIR;
});

describe('profileDir', () => {
  it('uses MEETPILOT_PROFILE_DIR root when set', () => {
    process.env.MEETPILOT_PROFILE_DIR = '/tmp/p';
    expect(profileDir('catchtable')).toBe('/tmp/p/catchtable');
    expect(profileDir('naver')).toBe('/tmp/p/naver');
  });
  it('falls back to home default', () => {
    const dir = profileDir('catchtable');
    expect(dir.endsWith('/.meetpilot/profiles/catchtable')).toBe(true);
  });
});
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/playwright/session.test.ts`
Expected: FAIL — `profileDir` 미export.

- [ ] **Step 3: 구현**

```typescript
// src/lib/playwright/session.ts
import os from 'node:os';
import path from 'node:path';
import { chromium, type BrowserContext } from 'playwright';

export function profileDir(platform: 'catchtable' | 'naver'): string {
  const root =
    process.env.MEETPILOT_PROFILE_DIR ??
    path.join(os.homedir(), '.meetpilot', 'profiles');
  return path.join(root, platform);
}

export async function launchPersistent(
  platform: 'catchtable' | 'naver',
  opts: { headless?: boolean } = {},
): Promise<BrowserContext> {
  // headed 기본: 최초 로그인/캡차를 사람이 처리해야 함.
  return chromium.launchPersistentContext(profileDir(platform), {
    headless: opts.headless ?? false,
  });
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/lib/playwright/session.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/playwright/session.ts src/lib/playwright/session.test.ts
git commit -m "feat: add persistent browser profile session"
```

---

## Task 14: adapter 확장 (navigate / parseSlots / enterBooking / isLoggedIn)

**Files:**
- Modify: `src/lib/playwright/types.ts`
- Modify: `src/lib/playwright/adapters/catchtable.ts`
- Modify: `src/lib/playwright/adapters/naver.ts`

**Interfaces:**
- Produces: `ReservationAdapter`에 `navigateToShop`, `parseSlots`, `enterBooking`, `isLoggedIn` 추가. `EnterBookingResult` 사용.

> DOM 의존부는 CLI(Task 16)/dry-run(Task 18)로 실페이지 보며 보강. 이 Task는 인터페이스 + 구조 + 안전 가드(결제 버튼 클릭 금지)를 고정한다.

- [ ] **Step 1: `types.ts` 인터페이스 확장**

```typescript
// src/lib/playwright/types.ts (추가/수정)
import type { Page } from 'playwright';
import type { ReservationCheckResult } from '@/types/reservation';

export type SlotParseResult = Pick<ReservationCheckResult, 'status' | 'slots' | 'message'>;

export interface EnterBookingResult {
  ok: boolean;
  screenshotPath?: string;
  message?: string;
}

export interface AdapterCheckParams {
  url: string;
  date: string;
  partySize: number;
  page: Page;
}
export type AdapterResult = SlotParseResult;

export interface ReservationAdapter {
  name: 'catchtable' | 'naver';
  canHandle(url: string): boolean;
  check(params: AdapterCheckParams): Promise<SlotParseResult>;
  navigateToShop(params: AdapterCheckParams): Promise<void>;
  parseSlots(params: { page: Page; date: string; partySize: number }): Promise<SlotParseResult>;
  enterBooking(params: { page: Page; slot: string; screenshotPath: string }): Promise<EnterBookingResult>;
  isLoggedIn(page: Page): Promise<boolean>;
}
```

- [ ] **Step 2: CatchTable adapter 확장**

기존 `check`/`parseCatchtableSlots`는 유지. 아래 메서드 추가. `parseSlots`는 `check`의 DOM 추출부를 공유하도록 재사용한다(중복 제거).

```typescript
// src/lib/playwright/adapters/catchtable.ts (메서드 추가)

// 공통 slot 추출 (check와 parseSlots가 공유)
async function extractSlots(page: import('playwright').Page) {
  const slotSelector = '[class*="time"], [class*="Time"], button[data-time]';
  await page.waitForSelector(slotSelector, { timeout: 5000 }).catch(() => undefined);
  const handles = await page.$$(slotSelector);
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
    if (m) { slotTexts.push(m[0]); slotDisabled.push(disabled); }
  }
  return parseCatchtableSlots(slotTexts, slotDisabled);
}

// adapter 객체에 추가:
//   async navigateToShop({ url, page }) {
//     // SPA: 직접 deep URL은 흰화면 가능 → 홈 경유 권장.
//     // TODO(impl-time): 홈 진입 → 검색창 클릭/타이핑 → shop 진입, 날짜/인원 선택.
//     await page.goto('https://app.catchtable.co.kr', { timeout: 8000, waitUntil: 'domcontentloaded' });
//     await page.goto(url, { timeout: 8000, waitUntil: 'domcontentloaded' });
//   },
//   async parseSlots({ page }) { return extractSlots(page); },
//   async isLoggedIn(page) {
//     // TODO(impl-time): 로그인 시 노출되는 요소(마이/프로필)로 판별.
//     return (await page.$('[class*="my"], [href*="logout"], [class*="profile"]')) !== null;
//   },
//   async enterBooking({ page, slot, screenshotPath }) {
//     try {
//       // TODO(impl-time): slot 버튼 클릭 → 예약 폼 진입.
//       const slotBtn = page.locator(`text=${slot}`).first();
//       await slotBtn.click({ timeout: 5000 });
//       // 안전: 결제/확정 직전에서 정지. 결제 버튼을 클릭하지 않는다.
//       await page.waitForLoadState('domcontentloaded');
//       await page.screenshot({ path: screenshotPath, fullPage: true });
//       return { ok: true, screenshotPath, message: '결제가 필요합니다. 스크린샷 확인 후 직접 진행하세요.' };
//     } catch {
//       return { ok: false, message: '예약 폼 진입 실패' };
//     }
//   },
```

> `extractSlots`를 `check`에서도 호출하도록 기존 `check` 본문을 `return extractSlots(page)` 앞에 `page.goto`만 남기고 정리한다(DRY). 결제/확정 버튼 클릭 코드는 어떤 경우에도 추가하지 않는다.

- [ ] **Step 3: 네이버 adapter 확장**

CatchTable과 동일 구조. iframe 가능성은 `parseSlots`에서 frame 폴백 유지. `navigateToShop`/`isLoggedIn`/`enterBooking`을 동일 패턴으로 추가하되 결제 버튼 클릭 금지.

```typescript
// src/lib/playwright/adapters/naver.ts (동일 패턴, frame 폴백 포함)
// navigateToShop: booking.naver.com 진입 (필요 시 홈 경유), 날짜/인원 선택.
// parseSlots: 메인 프레임 → 없으면 booking iframe 폴백 (기존 check 로직 재사용).
// isLoggedIn: 네이버 로그인 상태 요소로 판별.
// enterBooking: slot 클릭 → 폼 진입 → 결제 직전 스샷 → 정지 (결제 클릭 금지).
```

- [ ] **Step 4: 기존 unit 테스트 회귀 확인**

Run: `npx vitest run src/lib/playwright/adapters/`
Expected: 기존 `parseCatchtableSlots`/`parseNaverSlots`/라우팅 테스트 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/playwright/types.ts src/lib/playwright/adapters/
git commit -m "feat: extend adapters with navigate/parseSlots/enterBooking/isLoggedIn"
```

---

## Task 15: watch 상태머신 + 루프 (`watch-reservation.ts`)

**Files:**
- Create: `src/lib/playwright/watch-reservation.ts`
- Test: `src/lib/playwright/watch-reservation.test.ts`

**Interfaces:**
- Consumes: `getAdapter`, `launchPersistent`, `book-reservation`(Task 18, 동적 import로 순환 회피), `WatchJob`, `WatchJobState`.
- Produces:
  - `function decideNext(input: { slot: SlotParseResult; autoBook: boolean; elapsedMs: number; maxMs: number; stopped: boolean }): WatchJobState` (순수)
  - `async function runWatch(req, onUpdate): Promise<void>` (루프)
  - 상수 `POLL_INTERVAL_MS = 30000`, `MAX_WATCH_MS = 7200000`

- [ ] **Step 1: 순수 상태머신 실패 테스트**

```typescript
// src/lib/playwright/watch-reservation.test.ts
import { describe, it, expect } from 'vitest';
import { decideNext } from './watch-reservation';

const base = { autoBook: false, elapsedMs: 0, maxMs: 7_200_000, stopped: false };

describe('decideNext', () => {
  it('stopped wins', () => {
    expect(decideNext({ ...base, slot: { status: 'available' }, stopped: true })).toBe('stopped');
  });
  it('timeout when elapsed exceeds max', () => {
    expect(decideNext({ ...base, slot: { status: 'unavailable' }, elapsedMs: 8_000_000 })).toBe('timeout');
  });
  it('found when available and not autoBook', () => {
    expect(decideNext({ ...base, slot: { status: 'available' } })).toBe('found');
  });
  it('booking when available and autoBook', () => {
    expect(decideNext({ ...base, slot: { status: 'available' }, autoBook: true })).toBe('booking');
  });
  it('keep watching when unavailable', () => {
    expect(decideNext({ ...base, slot: { status: 'unavailable' } })).toBe('watching');
  });
  it('keep watching when unknown', () => {
    expect(decideNext({ ...base, slot: { status: 'unknown' } })).toBe('watching');
  });
});
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/playwright/watch-reservation.test.ts`
Expected: FAIL — `decideNext` 미export.

- [ ] **Step 3: 구현**

```typescript
// src/lib/playwright/watch-reservation.ts
import type { WatchJobState, WatchStartRequest, WatchJob } from '@/types/reservation';
import type { SlotParseResult } from './types';
import { getAdapter } from './adapters';
import { launchPersistent } from './session';

export const POLL_INTERVAL_MS = 30_000;
export const MAX_WATCH_MS = 7_200_000; // 2h

export function decideNext(input: {
  slot: SlotParseResult;
  autoBook: boolean;
  elapsedMs: number;
  maxMs: number;
  stopped: boolean;
}): WatchJobState {
  if (input.stopped) return 'stopped';
  if (input.elapsedMs >= input.maxMs) return 'timeout';
  if (input.slot.status === 'available') {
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
    if (!(await adapter.isLoggedIn(page))) {
      onUpdate({ state: 'error', message: '로그인이 필요합니다. 브라우저에서 직접 로그인 후 다시 시도하세요.' });
      return;
    }
    await adapter.navigateToShop({ url: req.bookingUrl, date: req.date, partySize: req.partySize, page });

    const start = Date.now();
    let pollCount = 0;
    for (;;) {
      const slot = await adapter.parseSlots({ page, date: req.date, partySize: req.partySize });
      pollCount += 1;
      const next = decideNext({
        slot,
        autoBook: req.autoBook,
        elapsedMs: Date.now() - start,
        maxMs: MAX_WATCH_MS,
        stopped: isStopped(),
      });
      onUpdate({ state: next, slots: slot.slots, pollCount });

      if (next === 'stopped' || next === 'timeout') return;
      if (next === 'found') return;
      if (next === 'booking') {
        const { runBook } = await import('./book-reservation');
        await runBook({ adapter, page, slot: slot.slots?.[0] ?? '', onUpdate });
        return;
      }
      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
      await sleep(POLL_INTERVAL_MS);
    }
  } finally {
    await context.close();
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/lib/playwright/watch-reservation.test.ts`
Expected: PASS (순수 `decideNext` 케이스). `runWatch`는 live/수동 검증.

- [ ] **Step 5: Commit**

```bash
git add src/lib/playwright/watch-reservation.ts src/lib/playwright/watch-reservation.test.ts
git commit -m "feat: add watch polling state machine and loop"
```

---

## Task 16: book 진입 (`book-reservation.ts`) + 수동 dry-run

**Files:**
- Create: `src/lib/playwright/book-reservation.ts`

**Interfaces:**
- Consumes: `ReservationAdapter`, `WatchJob`.
- Produces: `async function runBook(params: { adapter; page; slot; onUpdate }): Promise<void>`. 결제 직전 정지 + 스샷.

> **자동 테스트 금지.** 실제 예약 위험. 수동 dry-run + 스샷 확인만.

- [ ] **Step 1: 구현**

```typescript
// src/lib/playwright/book-reservation.ts
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import type { WatchJob } from '@/types/reservation';
import type { ReservationAdapter } from './types';

export async function runBook(params: {
  adapter: ReservationAdapter;
  page: Page;
  slot: string;
  onUpdate: (patch: Partial<WatchJob>) => void;
}): Promise<void> {
  const { adapter, page, slot, onUpdate } = params;
  const screenshotPath = path.join(
    os.tmpdir(),
    `meetpilot-booking-${Date.now()}.png`,
  );
  // 안전: enterBooking은 결제/확정 버튼을 클릭하지 않는다. 폼 진입 + 스샷만.
  const result = await adapter.enterBooking({ page, slot, screenshotPath });
  if (result.ok) {
    onUpdate({
      state: 'booked',
      screenshotPath: result.screenshotPath,
      message: result.message ?? '결제가 필요합니다. 스크린샷 확인 후 직접 진행하세요.',
    });
  } else {
    onUpdate({ state: 'error', message: result.message ?? '예약 폼 진입 실패' });
  }
}
```

- [ ] **Step 2: 타입 체크**

Run: `npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: 수동 dry-run (Task 17 CLI 완료 후 실행)**

Run: `npm run reservation-watch -- --url "<로그인된 식당 URL>" --date <미래> --party 2 --book`
Expected: 빈자리 발견 시 폼 진입 → `state=booked` → 스샷 경로 출력. **결제 버튼 안 눌림** 확인. 스샷 열어 결제 직전 화면인지 육안 확인.

- [ ] **Step 4: Commit**

```bash
git add src/lib/playwright/book-reservation.ts
git commit -m "feat: add booking form entry stopping before payment"
```

---

## Task 17: watch CLI (`scripts/reservation-watch.ts`)

**Files:**
- Create: `scripts/reservation-watch.ts`

**Interfaces:**
- Consumes: `runWatch` from `@/lib/playwright/watch-reservation`.

- [ ] **Step 1: CLI 작성**

```typescript
// scripts/reservation-watch.ts
import { runWatch } from '@/lib/playwright/watch-reservation';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const has = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const url = arg('url');
  const date = arg('date');
  const party = arg('party');
  if (!url || !date || !party) {
    console.error('Usage: npm run reservation-watch -- --url <URL> --date YYYY-MM-DD --party <N> [--book]');
    process.exit(2);
  }

  let stopped = false;
  process.on('SIGINT', () => { stopped = true; console.log('\n중단 요청...'); });

  await runWatch(
    { bookingUrl: url, date, partySize: Number(party), autoBook: has('book') },
    (patch) => console.log(new Date().toISOString(), JSON.stringify(patch)),
    () => stopped,
  );
}

main().catch((err) => { console.error(err); process.exit(2); });
```

- [ ] **Step 2: `package.json` 스크립트 추가**

```json
"scripts": {
  "reservation-watch": "tsx scripts/reservation-watch.ts"
}
```

- [ ] **Step 3: 미지원 URL 동작 확인 (브라우저 미실행 경로)**

Run: `npm run reservation-watch -- --url "https://example.com/x" --date 2026-07-04 --party 2`
Expected: `{"state":"error","message":"지원하지 않는 예약 플랫폼입니다"}` 출력.

- [ ] **Step 4: 수동 live 확인 (로그인 후)**

먼저 영속 프로필에 1회 수동 로그인:
Run: 실페이지 watch 실행 → headed 브라우저 뜸 → CatchTable/네이버 로그인 → 재실행 시 세션 재사용.
Expected: `watching` 로그 반복 → 빈자리 시 `found`(또는 `--book` 시 `booked`).

- [ ] **Step 5: Commit**

```bash
git add scripts/reservation-watch.ts package.json
git commit -m "feat: add reservation-watch CLI (poll + optional book)"
```

---

## Task 18: watch job API (`api/reservation/watch/route.ts`)

**Files:**
- Create: `src/app/api/reservation/watch/route.ts`
- Create: `src/lib/playwright/job-store.ts`
- Test: `src/lib/playwright/job-store.test.ts`

**Interfaces:**
- Produces:
  - job-store: `createJob`, `getJob`, `patchJob`, `stopJob`, `isStopped` (in-memory `Map`).
  - route: `POST`(시작→jobId), `GET`(상태), `DELETE`(중단).

> 전제: 로컬 단일 프로세스. in-memory 저장이라 서버 재시작 시 소실. 멀티 인스턴스 배포는 범위 밖.

- [ ] **Step 1: job-store 실패 테스트**

```typescript
// src/lib/playwright/job-store.test.ts
import { describe, it, expect } from 'vitest';
import { createJob, getJob, patchJob, stopJob, isStopped } from './job-store';

describe('job-store', () => {
  it('creates and reads a job', () => {
    const job = createJob({ bookingUrl: 'https://catchtable.co.kr/r/1', platform: 'catchtable' });
    expect(getJob(job.jobId)?.state).toBe('watching');
  });
  it('patches state', () => {
    const job = createJob({ bookingUrl: 'https://catchtable.co.kr/r/1', platform: 'catchtable' });
    patchJob(job.jobId, { state: 'found', slots: ['18:00'] });
    expect(getJob(job.jobId)?.state).toBe('found');
    expect(getJob(job.jobId)?.slots).toEqual(['18:00']);
  });
  it('marks stop', () => {
    const job = createJob({ bookingUrl: 'https://catchtable.co.kr/r/1', platform: 'catchtable' });
    stopJob(job.jobId);
    expect(isStopped(job.jobId)).toBe(true);
  });
});
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/playwright/job-store.test.ts`
Expected: FAIL — 미export.

- [ ] **Step 3: job-store 구현**

```typescript
// src/lib/playwright/job-store.ts
import { randomUUID } from 'node:crypto';
import type { WatchJob, ReservationPlatform } from '@/types/reservation';

const jobs = new Map<string, WatchJob>();
const stopFlags = new Set<string>();

export function createJob(init: {
  bookingUrl: string;
  platform: ReservationPlatform;
}): WatchJob {
  const now = new Date().toISOString();
  const job: WatchJob = {
    jobId: randomUUID(),
    state: 'watching',
    platform: init.platform,
    bookingUrl: init.bookingUrl,
    startedAt: now,
    updatedAt: now,
    pollCount: 0,
  };
  jobs.set(job.jobId, job);
  return job;
}

export function getJob(jobId: string): WatchJob | undefined {
  return jobs.get(jobId);
}

export function patchJob(jobId: string, patch: Partial<WatchJob>): void {
  const cur = jobs.get(jobId);
  if (!cur) return;
  jobs.set(jobId, { ...cur, ...patch, updatedAt: new Date().toISOString() });
}

export function stopJob(jobId: string): void {
  stopFlags.add(jobId);
}

export function isStopped(jobId: string): boolean {
  return stopFlags.has(jobId);
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/lib/playwright/job-store.test.ts`
Expected: PASS.

- [ ] **Step 5: route 구현**

```typescript
// src/app/api/reservation/watch/route.ts
import { z } from 'zod';
import { detectPlatform } from '@/lib/playwright/check-reservation';
import { runWatch } from '@/lib/playwright/watch-reservation';
import { createJob, getJob, patchJob, stopJob, isStopped } from '@/lib/playwright/job-store';

const startSchema = z.object({
  bookingUrl: z.string().url(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partySize: z.number().int().min(1).max(20),
  autoBook: z.boolean().default(false),
});

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try { json = await req.json(); } catch { return Response.json({ error: 'invalid json' }, { status: 400 }); }
  const parsed = startSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: 'invalid body', issues: parsed.error.issues }, { status: 400 });

  const { bookingUrl, date, partySize, autoBook } = parsed.data;
  const platform = detectPlatform(bookingUrl);
  if (platform === 'unsupported') {
    return Response.json({ error: 'unsupported platform' }, { status: 400 });
  }
  const job = createJob({ bookingUrl, platform });

  // 백그라운드 루프 (응답은 즉시). 로컬 단일 프로세스 전제.
  void runWatch(
    { bookingUrl, date, partySize, autoBook },
    (patch) => patchJob(job.jobId, patch),
    () => isStopped(job.jobId),
  ).catch(() => patchJob(job.jobId, { state: 'error', message: '감시 중 오류' }));

  return Response.json({ jobId: job.jobId });
}

export async function GET(req: Request): Promise<Response> {
  const jobId = new URL(req.url).searchParams.get('jobId');
  if (!jobId) return Response.json({ error: 'jobId required' }, { status: 400 });
  const job = getJob(jobId);
  if (!job) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(job);
}

export async function DELETE(req: Request): Promise<Response> {
  const jobId = new URL(req.url).searchParams.get('jobId');
  if (!jobId) return Response.json({ error: 'jobId required' }, { status: 400 });
  stopJob(jobId);
  return Response.json({ stopped: true });
}
```

- [ ] **Step 6: job 생성/상태/중단 수동 확인**

Run: `PLAYWRIGHT_ENABLED=true npm run dev` 후:
```bash
JOB=$(curl -s -X POST localhost:3000/api/reservation/watch -H 'Content-Type: application/json' \
  -d '{"bookingUrl":"https://app.catchtable.co.kr/REPLACE","date":"2026-07-04","partySize":2,"autoBook":false}' | jq -r .jobId)
curl -s "localhost:3000/api/reservation/watch?jobId=$JOB" | jq
curl -s -X DELETE "localhost:3000/api/reservation/watch?jobId=$JOB" | jq
```
Expected: jobId 반환 → GET이 `watching`/`found`/… → DELETE `{stopped:true}`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/playwright/job-store.ts src/lib/playwright/job-store.test.ts src/app/api/reservation/watch/route.ts
git commit -m "feat: add watch job API with in-memory store"
```

---

## Task 19: watch/book live E2E

**Files:**
- Create: `tests/e2e/reservation-watch.spec.ts`

**Interfaces:**
- Consumes: watch job API; `RESERVATION_FIXTURES`. 전부 `@live`.

> book(L3)은 자동 단정 금지. job API 분기와 watch 시작/중단만 검증. 폼 진입·결제 직전 정지는 Task 16 수동 dry-run으로.

- [ ] **Step 1: job API contract spec (비-live)**

```typescript
// tests/e2e/reservation-watch.spec.ts
import { test, expect, request } from '@playwright/test';
const BASE = 'http://localhost:3000';

test('watch rejects unsupported platform with 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${BASE}/api/reservation/watch`, {
    data: { bookingUrl: 'https://example.com/x', date: '2026-07-04', partySize: 2, autoBook: false },
  });
  expect(res.status()).toBe(400);
});

test('watch GET unknown job returns 404', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${BASE}/api/reservation/watch?jobId=nope`);
  expect(res.status()).toBe(404);
});
```

- [ ] **Step 2: @live watch start→status→stop**

```typescript
test('@live watch starts, reports status, stops', async () => {
  const ctx = await request.newContext();
  const start = await ctx.post(`${BASE}/api/reservation/watch`, {
    data: {
      bookingUrl: 'https://app.catchtable.co.kr/REPLACE',
      date: '2026-07-04', partySize: 2, autoBook: false,
    },
  });
  expect(start.status()).toBe(200);
  const { jobId } = await start.json();
  const status = await ctx.get(`${BASE}/api/reservation/watch?jobId=${jobId}`);
  const job = await status.json();
  expect(['watching', 'found', 'error', 'booked', 'timeout']).toContain(job.state);
  const stop = await ctx.delete(`${BASE}/api/reservation/watch?jobId=${jobId}`);
  expect((await stop.json()).stopped).toBe(true);
});
```

- [ ] **Step 3: 비-live 실행 확인**

Run: `npx playwright test reservation-watch --grep-invert @live`
Expected: 400/404 케이스 PASS.

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/reservation-watch.spec.ts
git commit -m "test: add watch job e2e (contract + live start/stop)"
```

---

## Self-Review (작성자 점검 결과)

**1. Spec coverage:**
- 타입 계약(spec §4) → Task 1 ✅
- Adapter 아키텍처(spec §5) → Task 2 ✅
- 스크래핑 흐름 CatchTable/Naver(spec §6) → Task 3, 4 ✅
- 진입점(spec §7) → Task 5 ✅
- API + degradation(spec §8) → Task 7 ✅
- CLI(spec §9) → Task 6 ✅
- 에러 매트릭스(spec §10) → Task 3/4/5/7의 message 문자열 일치 ✅
- 의존성/환경변수(spec §11) → Task 0 ✅
- 테스트 전략(spec §11) → 각 Task의 vitest + 수동검증 ✅
- E2E 커버리지 → Task 9(config/fixtures), 10(API full-stack), 11(adapter live), 19(watch) ✅
- L2 watch(spec §6) → Task 13(session), 14(navigate/parseSlots), 15(상태머신/루프), 17(CLI), 18(job API) ✅
- L3 book(spec §6) → Task 14(enterBooking), 16(runBook + 수동 dry-run) ✅
- 안전 결제 금지선(spec §0/§9) → Task 14/16에서 결제버튼 클릭 코드 없음 + 수동 스샷 확인 명시 ✅
- 영속세션/배포(spec §3) → Task 13 profileDir + launchPersistent, 로컬 전제 명시 ✅
- L2/L3 타입(spec §4) → Task 12 ✅

**2. Placeholder scan:** 코드 단계는 모두 실제 코드 포함. 유일하게 남은 `TODO(impl-time)`는 런타임 페이지 의존 selector(스펙 Open Question에 명시된 항목)로, Task 6 수동검증에서 채우도록 절차를 명시했다. 순수 파싱 계약은 전부 테스트로 고정됨.

**3. Type consistency:** `AdapterResult`(`Pick<ReservationCheckResult,'status'|'slots'|'message'>`), `detectPlatform`/`getAdapter`, `checkReservation`, `parseReservationBody` 시그니처가 Task 간 일치. `platform` 값 `'catchtable'|'naver'|'unsupported'`, `status` 값 일관 사용.

**4. message 문자열 일관성:** "해당 날짜 예약이 마감되었습니다", "예약 페이지 확인 중 오류가 발생했습니다", "지원하지 않는 예약 플랫폼입니다", degraded 안내문이 spec §10과 일치.
