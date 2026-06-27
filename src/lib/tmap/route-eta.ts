import type {
  LatLng,
  RouteEta,
  RouteGeometry,
  PathPoint,
  TransitSegment,
} from "@/types/transport";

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

function toTmapTime(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
    `T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}+0900`
  );
}

// --- raw 호출 (실패해도 throw하지 않고 null + 사유 로깅) ---

async function fetchTransitRaw(origin: LatLng, dest: LatLng): Promise<any | null> {
  try {
    return await postJson<any>(`${BASE}/transit/routes`, {
      startX: String(origin.lon),
      startY: String(origin.lat),
      endX: String(dest.lon),
      endY: String(dest.lat),
      count: 1,
      lang: 0,
      format: "json",
    });
  } catch (e) {
    console.warn("[tmap] transit 실패:", e);
    return null;
  }
}

async function fetchCarRaw(
  origin: LatLng,
  dest: LatLng,
  when: Date,
  timeMode: TimeMode
): Promise<any | null> {
  try {
    return await postJson<any>(`${BASE}/tmap/routes/prediction?version=1`, {
      routesInfo: {
        departure: { name: "start", lon: String(origin.lon), lat: String(origin.lat) },
        destination: { name: "end", lon: String(dest.lon), lat: String(dest.lat) },
        // "arrival" = when 시각에 도착하도록 역산, "departure" = when 시각 출발 예측
        predictionType: timeMode,
        predictionTime: toTmapTime(when),
      },
    });
  } catch (e) {
    console.warn("[tmap] car 실패:", e);
    return null;
  }
}

// --- ETA 파싱 ---

function parseTransitEta(raw: any): Pick<RouteEta, "transitMin" | "transitFare"> {
  const itin = raw?.metaData?.plan?.itineraries?.[0];
  if (!itin) return { transitMin: null, transitFare: null };
  return {
    transitMin: Math.round(itin.totalTime / 60),
    transitFare: itin.fare?.regular?.totalFare ?? null,
  };
}

function parseCarEta(raw: any): Pick<RouteEta, "carMin" | "carFare" | "taxiFare"> {
  // 요약값은 출발점(SP) feature의 properties에 담김
  const sp = raw?.features?.find((f: any) => f?.properties?.totalTime != null);
  if (!sp) return { carMin: null, carFare: null, taxiFare: null };
  const props = sp.properties;
  return {
    carMin: Math.round(props.totalTime / 60),
    carFare: props.totalFare ?? null,
    taxiFare: props.taxiFare ?? null,
  };
}

// --- 경로(polyline) 파싱 ---

// 자동차: GeoJSON LineString feature들을 순서대로 이어붙임
function parseCarPath(raw: any): PathPoint[] {
  const pts: PathPoint[] = [];
  for (const f of raw?.features ?? []) {
    if (f?.geometry?.type === "LineString") {
      for (const [lon, lat] of f.geometry.coordinates) {
        pts.push({ lat, lng: lon });
      }
    }
  }
  return pts;
}

// "lon,lat lon,lat ..." 형태 문자열 → PathPoint[]
function parseLineString(s: unknown): PathPoint[] {
  if (!s) return [];
  return String(s)
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [lon, lat] = pair.split(",").map(Number);
      return { lat, lng: lon };
    })
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

// 대중교통: 구간(leg)별 geometry를 mode와 함께 추출
function parseTransitPath(raw: any): TransitSegment[] {
  const legs = raw?.metaData?.plan?.itineraries?.[0]?.legs;
  if (!Array.isArray(legs)) return [];
  const segments: TransitSegment[] = [];
  for (const leg of legs) {
    let points: PathPoint[] = [];
    if (leg?.passShape?.linestring) {
      points = parseLineString(leg.passShape.linestring);
    } else if (Array.isArray(leg?.steps)) {
      // 도보 구간은 steps[].linestring에 좌표가 나뉘어 있음
      for (const step of leg.steps) {
        points.push(...parseLineString(step?.linestring));
      }
    }
    if (points.length > 0) {
      segments.push({ mode: leg?.mode ?? "UNKNOWN", points });
    }
  }
  return segments;
}

// 통합 — TMAP 두 엔드포인트를 각각 한 번씩만 호출해 ETA(+선택적으로 경로)를 반환.
// timeMode "arrival"이면 자동차는 도착희망시각 기준으로 역산되고,
// 대중교통은 TMAP에 시각 파라미터가 없어 항상 "현재 기준" 추정치입니다.
export async function getRoute(
  origin: LatLng,
  dest: LatLng,
  when: Date = new Date(),
  timeMode: TimeMode = "arrival",
  opts: { includePath?: boolean } = {}
): Promise<{ eta: RouteEta; geometry?: RouteGeometry }> {
  const [transitRaw, carRaw] = await Promise.all([
    fetchTransitRaw(origin, dest),
    fetchCarRaw(origin, dest, when, timeMode),
  ]);

  const eta: RouteEta = { ...parseTransitEta(transitRaw), ...parseCarEta(carRaw) };
  if (!opts.includePath) return { eta };

  const geometry: RouteGeometry = {
    carPath: parseCarPath(carRaw),
    transitPath: parseTransitPath(transitRaw),
  };
  return { eta, geometry };
}

export async function getRouteEta(
  origin: LatLng,
  dest: LatLng,
  when: Date = new Date(),
  timeMode: TimeMode = "arrival"
): Promise<RouteEta> {
  return (await getRoute(origin, dest, when, timeMode)).eta;
}

export async function getRoutePath(
  origin: LatLng,
  dest: LatLng,
  when: Date = new Date(),
  timeMode: TimeMode = "arrival"
): Promise<RouteGeometry> {
  const { geometry } = await getRoute(origin, dest, when, timeMode, {
    includePath: true,
  });
  return geometry ?? { carPath: [], transitPath: [] };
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
