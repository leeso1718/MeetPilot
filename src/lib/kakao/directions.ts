import type { Coordinates, RouteInfo } from "@/types/transport";

interface GetDirectionsParams {
  origin: Coordinates;
  destination: Coordinates;
  mode?: RouteInfo["mode"];
}

export async function getDirections({
  origin,
  destination,
  mode = "car",
}: GetDirectionsParams): Promise<RouteInfo | null> {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    console.warn("[kakao/directions] KAKAO_REST_API_KEY is not set");
    return null;
  }

  const endpoint =
    mode === "walk"
      ? "https://apis-navi.kakaomobility.com/v1/walking/directions"
      : "https://apis-navi.kakaomobility.com/v1/directions";

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `KakaoAK ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      origin: `${origin.lng},${origin.lat}`,
      destination: `${destination.lng},${destination.lat}`,
    }),
  });

  if (!response.ok) {
    throw new Error(`Kakao directions failed: ${response.status}`);
  }

  const data = await response.json();
  const summary = data.routes?.[0]?.summary;

  if (!summary) return null;

  return {
    origin,
    destination,
    durationMinutes: Math.ceil(summary.duration / 60),
    distanceMeters: summary.distance,
    mode,
  };
}
