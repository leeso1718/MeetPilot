import { NextResponse } from "next/server";
import { checkReservation } from "@/lib/playwright/check-reservation";

export async function POST(request: Request) {
  try {
    const { reservationUrl, restaurantId } = await request.json();

    if (!reservationUrl) {
      return NextResponse.json(
        { error: "reservationUrl is required" },
        { status: 400 }
      );
    }

    const status = await checkReservation({ reservationUrl, restaurantId });

    return NextResponse.json({ status });
  } catch (error) {
    console.error("[api/reservation]", error);
    return NextResponse.json(
      { error: "Failed to check reservation" },
      { status: 500 }
    );
  }
}
