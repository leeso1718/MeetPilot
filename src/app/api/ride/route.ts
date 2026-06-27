import { NextResponse } from "next/server";
import { buildUberDeepLink } from "@/lib/uber/deep-link";

export async function POST(request: Request) {
  try {
    const { pickup, dropoff } = await request.json();

    if (!pickup || !dropoff) {
      return NextResponse.json(
        { error: "pickup and dropoff are required" },
        { status: 400 }
      );
    }

    const deepLink = buildUberDeepLink({ pickup, dropoff });

    return NextResponse.json({ deepLink });
  } catch (error) {
    console.error("[api/ride]", error);
    return NextResponse.json(
      { error: "Failed to generate ride link" },
      { status: 500 }
    );
  }
}
