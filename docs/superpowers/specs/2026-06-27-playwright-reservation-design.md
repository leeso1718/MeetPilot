# Design: Playwright 예약 확인·감시·자동진입 (팀원 B)

Generated: 2026-06-27 (revised: 3-layer scope)
Repo: MeetPilot
Owner: 팀원 B (Playwright)
Status: APPROVED (design) → ready for implementation plan

---

## 0. 안전 / 법적 주의 (필수)

이 기능은 실제 예약 페이지를 자동 조작한다. 구현·운영 시 아래를 반드시 지킨다.

- **약관 리스크:** CatchTable·네이버 약관이 자동화/봇 접근을 금지할 수 있다. 계정 정지 가능성. 폴링 간격은 최소 30초, 최대 2시간 후 자동 정지로 부하·차단을 줄인다.
- **결제 금지선:** Layer 3(book)은 예약 폼까지만 자동 진입하고 **결제/확정 버튼 직전에서 반드시 정지**한다. 결제는 사람이 스크린샷을 확인한 뒤 직접 진행한다. 코드가 결제/확정을 누르지 않는다.
- **자격증명 비저장:** 로그인 ID/PW를 코드·스킬·env에 저장하지 않는다. 사람이 영속 브라우저 프로필에 1회 수동 로그인만 한다.
- **데모 정책:** 발표 데모는 결제하지 않는다. 예약 폼 진입 + 결제 직전 스크린샷까지만 시연한다.

---

## 1. 범위 (Scope)

팀원 B는 **Playwright 스택 전체**와 `/api/reservation*` 엔드포인트를 담당한다.
기능을 3개 레이어로 나눈다.

| Layer | 이름 | 동작 | 세션 | 실행 |
|-------|------|------|------|------|
| L1 | check | 익명, 1회, available 판정 | 없음 | stateless API + CLI |
| L2 | watch | 30s 폴링, 빈자리 감지 | 영속 로그인 | job API + CLI |
| L3 | book | 빈자리 시 예약폼 진입, 결제 직전 정지 | 영속 로그인 | CLI (watch가 트리거) |

### 담당 파일

```
src/lib/playwright/
├── session.ts                 # 영속 프로필 + 로그인 상태 확인 (L2/L3)
├── browser.ts                 # launch / launchPersistentContext / env guard
├── check-reservation.ts       # L1 진입점
├── watch-reservation.ts       # L2 폴링 루프
├── book-reservation.ts        # L3 예약폼 진입 (결제 직전 정지)
├── types.ts                   # adapter 인터페이스 (B 내부)
└── adapters/
    ├── index.ts               # detectPlatform / getAdapter
    ├── catchtable.ts          # navigate + parseSlots + enterBooking
    └── naver.ts               # 동일

src/app/api/reservation/
├── route.ts                   # L1: POST 1회 check
└── watch/
    └── route.ts               # L2: POST 시작 / GET 상태 / DELETE 중단 (job)

scripts/
├── reservation-check.ts       # L1 CLI
└── reservation-watch.ts       # L2+L3 CLI (주력 실행 경로)
```

### 담당하지 않음 (계약만 제공)
- `src/types/reservation.ts` — D 소유, B가 스펙 제안
- UI (`ReservationStatus.tsx`, 진행률 표시 등) — D
- `bookingUrl` 출처 — C
- `date` / `partySize` 수집 — A → D

---

## 2. 팀 분담 맥락

| 팀원 | 범위 | B와 관계 |
|------|------|---------|
| A (LLM/채팅) | `lib/llm`, `api/chat`, `components/chat` | `date`, `partySize`, 식당 키워드 → D |
| B (Playwright) | `lib/playwright`, `api/reservation*` | **본 문서** |
| C (Kakao/지도) | `lib/kakao`, `components/map`, `api/transport` | 맛집에 `bookingUrl` 제공 |
| D (Uber/통합) | `lib/uber`, `page.tsx`, `src/types` | API 호출 + UI (watch 진행률/스샷 표시) |

### 데이터 흐름

```
A(채팅) ──date, partySize, 키워드──> D
C(맛집) ──bookingUrl───────────────> D
D ──POST check──────> B /api/reservation        (즉시 available 판정)
D ──POST watch──────> B /api/reservation/watch  (jobId 반환)
D ──GET  watch?id───> B                          (watching/found/booked/timeout + 스샷)
B ──결제 직전 스샷────> D ──> 사용자 "결제 진행?" 확인
```

---

## 3. 실행 환경 / 배포

### Layer별 실행

- **L1 check:** stateless. 익명 Chromium 1회. Vercel 포함 어디서나(serverless는 `@sparticuz/chromium` 필요, stretch).
- **L2 watch / L3 book:** 영속 로그인 세션 + 장시간 폴링 필요.

### 배포 가능성 (정정)

| 환경 | L1 check | L2/L3 watch·book | 비고 |
|------|----------|------------------|------|
| 로컬 `npm run dev` | ✅ | ✅ | **데모 기본** |
| Vercel serverless | ⚠️ (chromium 번들) | ❌ | 함수 죽음/시간제한/영속세션 불가 |
| VPS·EC2 (long-running node) | ✅ | ✅ | 영속 디스크 프로필 가능 |
| Docker (volume) / Railway / Render (persistent disk) | ✅ | ✅ | 가능 |

**결론:** L2/L3는 "Vercel 불가"이지 "배포 불가"가 아니다. long-running 프로세스 + 영속 디스크가 있으면 서버 배포 가능. 단, **서버에 로그인 세션/쿠키를 두는 보안 부담**과 헤드리스 서버 로그인(캡차/SMS) 난이도 때문에 **hackathon 데모는 로컬**(본인 머신·본인 로그인)으로 한다. 서버 배포는 범위 밖 옵션으로 기록만 한다.

### 환경 변수

```bash
PLAYWRIGHT_ENABLED=true                 # L1 실제 실행 여부 (없으면 degraded)
MEETPILOT_PROFILE_DIR=~/.meetpilot/profiles  # L2/L3 영속 프로필 루트 (기본값)
```

L2/L3는 영속 프로필이 필수라 `PLAYWRIGHT_ENABLED`와 별개로 항상 실제 실행을 전제한다(로컬).

---

## 4. 팀 간 타입 계약 (`src/types/reservation.ts`)

소유 D, B가 스펙 제안.

```typescript
export type ReservationStatus = 'available' | 'unavailable' | 'unknown';
export type ReservationPlatform = 'catchtable' | 'naver' | 'unsupported';

// L1
export interface ReservationCheckRequest {
  bookingUrl: string;
  date: string;       // "2026-07-04" (YYYY-MM-DD)
  partySize: number;  // 1~20
}
export interface ReservationCheckResult {
  status: ReservationStatus;
  platform: ReservationPlatform;
  bookingUrl: string;
  slots?: string[];
  message?: string;
  degraded?: boolean;
  checkedAt: string;  // ISO
}

// L2/L3
export type WatchJobState =
  | 'watching'    // 폴링 중
  | 'found'       // 빈자리 감지 (book 안 함)
  | 'booking'     // 예약폼 진입 중
  | 'booked'      // 폼 진입 완료, 결제 직전 정지
  | 'timeout'     // 2h 초과
  | 'stopped'     // 사람이 중단
  | 'error';      // 로그인 안됨/스크래핑 실패

export interface WatchStartRequest {
  bookingUrl: string;
  date: string;
  partySize: number;
  autoBook: boolean;   // true=L3 폼 진입까지, false=L2 감지만
}
export interface WatchJob {
  jobId: string;
  state: WatchJobState;
  platform: ReservationPlatform;
  bookingUrl: string;
  slots?: string[];
  message?: string;
  screenshotPath?: string;  // 'booked'일 때 결제 직전 스샷 경로
  startedAt: string;        // ISO
  updatedAt: string;        // ISO
  pollCount: number;
}
```

### UI 처리 규칙 (D에게)

| state | UI |
|-------|-----|
| `watching` | "빈자리 감시 중… (N회 확인)" 스피너 |
| `found` | "빈자리 발견" (autoBook=false) |
| `booking` | "예약 폼 진입 중…" |
| `booked` | "결제 직전 — 스크린샷 확인 후 직접 결제" + 스샷 표시 |
| `timeout` | "2시간 내 빈자리 없음" |
| `stopped` | "감시 중단됨" |
| `error` | "로그인 필요/오류 — 직접 확인" + 예약 링크 |

---

## 5. Adapter 아키텍처

```typescript
// lib/playwright/types.ts (B 내부)
import type { Page, BrowserContext } from 'playwright';
import type { ReservationCheckResult } from '@/types/reservation';

export type SlotParseResult = Pick<ReservationCheckResult, 'status' | 'slots' | 'message'>;

export interface EnterBookingResult {
  ok: boolean;               // 폼 진입 성공 여부
  screenshotPath?: string;   // 결제 직전 스샷
  message?: string;
}

export interface ReservationAdapter {
  name: 'catchtable' | 'naver';
  canHandle(url: string): boolean;

  // L1: 익명 page에서 1회 파싱
  check(params: { url: string; date: string; partySize: number; page: Page }): Promise<SlotParseResult>;

  // L2/L3 공통: SPA 진입 (홈→검색 or 직접) — 영속 로그인 context
  navigateToShop(params: { url: string; date: string; partySize: number; page: Page }): Promise<void>;

  // L2/L3: 현재 page 상태에서 slot 파싱
  parseSlots(params: { page: Page; date: string; partySize: number }): Promise<SlotParseResult>;

  // L3: slot 클릭 → 예약폼 진입 → 결제/확정 직전 정지 + 스샷
  enterBooking(params: { page: Page; slot: string; screenshotPath: string }): Promise<EnterBookingResult>;

  // 로그인 상태 확인
  isLoggedIn(page: Page): Promise<boolean>;
}
```

### URL 매칭
| Platform | host |
|----------|------|
| CatchTable | `catchtable.co.kr` |
| Naver | `booking.naver.com` |
| (실패) | `unsupported` → L1 `unknown` |

### SPA 내비 교훈 (블로그)
- CatchTable SPA. 직접 deep URL → 흰 화면. **홈 진입 → 검색창 클릭/타이핑 → 결과 진입** 또는 shop URL은 앱이 라우팅하도록 홈 경유.
- `ct-api` 직접 호출 403 (httpOnly 쿠키). **UI 파싱만** 사용.

---

## 6. Layer별 동작

### L1 check (`check-reservation.ts`) — 유지
익명 Chromium → adapter.check → slot 파싱 → available/unavailable/unknown. 실패는 unknown. (기존 설계 그대로)

### L2 watch (`watch-reservation.ts`)
```
영속 context 로드 (session.ts)
  → adapter.isLoggedIn? 아니면 state=error, 사람 로그인 요청
  → navigateToShop
  → 루프 (최대 2h):
      parseSlots
      ├─ available → state=found
      │     ├─ autoBook=true → book-reservation 호출 → booking/booked
      │     └─ autoBook=false → 정지
      └─ none → 30s 대기 → 재시도 (pollCount++)
  → 2h 초과 → state=timeout
  → 사람 중단 → state=stopped
```
순수 상태머신(다음 동작 결정)을 분리해 unit 테스트한다.

### L3 book (`book-reservation.ts`)
```
slot 클릭 → adapter.enterBooking
  → 예약 폼 페이지까지 진입
  → 결제/확정 버튼 직전 정지 (절대 클릭 안 함)
  → 스크린샷 저장 (screenshotPath)
  → state=booked, message="결제가 필요합니다. 스크린샷 확인 후 직접 진행"
선결제 식당: 결제 단계 감지 즉시 정지, 동일 처리.
```

---

## 7. API (`api/reservation/route.ts`, `api/reservation/watch/route.ts`)

### L1 — `POST /api/reservation` (유지)
검증 400 / degraded / 에러는 200+unknown. 절대 500 없음.

### L2 — `POST|GET|DELETE /api/reservation/watch` (신규, 로컬 단일 프로세스 전제)
- in-memory job store (`Map<jobId, WatchJob>`). dev 서버 살아있는 동안만 유지.
- 백그라운드 워커: 시작 시 폴링 루프를 비동기로 돌리고 job 상태를 갱신.

```
POST   /api/reservation/watch   body: WatchStartRequest  → { jobId } (즉시 반환)
GET    /api/reservation/watch?jobId=...                   → WatchJob
DELETE /api/reservation/watch?jobId=...                   → { stopped: true }
```

전제: 로컬 단일 프로세스라 in-memory로 충분. 멀티 인스턴스 배포는 범위 밖(필요 시 DB/queue).

---

## 8. CLI

### `scripts/reservation-check.ts` (L1, 유지)
```bash
npm run reservation-check -- --url <URL> --date YYYY-MM-DD --party 3
```

### `scripts/reservation-watch.ts` (L2+L3 주력)
```bash
# 감지만
npm run reservation-watch -- --url <URL> --date 2026-07-04 --party 2

# 예약폼 진입까지 (결제 직전 정지)
npm run reservation-watch -- --url <URL> --date 2026-07-04 --party 2 --book
```
- 영속 프로필 사용, headed 권장(로그인/캡차 대응)
- 30s 폴링, 2h 타임아웃, Ctrl-C 중단
- `--book` 시 빈자리 발견 → 폼 진입 → 스샷 저장 + 경로 출력 → 정지

---

## 9. 에러 / 안전 매트릭스

| 상황 | 결과 |
|------|------|
| L1 slot 있음 | `available` + slots |
| L1 전부 마감 | `unavailable` |
| L1 URL unsupported | `unknown` / `unsupported` |
| L1 timeout/DOM변경 | `unknown` (throw 안 함, API 200) |
| L1 prod Playwright off | `unknown` + `degraded` |
| L2 로그인 안됨 | `state=error` + "로그인 필요" (자동 로그인 시도 안 함) |
| L2 2h 초과 | `state=timeout` |
| L3 결제/선결제 단계 도달 | **정지** + 스샷 + `state=booked` (절대 결제 안 누름) |
| L3 폼 진입 실패 | `state=error` + 메시지 |

---

## 10. 의존성 / 환경

```json
// package.json
"dependencies": { "zod": "^3" },
"devDependencies": { "playwright": "^1.49", "@playwright/test": "^1.49", "vitest": "^2", "tsx": "^4" }
```
- `npx playwright install chromium`
- 영속 프로필: `~/.meetpilot/profiles/{catchtable,naver}` (사람이 1회 수동 로그인)

---

## 11. 테스트 전략

| 레벨 | 대상 | 자동? |
|------|------|------|
| Unit | URL 매칭, slot 파싱, watch 상태머신, body 검증 | ✅ |
| API contract | L1 분기, L2 job 생성/상태/중단 (워커는 mock) | ✅ |
| Live adapter | 실페이지 check/parseSlots (`@live`) | ⚠️ 수동 |
| Watch live | 실 폴링 (짧은 타임아웃으로) | ⚠️ 수동 |
| **Book** | 폼 진입 + 결제 직전 정지 | **수동 only, dry-run, 스샷 확인** |

**book은 절대 자동 테스트 안 함** (실제 예약 위험). 수동으로 폼 진입·정지·스샷만 검증.

---

## 12. 구현 순서

1. `types/reservation.ts` 스펙 D 합의 (L1+L2 타입)
2. C에 `bookingUrl` 필드 요청
3. L1 (check/adapter parseSlots/API/CLI) — 기존 plan Task 1~8
4. `session.ts` 영속 프로필 + isLoggedIn
5. adapter `navigateToShop` / `enterBooking`
6. `watch-reservation.ts` 상태머신 + 루프
7. `scripts/reservation-watch.ts`
8. `api/reservation/watch/route.ts` job
9. `book-reservation.ts` + 수동 dry-run 검증
10. E2E (`@live`, book dry-run)

---

## 13. Open Questions
- CatchTable/네이버 실제 selector(검색창, 날짜/인원 picker, slot, 예약버튼, 결제 직전 화면) — 구현 시 실페이지 확정.
- 네이버 예약 iframe 여부 → `frameLocator`.
- 결제 직전 "정지 지점" 식별 selector — 식당 유형별(선결제/현장결제) 다를 수 있음. dry-run으로 확인.
- watch job 영속화(DB) — 로컬 in-memory로 시작, 서버 배포 시 재검토.
