# Reservation E2E Coverage Checklist (팀원 B / Playwright)

Generated: 2026-06-27
Owner: 팀원 B
Scope: `src/lib/playwright/`, `src/app/api/reservation/`, `scripts/reservation-check.ts`

---

## 1. Purpose

이 체크리스트가 보호하는 것:

- **L1 핵심 경로:** `POST /api/reservation` → `checkReservation` → Chromium → 예약 페이지 → `ReservationCheckResult`
- **L2 watch:** 영속 세션 폴링 → 빈자리 감지 → job 상태 전이
- **L3 book:** 빈자리 시 예약폼 진입 → **결제 직전 정지 + 스샷** (자동 단정 금지)
- **판정 정확성:** slot DOM 읽히면 available/unavailable, 못 읽으면 항상 `unknown`/`error` (거짓 단정 금지)
- **graceful degradation:** L1 실패도 HTTP 200 유지, 플로우 안 깨짐
- **안전:** 결제/확정 버튼 코드가 절대 클릭 안 함
- **플랫폼 회귀:** CatchTable / 네이버 마크업 변경 조기 감지

> 이 feature는 브라우저 UI가 아님. 화면/viewport/visual regression 항목은 제외. "E2E" = API + 실제 예약 페이지 스크래핑 풀 경로.

---

## 2. 테스트 레이어 (이 feature 구조)

| 레이어 | 도구 | 브라우저 | CI | 대상 |
|--------|------|---------|-----|------|
| T1 Unit | vitest | ✗ | ✅ 자동 | 파싱/라우팅/검증/`decideNext`/job-store |
| T2 API contract | @playwright/test(request) | ✗ | ✅ 자동 | check 분기 + watch job 400/404 |
| T3 Adapter live | Playwright | ✅ | ⚠️ 수동/nightly | 실제 CatchTable·네이버 스크래핑(`@live`) |
| T4 Watch live | Playwright + dev server | ✅ | ⚠️ 수동 | watch start→status→stop(`@live`) |
| T5 Book | Playwright(headed) | ✅ | ❌ 수동 only | 폼 진입 + 결제 직전 정지 스샷 (자동 금지) |

핵심: **T1/T2는 항상 자동(빠르고 안정). T3/T4는 실페이지 의존 → `@live` 태그로 분리. T5(book)는 자동 금지, 수동 스샷만.**

---

## 3. 기능별 E2E 커버리지

### F1. 플랫폼 라우팅 (`detectPlatform`/`getAdapter`)

| 케이스 | 입력 | 기대 |
|--------|------|------|
| CatchTable host | `app.catchtable.co.kr/...` | `catchtable` |
| Naver host | `booking.naver.com/...` | `naver` |
| 미지원 host | `example.com` | `unsupported` |
| 깨진 URL | `not-a-url` | `unsupported` |

레이어: L1 (자동). → plan Task 2 이미 커버.

### F2. CatchTable adapter (L3 실페이지)

| 상태 | 조건 | 기대 status |
|------|------|------------|
| populated/available | 미래 날짜, 빈자리 있는 식당 | `available` + slots 비어있지 않음 |
| unavailable | 마감 임박 날짜/식당 | `unavailable` |
| unknown (DOM 변경) | selector 안 맞음 | `unknown`, throw 안 함 |
| unknown (timeout) | 느린/막힌 페이지 | `unknown`, 8s 내 종료 |
| 로그인 벽 | 비로그인 slot 안 보임 | `unknown` (거짓 available 금지) |

### F3. 네이버 예약 adapter (L3 실페이지)

| 상태 | 조건 | 기대 |
|------|------|------|
| available | 빈자리 식당 | `available` + slots |
| unavailable | 마감 | `unavailable` |
| iframe slot | slot이 iframe 내부 | frame 폴백으로 읽음 |
| iframe 못 찾음 | frame 없음 | `unknown` |
| unknown | timeout/selector | `unknown` |

### F4. API Route (`POST /api/reservation`)

| 케이스 | 환경/입력 | 기대 |
|--------|----------|------|
| 검증 실패 - bookingUrl 누락 | `{date,partySize}` | **400** |
| 검증 실패 - partySize 99 | 범위 밖 | **400** |
| 검증 실패 - 잘못된 JSON | malformed body | **400** |
| degraded | `PLAYWRIGHT_ENABLED` 미설정 | **200**, `degraded:true`, `unknown` |
| live available | enabled + 실제 URL | **200**, `available` |
| live error | enabled + 스크래핑 throw | **200**, `unknown` (500 금지) |
| unsupported URL | enabled + example.com | **200**, `platform:unsupported`, `unknown` |

레이어: 검증/degraded = L2 자동. live = L4 수동.

### F5. CLI (`scripts/reservation-check.ts`)

| 케이스 | 기대 |
|--------|------|
| 인자 누락 | usage 출력, exit 2 |
| unsupported URL | JSON 출력, exit 2 |
| available URL | JSON, exit 0 |
| unavailable URL | JSON, exit 1 |
| 항상 실제 실행 | `PLAYWRIGHT_ENABLED` 무시하고 Chromium 뜸 |

### F6. watch 상태머신 (`decideNext`) — L2

| 입력 | 기대 state |
|------|-----------|
| stopped=true | `stopped` (최우선) |
| elapsed ≥ max | `timeout` |
| available + autoBook=false | `found` |
| available + autoBook=true | `booking` |
| unavailable | `watching` |
| unknown | `watching` |

레이어: L1 unit (자동). → plan Task 15.

### F7. watch job API (`/api/reservation/watch`) — L2

| 케이스 | 기대 |
|--------|------|
| unsupported platform | **400** |
| POST 정상 | **200** `{jobId}`, 백그라운드 시작 |
| GET 알 수 없는 jobId | **404** |
| GET 정상 | `WatchJob` (state ∈ 유효값) |
| DELETE | `{stopped:true}`, 루프 종료 |

레이어: contract 자동(L2), live start/stop 수동(`@live`). → plan Task 18, 19.

### F8. book 폼 진입 (`enterBooking`/`runBook`) — L3 ★수동 only

| 케이스 | 기대 | 검증 |
|--------|------|------|
| 빈자리 발견 + autoBook | 예약 폼 진입 | 수동 dry-run |
| 결제/확정 직전 | **정지, 버튼 클릭 안 함** | **스샷 육안 확인 (결제 직전 화면)** |
| 선결제 식당 | 결제 단계 감지 즉시 정지 | 스샷 확인 |
| 폼 진입 실패 | `state=error` | 로그 |

**절대 자동 테스트 안 함** (실제 예약/노쇼 위험). 결제 버튼 클릭 코드가 없음을 코드 리뷰로, 정지 지점을 스샷으로 확인.

---

## 4. State 커버리지 (route-load만으로 불충분)

각 adapter·API는 단순 "응답함" 넘어 상태 전이 확인:

- `available` — slots 배열 채워짐, 길이 > 0
- `unavailable` — slots 없음, message = 마감 문구
- `unknown` — degraded 또는 error, **절대 throw/500 아님**
- `unsupported` — platform 정확히 분류

음성 케이스(negative) 필수: 막힌 페이지·잘못된 selector에서 `unknown`으로 수렴하는지.

---

## 5. 제안 test 버킷

```
tests/e2e/
├── reservation-api.spec.ts        # L4: HTTP check 분기 (degraded/검증/200)
├── reservation-watch.spec.ts      # L2: watch job contract(400/404) + @live start/stop
├── reservation-catchtable.spec.ts # L3 adapter: 실제 CatchTable fixture URL (@live)
├── reservation-naver.spec.ts      # L3 adapter: 실제 네이버 fixture URL (@live)
└── fixtures/
    └── reservation-urls.ts        # 팀 공유 테스트 URL (available 1, 마감 1, per platform)
```

> book(L3 폼 진입)은 e2e spec에 자동 단정으로 넣지 않는다. plan Task 16 수동 dry-run + 스샷 확인.

- L3 spec은 `test.describe.skip` 또는 `@live` 태그 → 평소 CI 제외, nightly/수동만.
- `playwright.config.ts`에 두 project: `unit-fast`(default), `live`(태그 필터).

---

## 6. fixture 전략

실페이지 테스트는 데이터가 움직임 → 안정 fixture 필요:

| fixture | 용도 | 주의 |
|---------|------|------|
| 상시 영업 + 여유석 식당 URL | available 케이스 | 영업시간/날짜 동적 → 미래 평일 점심 |
| 인기/마감 식당 URL | unavailable | 마감 안 풀리는 시간대 |
| 잘못된 식당 ID URL | unknown | — |

fixture URL은 깨질 수 있음 → spec에 "fixture 갱신 필요" 코멘트 + 분기당 1개 최소.

---

## 7. Release Gate (B feature ready 기준)

- [ ] L1 unit 통과 (`npm test`): 파싱/라우팅/검증 + `decideNext` + job-store
- [ ] L1 API contract: degraded/검증/error 분기
- [ ] L2 watch job contract: 400(unsupported)/404(unknown jobId)
- [ ] adapter live(`@live`) — CatchTable available+unavailable 1쌍 수동 통과
- [ ] adapter live(`@live`) — 네이버 available+unavailable 1쌍 수동 통과
- [ ] watch live(`@live`) — start→status→stop 1회 수동 통과
- [ ] **book 수동 dry-run** — 폼 진입 + **결제 직전 정지 스샷 육안 확인** (결제 버튼 안 눌림)
- [ ] 모든 실패 경로가 `unknown`/`error`/200으로 수렴 (L1 throw·500 없음)
- [ ] `tsc --noEmit` 0 에러

UI viewport/screenshot 게이트: **해당 없음** (백엔드 feature). UI(watch 진행률/스샷 표시)는 D의 컴포넌트에서 별도 e2e.

---

## 8. plan 보강 (추가 Task)

기존 plan(`2026-06-27-playwright-reservation.md`)에 아래 E2E Task 추가:

- **Task 9: Playwright E2E config + fixtures** — `playwright.config.ts`, `fixtures/reservation-urls.ts`
- **Task 10: API full-stack E2E** — check degraded/검증/live spec
- **Task 11: Adapter live E2E** — CatchTable·네이버 실 URL spec (`@live`)
- **Task 19: watch job E2E** — job contract(400/404) + `@live` start/stop

상세 step은 plan 문서 Task 9~11, 19 참조. book(L3)은 plan Task 16 수동 dry-run.
