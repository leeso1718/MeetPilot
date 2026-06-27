# 예약 API 계약 (Team B → Team D)

> **고정 범위(FROZEN):** `POST /api/reservation` (check) **하나만** 안정 계약으로 고정한다.
> `watch` 관련 엔드포인트(`POST /api/reservation/watch`, watch 상태조회 등)는 **계약에 포함하지 않으며** 내부 구현으로 계속 변경될 수 있다. D팀 연동은 아래 check 계약에만 의존할 것.

---

## POST /api/reservation  (가용성 조회 / L1 check)

식당 예약 페이지 URL + 날짜 + 인원을 받아 **해당 날짜 예약 가능 여부와 가능 시간 목록**을 1회성으로 반환한다. 로그인/상태 없는 공개 조회.

### Request

`Content-Type: application/json`

```json
{
  "bookingUrl": "https://app.catchtable.co.kr/ct/shop/perehil",
  "date": "2026-07-04",
  "partySize": 2
}
```

| 필드 | 타입 | 제약 | 설명 |
|---|---|---|---|
| `bookingUrl` | string | 유효한 URL | 예약 페이지 URL (CatchTable 지원, Naver는 best-effort) |
| `date` | string | `YYYY-MM-DD` | 조회 날짜 |
| `partySize` | number | 정수 1~20 | 인원 수 |

### Response  (항상 HTTP 200)

> 조회 실패/오류/Playwright 미실행도 throw 하지 않고 `status:"unknown"` 으로 정상 반환한다. D팀은 HTTP 상태가 아니라 **`status` 필드로 분기**한다.

```json
{
  "status": "available",
  "platform": "catchtable",
  "bookingUrl": "https://app.catchtable.co.kr/ct/shop/perehil",
  "slots": ["16:00", "17:40", "21:00"],
  "message": "예약 가능한 시간이 있습니다",
  "degraded": false,
  "checkedAt": "2026-06-27T05:08:10.098Z"
}
```

| 필드 | 타입 | 설명 |
|---|---|---|
| `status` | `"available"` \| `"unavailable"` \| `"unknown"` | 핵심 분기 값 |
| `platform` | `"catchtable"` \| `"naver"` \| `"unsupported"` | 감지된 플랫폼 |
| `bookingUrl` | string | 요청 URL 그대로 |
| `slots?` | string[] | 가능 시간 목록. `available`일 때만 채워짐 (예: `["16:00","21:00"]`) |
| `message?` | string | 사람이 읽는 설명 |
| `degraded?` | boolean | `true` = 서버에서 Playwright 미실행(prod fallback). 이땐 항상 `unknown` |
| `checkedAt` | string | 조회 시각 (ISO) |

### status 의미

- **available** — 가능. `slots`에 시간 목록.
- **unavailable** — 그날 가능 시간 없음. (`slots` 없음/빈배열)
- **unknown** — 판단 불가. 사유: `degraded`(Playwright off), 로그인 세션 없음, 페이지 오류 등. → D팀은 "예약 페이지에서 직접 확인" 유도 권장.

### 에러 (4xx)

요청 본문 자체가 잘못된 경우에만 4xx:

```json
// 400 - 잘못된 JSON
{ "error": "invalid json" }
// 400 - 스키마 위반
{ "error": "invalid body", "issues": [ /* zod issues */ ] }
```

---

## 연동 시 운영 제약 (중요)

1. **로그인 세션 의존** — CatchTable은 비로그인 상태에서 예약 화면(시간 슬롯)을 렌더하지 않는다. 정확한 가용성을 받으려면 서버가 **로그인된 영속 프로필**을 가지고 있어야 한다. 세션이 없으면 `status:"unknown"`.
2. **단일 인스턴스** — Playwright + 영속 프로필 특성상 다중 서버리스 인스턴스에서 동시 실행 불가. 단일 인스턴스/단일 프로필 전제.
3. **degraded fallback** — 프로덕션에서 `PLAYWRIGHT_ENABLED`가 꺼져 있으면 항상 `degraded:true` + `unknown`.

---

## 계약에 포함되지 않는 것 (NOT FROZEN)

- `POST /api/reservation/watch` 및 watch 상태조회 — 폴링/자동예약(L2/L3) 내부 기능. 인터페이스 변경 가능.
- 실제 예약 확정/결제 자동화(L3 full-confirm) — 보류 중, 이중 게이팅으로 기본 비활성.
- Naver 어댑터 셀렉터 — 이번 범위 제외(구조만 유지).
