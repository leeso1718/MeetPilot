import { NextResponse } from "next/server";
import { reverseGeocode } from "@/lib/geo/location";

export async function POST(request: Request) {
  try {
    const { lat, lng } = await request.json();

    if (typeof lat !== "number" || typeof lng !== "number") {
      return NextResponse.json(
        { error: "lat and lng are required" },
        { status: 400 }
      );
    }

    const location = await reverseGeocode({ lat, lng });

    return NextResponse.json({ location });
  } catch (error) {
    console.error("[api/location]", error);
    return NextResponse.json(
      { error: "Failed to resolve location" },
      { status: 500 }
    );
  }
}
