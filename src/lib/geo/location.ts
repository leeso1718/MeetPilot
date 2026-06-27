interface ReverseGeocodeParams {
  lat: number;
  lng: number;
}

export async function reverseGeocode({
  lat,
  lng,
}: ReverseGeocodeParams): Promise<{ address: string; lat: number; lng: number }> {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    return { address: `${lat}, ${lng}`, lat, lng };
  }

  const response = await fetch(
    `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${lng}&y=${lat}`,
    {
      headers: { Authorization: `KakaoAK ${apiKey}` },
    }
  );

  if (!response.ok) {
    throw new Error(`Kakao reverse geocode failed: ${response.status}`);
  }

  const data = await response.json();
  const doc = data.documents?.[0];
  const address =
    doc?.road_address?.address_name ??
    doc?.address?.address_name ??
    `${lat}, ${lng}`;

  return { address, lat, lng };
}

export function getCurrentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not supported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
    });
  });
}
