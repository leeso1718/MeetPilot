export interface Coordinates {
  lat: number;
  lng: number;
}

export interface RouteInfo {
  origin: Coordinates;
  destination: Coordinates;
  durationMinutes: number;
  distanceMeters: number;
  mode: "car" | "transit" | "walk";
}
