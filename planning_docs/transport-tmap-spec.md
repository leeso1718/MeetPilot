# 소요시간 안내 기능 — TMAP 연동 명세

> 담당: transport 모듈 / 작성 목적: 기능 정의 · provider 변경(Kakao → TMAP) 사유 · repo 반영 방법 공유

---

## 1. 추가하려는 기능

사용자가 모임 장소(추천된 식당)와 **도착 희망 시각**을 정하면, 챗봇이 출발지 → 목적지까지의 예상 소요시간을 교통수단별로 안내합니다.

출력 예시:

> "19시에 출발할 경우 대중교통으로는 약 32분, 자동차로는 약 21분이 소요됩니다."

- 입력: 출발 좌표, 목적지 좌표, 출발 희망 시각
- 출력: 대중교통 소요시간/요금, 자동차 소요시간/통행료, 예상 택시요금
- 위치: 전체 플로우에서 **"장소 추천 → (소요시간 안내) → 예약"** 사이 단계

---

## 2. 기존 계획과 달라진 점 — 왜 TMAP인가

### 기존 계획
`lib/kakao/directions.ts` 에서 Kakao로 경로/소요시간을 받는 것으로 설계되어 있었습니다.

### 문제
**Kakao는 대중교통 소요시간을 개발자 API로 제공하지 않습니다.**

- Kakao 모빌리티 길찾기 API는 자동차/도보 중심이며, 대중교통 경로탐색 API는 외부에 공개하지 않습니다.
- Kakao 지도가 제공하는 대중교통 기능은 "카카오맵으로 보내는 길찾기 URL(딥링크)" 생성 수준이라, 소요시간을 **숫자 데이터(JSON)로 받아올 수 없습니다.** 챗봇이 "대중교통 nn분"이라고 말하려면 숫자가 필요한데 이게 안 됩니다.

### 결정: TMAP(SK Open API)으로 전환
TMAP은 **자동차 + 대중교통 + 보행자**를 모두 단일 provider, 단일 appKey로 처리할 수 있습니다.

| 항목 | Kakao | TMAP |
|------|-------|------|
| 자동차 소요시간 | 가능 | 가능 |
| 자동차 **미래 출발시각 예측** | 가능(미래운행정보) | 가능(타임머신) |
| **대중교통 소요시간(JSON)** | **불가** | **가능** |
| 보행자 | 일부 | 가능 |
| 통합(단일 키) | — | 자동차+대중교통 동시 |

> 장소 **검색**(`lib/kakao/local.ts`)과 지도 **표시**(`KakaoMap.tsx`)는 Kakao를 그대로 유지합니다. 바뀌는 것은 **경로 소요시간 계산 엔진**뿐입니다.

### 알아둘 제약 (멘트 설계에 영향)
- **자동차**: 출발 시각을 실제로 반영한 예측이 됩니다(타임머신, `predictionType: departure`).
- **대중교통**: TMAP 대중교통 API는 출발시각 파라미터가 없어 **"현재 기준" 추정치**입니다. 다만 버스·지하철은 시간표 기반이라 시간대별 변동이 자동차보다 작아 데모상 근사치로 사용해도 무방합니다.
- 따라서 시간 민감한 안내는 자동차 쪽에서 하고, 대중교통은 "약 nn분 예상" 정도로 표현하는 것을 권장합니다.

---

## 3. 사용하는 TMAP API

공통: `https://apis.openapi.sk.com`, 헤더에 `appKey` 필요(SK Open API 발급). 좌표는 **X=경도(lon), Y=위도(lat)** 순서입니다.

### (1) 대중교통 — 현재 기준
- `POST /transit/routes`
- Body: `{ startX, startY, endX, endY, count, lang, format }`
- 응답: `metaData.plan.itineraries[].totalTime`(초), `...fare.regular.totalFare`(원)

### (2) 자동차(타임머신) — 미래 출발시각 예측
- `POST /tmap/routes/prediction?version=1`
- Body: `{ routesInfo: { departure, destination, predictionType:"departure", predictionTime } }`
- `predictionTime`: ISO-8601 + KST 오프셋, 형식 `YYYY-MM-DDTHH:mm:ss+0900` (콜론 없는 `+0900`)
- 응답: GeoJSON. 요약값(`totalTime`초, `totalFare`, `taxiFare`)은 **출발점(SP) feature의 properties**에 담겨 옵니다.

---

## 4. Repo 구조 변경

### Before
```
src/lib/
  kakao/
    local.ts          # 장소 검색 (유지)
    directions.ts     # 경로/소요시간  ← 대중교통 불가, 제거 대상
```

### After
```
src/lib/
  kakao/
    local.ts          # 장소 검색 (그대로 유지)
  tmap/               # ➕ 신규
    route-eta.ts      # TMAP 호출 엔진 (대중교통 + 타임머신 자동차)
```

### 변경 요약
| 작업 | 대상 | 내용 |
|------|------|------|
| 이동/교체 | `lib/kakao/directions.ts` → `lib/tmap/route-eta.ts` | 소요시간 로직을 TMAP 기반으로 재작성. 기존 파일 제거 |
| 신규 | `lib/tmap/route-eta.ts` | 실제 ETA 엔진 (아래 코드) |
| 타입 정의 | `types/transport.ts` | `RouteEta`, `LatLng` 추가 |
| 래퍼 유지 | `api/transport/route.ts` | 위치 그대로, import만 TMAP으로 교체 |
| 표시 유지 | `components/map/RouteInfo.tsx` | 자리 그대로 활용 |
| 환경변수 | `.env.example` | `TMAP_APP_KEY` 추가 |

> `api/transport/route.ts`, `RouteInfo.tsx`, `types/transport.ts` 는 **자리가 이미 있으므로** 새로 만들지 않습니다. provider만 갈아끼우는 작업입니다.

---

## 5. 코드

### `src/types/transport.ts`
```ts
export interface LatLng {
  lon: number; // 경도 (TMAP startX/endX)
  lat: number; // 위도 (TMAP startY/endY)
}

export interface RouteEta {
  transitMin: number | null;   // 대중교통 소요(분)
  transitFare: number | null;  // 대중교통 요금(원)
  carMin: number | null;       // 자동차 소요(분)
  carFare: number | null;      // 통행료(원)
  taxiFare: number | null;     // 예상 택시요금(원)
}
```

### `src/lib/tmap/route-eta.ts`
```ts
import type { LatLng, RouteEta } from '@/types/transport';

const APP_KEY = process.env.TMAP_APP_KEY!;
const BASE = 'https://apis.openapi.sk.com';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      appKey: APP_KEY,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`TMAP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

// 1) 대중교통 (현재 기준)
async function getTransitEta(origin: LatLng, dest: LatLng) {
  const data = await postJson<any>(`${BASE}/transit/routes`, {
    startX: String(origin.lon),
    startY: String(origin.lat),
    endX: String(dest.lon),
    endY: String(dest.lat),
    count: 1,
    lang: 0,
    format: 'json',
  });
  const itin = data?.metaData?.plan?.itineraries?.[0];
  if (!itin) return { transitMin: null, transitFare: null };
  return {
    transitMin: Math.round(itin.totalTime / 60),
    transitFare: itin.fare?.regular?.totalFare ?? null,
  };
}

// 2) 자동차 (타임머신 = 미래 출발시각 예측)
function toTmapTime(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
    `T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}+0900`
  );
}

async function getCarEta(origin: LatLng, dest: LatLng, departAt: Date) {
  const data = await postJson<any>(`${BASE}/tmap/routes/prediction?version=1`, {
    routesInfo: {
      departure: { name: 'start', lon: String(origin.lon), lat: String(origin.lat) },
      destination: { name: 'end', lon: String(dest.lon), lat: String(dest.lat) },
      predictionType: 'departure',
      predictionTime: toTmapTime(departAt),
    },
  });
  // 응답은 GeoJSON. 요약값은 출발점(SP) feature의 properties에 담김
  const sp = data?.features?.find((f: any) => f?.properties?.totalTime != null);
  if (!sp) return { carMin: null, carFare: null, taxiFare: null };
  const props = sp.properties;
  return {
    carMin: Math.round(props.totalTime / 60),
    carFare: props.totalFare ?? null,
    taxiFare: props.taxiFare ?? null,
  };
}

// 통합 — 두 호출을 병렬로, 하나가 실패해도 나머지는 살림
export async function getRouteEta(
  origin: LatLng,
  dest: LatLng,
  departAt: Date = new Date()
): Promise<RouteEta> {
  const [transit, car] = await Promise.allSettled([
    getTransitEta(origin, dest),
    getCarEta(origin, dest, departAt),
  ]);
  return {
    ...(transit.status === 'fulfilled'
      ? transit.value
      : { transitMin: null, transitFare: null }),
    ...(car.status === 'fulfilled'
      ? car.value
      : { carMin: null, carFare: null, taxiFare: null }),
  };
}

// 챗봇 멘트 생성
export function buildSentence(eta: RouteEta, timeLabel = '해당 시간'): string {
  const parts: string[] = [];
  if (eta.transitMin != null) parts.push(`대중교통으로는 약 ${eta.transitMin}분`);
  if (eta.carMin != null) parts.push(`자동차로는 약 ${eta.carMin}분`);
  if (parts.length === 0) return '경로를 찾지 못했어요. 출발지와 도착지를 다시 확인해 주세요.';
  return `${timeLabel}에 출발할 경우 ${parts.join(', ')}이 소요됩니다.`;
}
```

### `src/app/api/transport/route.ts`
```ts
import { NextRequest } from 'next/server';
import { getRouteEta } from '@/lib/tmap/route-eta';

export async function POST(req: NextRequest) {
  const { origin, dest, departAt } = await req.json();
  const eta = await getRouteEta(
    origin,
    dest,
    departAt ? new Date(departAt) : new Date()
  );
  return Response.json(eta);
}
```

### `.env.example` 추가
```
TMAP_APP_KEY=발급받은_SK_OpenAPI_appKey
```

---

## 6. 데이터 흐름

```
RouteInfo.tsx
  → fetch('/api/transport', { origin, dest, departAt })
    → api/transport/route.ts            (얇은 래퍼)
      → lib/tmap/route-eta.ts           (getRouteEta — 실제 TMAP 호출)
        → RouteEta 반환 (types/transport.ts)
```

권장: ETA 결과를 `MeetingPlan`(types/plan.ts)에 `transport?: RouteEta` 필드로 묶으면,
plan 카드에서 식당 + 소요시간 + 예약 상태가 하나의 객체로 정리됩니다.

---

## 7. 체크리스트

- [ ] SK Open API 회원가입 → **대중교통 / 경로안내 두 상품 모두 구독** (한쪽만 구독 시 다른 호출에서 권한 에러)
- [ ] `TMAP_APP_KEY` 발급 후 `.env`에 설정, `.env.example`에도 반영
- [ ] 좌표 매핑 확인: Kakao Local 결과 `{x, y}` → TMAP `{lon: x, lat: y}` (X=경도 주의)
- [ ] `lib/kakao/directions.ts` 제거, `lib/tmap/route-eta.ts`로 대체
- [ ] 멘트: 대중교통은 "현재 기준 근사", 자동차는 출발시각 반영됨을 인지
- [ ] (배포 시) 이 기능은 외부 브라우저 불필요 — 일반 API route로 동작, 서버리스 배포 가능
