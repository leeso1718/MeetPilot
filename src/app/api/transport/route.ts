import { NextResponse } from "next/server";
import { getRouteEta } from "@/lib/tmap/route-eta";

export async function POST(request: Request) {
  try {
    const { origin, dest, arriveBy, departAt } = await request.json();

    if (!origin || !dest) {
      return NextResponse.json(
        { error: "origin and dest are required" },
        { status: 400 }
      );
    }

    // arriveBy(도착 희망 시각)가 있으면 도착 기준, 아니면 출발 기준
    const eta = arriveBy
      ? await getRouteEta(origin, dest, new Date(arriveBy), "arrival")
      : await getRouteEta(
          origin,
          dest,
          departAt ? new Date(departAt) : new Date(),
          "departure"
        );

    return NextResponse.json(eta);
  } catch (error) {
    console.error("[api/transport]", error);
    return NextResponse.json(
      { error: "Failed to get route eta" },
      { status: 500 }
    );
  }
}
