import type { LatLng, RouteEta } from "@/types/transport";

const BASE = "https://apis.openapi.sk.com";

// 시각 해석 방식: 출발시각 기준 / 도착희망시각 기준
export type TimeMode = "departure" | "arrival";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const appKey = process.env.TMAP_APP_KEY ?? "";
  const res = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      appKey,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`TMAP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

// 1) 대중교통 (현재 기준)
async function getTransitEta(
  origin: LatLng,
  dest: LatLng
): Promise<Pick<RouteEta, "transitMin" | "transitFare">> {
  const data = await postJson<any>(`${BASE}/transit/routes`, {
    startX: String(origin.lon),
    startY: String(origin.lat),
    endX: String(dest.lon),
    endY: String(dest.lat),
    count: 1,
    lang: 0,
    format: "json",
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
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
    `T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}+0900`
  );
}

async function getCarEta(
  origin: LatLng,
  dest: LatLng,
  when: Date,
  timeMode: TimeMode
): Promise<Pick<RouteEta, "carMin" | "carFare" | "taxiFare">> {
  const data = await postJson<any>(
    `${BASE}/tmap/routes/prediction?version=1`,
    {
      routesInfo: {
        departure: {
          name: "start",
          lon: String(origin.lon),
          lat: String(origin.lat),
        },
        destination: {
          name: "end",
          lon: String(dest.lon),
          lat: String(dest.lat),
        },
        // "arrival" = when 시각에 도착하도록 역산, "departure" = when 시각 출발 예측
        predictionType: timeMode,
        predictionTime: toTmapTime(when),
      },
    }
  );
  // 응답은 GeoJSON. 요약값은 출발점(SP) feature의 properties에 담김
  const sp = data?.features?.find(
    (f: any) => f?.properties?.totalTime != null
  );
  if (!sp) return { carMin: null, carFare: null, taxiFare: null };
  const props = sp.properties;
  return {
    carMin: Math.round(props.totalTime / 60),
    carFare: props.totalFare ?? null,
    taxiFare: props.taxiFare ?? null,
  };
}

// 통합 — 두 호출을 병렬로, 하나가 실패해도 나머지는 살림
// timeMode "arrival"이면 자동차는 도착희망시각 기준으로 역산되고,
// 대중교통은 TMAP에 시각 파라미터가 없어 항상 "현재 기준" 추정치입니다.
export async function getRouteEta(
  origin: LatLng,
  dest: LatLng,
  when: Date = new Date(),
  timeMode: TimeMode = "arrival"
): Promise<RouteEta> {
  const [transit, car] = await Promise.allSettled([
    getTransitEta(origin, dest),
    getCarEta(origin, dest, when, timeMode),
  ]);
  if (transit.status === "rejected") {
    console.warn("[tmap] transit 실패:", transit.reason);
  }
  if (car.status === "rejected") {
    console.warn("[tmap] car 실패:", car.reason);
  }
  return {
    ...(transit.status === "fulfilled"
      ? transit.value
      : { transitMin: null, transitFare: null }),
    ...(car.status === "fulfilled"
      ? car.value
      : { carMin: null, carFare: null, taxiFare: null }),
  };
}

// 챗봇 멘트 생성
export function buildSentence(
  eta: RouteEta,
  timeLabel = "해당 시간",
  timeMode: TimeMode = "arrival"
): string {
  const parts: string[] = [];
  if (eta.transitMin != null) parts.push(`대중교통으로는 약 ${eta.transitMin}분`);
  if (eta.carMin != null) parts.push(`자동차로는 약 ${eta.carMin}분`);
  if (parts.length === 0) {
    return "경로를 찾지 못했어요. 출발지와 도착지를 다시 확인해 주세요.";
  }
  return timeMode === "arrival"
    ? `${timeLabel}까지 도착하려면 ${parts.join(", ")}이 걸립니다.`
    : `${timeLabel}에 출발할 경우 ${parts.join(", ")}이 소요됩니다.`;
}
