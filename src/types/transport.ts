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

// 지도 표시용 좌표 (Kakao LatLng 순서: lat, lng)
export interface PathPoint {
  lat: number;
  lng: number;
}

// 대중교통 구간 (mode별로 색 구분 가능: WALK/BUS/SUBWAY 등)
export interface TransitSegment {
  mode: string;
  points: PathPoint[];
}

export interface RouteGeometry {
  carPath: PathPoint[]; // 자동차 경로 (단일 라인)
  transitPath: TransitSegment[]; // 대중교통 구간별 경로
}
