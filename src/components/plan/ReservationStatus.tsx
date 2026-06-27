import type { ReservationStatus } from "@/types/restaurant";

interface ReservationStatusProps {
  status?: ReservationStatus | null;
}

export function ReservationStatusBadge({ status }: ReservationStatusProps) {
  if (!status) {
    return (
      <span style={{ fontSize: "0.8125rem", color: "#9aa0a6" }}>
        예약 확인 대기
      </span>
    );
  }

  const color = status.available ? "#34d399" : "#f87171";

  return (
    <span style={{ fontSize: "0.8125rem", color, fontWeight: 600 }}>
      {status.available ? "예약 가능" : "예약 불가"}
      {status.message ? ` · ${status.message}` : ""}
    </span>
  );
}
