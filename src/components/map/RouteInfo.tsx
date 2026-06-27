import type { RouteInfo } from "@/types/transport";

interface RouteInfoProps {
  route?: RouteInfo | null;
}

export function RouteInfoPanel({ route }: RouteInfoProps) {
  if (!route) {
    return (
      <p style={{ fontSize: "0.875rem", color: "#9aa0a6" }}>
        경로 정보가 없습니다
      </p>
    );
  }

  return (
    <div style={{ fontSize: "0.875rem" }}>
      <p>소요 시간: 약 {route.durationMinutes}분</p>
      <p>거리: {(route.distanceMeters / 1000).toFixed(1)}km</p>
      <p>교통수단: {route.mode}</p>
    </div>
  );
}
