export interface LatLng {
  lon: number; // 경도 (TMAP startX/endX)
  lat: number; // 위도 (TMAP startY/endY)
}

export interface RouteEta {
  transitMin: number | null; // 대중교통 소요(분)
  transitFare: number | null; // 대중교통 요금(원)
  carMin: number | null; // 자동차 소요(분)
  carFare: number | null; // 통행료(원)
  taxiFare: number | null; // 예상 택시요금(원)
}
