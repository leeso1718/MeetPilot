import type { RouteEta } from "@/types/transport";

interface RouteInfoProps {
  eta?: RouteEta | null;
}

function formatFare(fare: number | null): string {
  if (fare == null) return "";
  return ` · ${fare.toLocaleString("ko-KR")}원`;
}

export function RouteInfoPanel({ eta }: RouteInfoProps) {
  if (!eta) {
    return (
      <p style={{ fontSize: "0.875rem", color: "#9aa0a6" }}>
        경로 정보가 없습니다
      </p>
    );
  }

  const hasTransit = eta.transitMin != null;
  const hasCar = eta.carMin != null;

  if (!hasTransit && !hasCar) {
    return (
      <p style={{ fontSize: "0.875rem", color: "#9aa0a6" }}>
        경로를 찾지 못했습니다
      </p>
    );
  }

  return (
    <div style={{ fontSize: "0.875rem" }}>
      {hasTransit && (
        <p>
          대중교통: 약 {eta.transitMin}분{formatFare(eta.transitFare)}
        </p>
      )}
      {hasCar && (
        <p>
          자동차: 약 {eta.carMin}분{formatFare(eta.carFare)}
        </p>
      )}
      {eta.taxiFare != null && (
        <p>예상 택시요금: {eta.taxiFare.toLocaleString("ko-KR")}원</p>
      )}
    </div>
  );
}
