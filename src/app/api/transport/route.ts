import { NextResponse } from "next/server";
import { getDirections } from "@/lib/kakao/directions";

export async function POST(request: Request) {
  try {
    const { origin, destination, mode } = await request.json();

    if (!origin || !destination) {
      return NextResponse.json(
        { error: "origin and destination are required" },
        { status: 400 }
      );
    }

    const route = await getDirections({ origin, destination, mode });

    return NextResponse.json({ route });
  } catch (error) {
    console.error("[api/transport]", error);
    return NextResponse.json(
      { error: "Failed to get directions" },
      { status: 500 }
    );
  }
}
