# Transport(소요시간) 모듈 — 인계 문서

> 담당: route/transport / 목적: ① 통합 담당이 붙일 수 있는 **인터페이스 계약**, ② 다른 사람 영역·공용 파일을 건드린 **변경 내역 공유**

---

## 1. 인터페이스 계약 (이것만 보고 붙이면 됩니다)

소요시간 로직은 `src/lib/tmap/` + `src/app/api/transport/`에 격리돼 있습니다.
**통합/UI 담당은 내부 구현을 몰라도 아래 두 가지(API 또는 함수)만 호출하면 됩니다.**

### 방법 A — HTTP API (권장: 클라이언트에서 호출)

`POST /api/transport`

요청 body:

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| `origin` | `LatLng` | ✅ | 출발지 `{ lon, lat }` |
| `dest` | `LatLng` | ✅ | 목적지 `{ lon, lat }` |
| `arriveBy` | ISO 문자열 | ❌ | **도착 희망 시각**. 있으면 도착 기준으로 계산 |
| `departAt` | ISO 문자열 | ❌ | 출발 시각. `arriveBy`가 없을 때만 사용(없으면 현재) |
| `includePath` | boolean | ❌ | `true`면 지도 표시용 경로 좌표(`carPath`, `transitPath`)도 함께 반환 |

응답 body (`RouteEta`):

```jsonc
{
  "transitMin": 33,     // 대중교통 소요(분) | null
  "transitFare": 1600,  // 대중교통 요금(원) | null
  "carMin": 29,         // 자동차 소요(분) | null
  "carFare": 0,         // 통행료(원) | null
  "taxiFare": 13700     // 예상 택시요금(원) | null
}
```

- 에러: `origin`/`dest` 누락 시 `400`, 내부 실패 시 `500`.
- 각 값은 호출 실패 시 `null`로 옵니다(한쪽 실패해도 나머지는 살아있음).

`includePath: true`일 때 위 응답에 아래가 추가됩니다(지도에 경로선 그릴 때 사용):

```jsonc
{
  // ...RouteEta...
  "carPath": [ { "lat": 37.498, "lng": 127.027 }, ... ],   // 자동차 경로 (단일 라인)
  "transitPath": [                                          // 대중교통 구간별 (mode로 색 구분)
    { "mode": "WALK", "points": [ { "lat": .., "lng": .. }, ... ] },
    { "mode": "BUS",  "points": [ ... ] }
  ]
}
```

> 좌표는 **이미 Kakao 순서(`{lat, lng}`)로 변환**해서 줍니다. 그대로 `new kakao.maps.LatLng(p.lat, p.lng)`에 넣으면 됩니다.

예시:

```ts
const res = await fetch("/api/transport", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ origin, dest, arriveBy: "2026-06-27T19:00" }),
});
const eta = await res.json(); // RouteEta
```

### 방법 B — 함수 직접 호출 (서버 코드에서)

```ts
import { getRouteEta, buildSentence } from "@/lib/tmap/route-eta";

const eta = await getRouteEta(origin, dest, new Date("2026-06-27T19:00"), "arrival");
const sentence = buildSentence(eta, "오후 7시", "arrival");
// "오후 7시까지 도착하려면 대중교통으로는 약 33분, 자동차로는 약 29분이 걸립니다."
```

### 타입 (`src/types/transport.ts`)

```ts
interface LatLng { lon: number; lat: number; }   // 입력 좌표(경도/위도)
interface RouteEta {
  transitMin: number | null; transitFare: number | null;
  carMin: number | null; carFare: number | null; taxiFare: number | null;
}
interface PathPoint { lat: number; lng: number; }              // 지도 표시용(Kakao 순서)
interface TransitSegment { mode: string; points: PathPoint[]; }
interface RouteGeometry { carPath: PathPoint[]; transitPath: TransitSegment[]; }
```

### 지도에 경로 그리기 (Kakao/Map 담당용 스니펫)

`includePath: true`로 받은 `carPath` / `transitPath`를 Kakao `Polyline`으로 그립니다.
**transport 모듈은 좌표 데이터만 제공**하고, 실제 렌더링은 `KakaoMap.tsx`(Map 담당) 쪽 작업입니다.

```js
// 자동차 경로
function drawCarPath(map, carPath) {
  const path = carPath.map((p) => new kakao.maps.LatLng(p.lat, p.lng));
  new kakao.maps.Polyline({
    path, strokeWeight: 5, strokeColor: "#4f8cff", strokeOpacity: 0.9,
  }).setMap(map);
  const bounds = new kakao.maps.LatLngBounds();
  path.forEach((ll) => bounds.extend(ll));
  map.setBounds(bounds); // 경로 전체가 보이게
}

// 대중교통: 구간 mode별로 색/스타일 구분
const TRANSIT_COLORS = { WALK: "#888", BUS: "#2db400", SUBWAY: "#3d5afe" };
function drawTransitPath(map, transitPath) {
  for (const seg of transitPath) {
    const path = seg.points.map((p) => new kakao.maps.LatLng(p.lat, p.lng));
    new kakao.maps.Polyline({
      path, strokeWeight: 5,
      strokeColor: TRANSIT_COLORS[seg.mode] ?? "#888",
      strokeStyle: seg.mode === "WALK" ? "shortdash" : "solid",
    }).setMap(map);
  }
}
```

### 좌표 매핑 주의 (Kakao → transport)

Kakao Local 검색 결과는 `{ x: 경도, y: 위도 }` 입니다. 변환:

```ts
const origin: LatLng = { lon: Number(doc.x), lat: Number(doc.y) };
```

### 필요 환경변수

```
TMAP_APP_KEY=...   # SK Open API. 대중교통 + 경로안내(자동차) 두 상품 모두 구독 필요
```

### 제약 (멘트 설계 참고)

- **자동차**: 출발/도착 시각이 실제 반영됨(TMAP 타임머신).
- **대중교통**: TMAP에 시각 파라미터가 없어 **항상 "현재 기준" 근사치**(arrival이어도 시각 미반영).

---

## 2. 변경 내역 공유 (다른 사람 영역 / 공용 파일을 건드림)

머지 전에 **각 담당자에게 알려야 하는** 변경입니다.

### 🔴 공용 계약(`types/`) — 가장 주의

| 파일 | 변경 | 영향 |
|------|------|------|
| `types/transport.ts` | `Coordinates`, `RouteInfo` **제거** → `LatLng`, `RouteEta`, `PathPoint`, `TransitSegment`, `RouteGeometry` 추가 | `Coordinates`/`RouteInfo`를 import하던 코드 **전부 깨짐(BREAKING)**. 경로용 타입은 추가형(안전) |
| `types/plan.ts` | `MeetingPlan`에 `transport?: RouteEta` **추가** | 추가형이라 안전(기존 영향 없음) |

### ⚠️ 다른 담당자 영역 파일

| 파일 | 담당 | 변경 |
|------|------|------|
| `lib/uber/deep-link.ts` | Uber | `Coordinates`→`LatLng`로 교체, `.lng`→`.lon` |
| `lib/kakao/directions.ts` | Kakao/Map | **삭제** (대중교통 미지원이라 TMAP `lib/tmap/route-eta.ts`로 대체) |
| `components/map/RouteInfo.tsx` | Kakao/Map | `RouteEta` 표시로 재작성. prop `route`→`eta` |
| `hooks/usePlan.ts` | 공용 | `RouteInfo`→`RouteEta` 타입 교체 |

### 공용 설정 파일 (additive — 충돌 가능성 낮음)

| 파일 | 변경 |
|------|------|
| `package.json` | `"transport-check"` 스크립트 추가 |
| `.env.example` | `TMAP_APP_KEY` 항목 추가 |

### 내 레인 산출물 (남이 안 건드리는 신규)

- `src/lib/tmap/route-eta.ts` (신규)
- `src/app/api/transport/route.ts` (TMAP으로 교체)
- `scripts/transport-check.ts` (신규 — CLI 테스트)

---

## 3. 통합 시 남은 작업 (다른 담당과 협의)

소요시간 로직은 완성·테스트됨. 단, **챗봇 UI 플로우에는 아직 미연결**.

붙이려면 (통합/`page.tsx` 담당 영역):
1. 출발지 좌표 확보 (GPS `useLocation` / 사용자 입력 / 고정값 중 택1)
2. 목적지·시각이 정해지면 `/api/transport` 호출
3. 받은 `RouteEta`를 화면 표시 (`RouteInfoPanel` 마운트 또는 채팅 멘트 `buildSentence`)
