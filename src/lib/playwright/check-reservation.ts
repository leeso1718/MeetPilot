import type { ReservationStatus } from "@/types/restaurant";

interface CheckReservationParams {
  reservationUrl: string;
  restaurantId?: string;
}

export async function checkReservation({
  reservationUrl,
  restaurantId,
}: CheckReservationParams): Promise<ReservationStatus> {
  // TODO: Playwright로 예약 페이지 접근 후 가능 여부 확인
  void reservationUrl;

  return {
    restaurantId: restaurantId ?? "unknown",
    available: false,
    message: "Playwright 연동 예정",
    checkedAt: new Date().toISOString(),
  };
}
