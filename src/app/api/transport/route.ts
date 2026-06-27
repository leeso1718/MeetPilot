import { NextResponse } from "next/server";
import { getRoute } from "@/lib/tmap/route-eta";

export async function POST(request: Request) {
  try {
    const { origin, dest, arriveBy, departAt, includePath } =
      await request.json();

    if (!origin || !dest) {
      return NextResponse.json(
        { error: "origin and dest are required" },
        { status: 400 }
      );
    }

    // arriveBy(도착 희망 시각)가 있으면 도착 기준, 아니면 출발 기준
    const when = arriveBy
      ? new Date(arriveBy)
      : departAt
        ? new Date(departAt)
        : new Date();
    const timeMode = arriveBy ? "arrival" : "departure";

    const { eta, geometry } = await getRoute(origin, dest, when, timeMode, {
      includePath: !!includePath,
    });

    // includePath면 경로(carPath/transitPath)를 ETA와 함께 평면으로 반환
    return NextResponse.json(includePath ? { ...eta, ...geometry } : eta);
  } catch (error) {
    console.error("[api/transport]", error);
    return NextResponse.json(
      { error: "Failed to get route eta" },
      { status: 500 }
    );
  }
}
