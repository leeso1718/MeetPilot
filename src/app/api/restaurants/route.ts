import { NextResponse } from "next/server";
import { searchRestaurants } from "@/lib/kakao/local";

export async function POST(request: Request) {
  try {
    const { query, lat, lng } = await request.json();

    if (!query) {
      return NextResponse.json({ error: "query is required" }, { status: 400 });
    }

    const restaurants = await searchRestaurants({ query, lat, lng });

    return NextResponse.json({ restaurants });
  } catch (error) {
    console.error("[api/restaurants]", error);
    return NextResponse.json(
      { error: "Failed to search restaurants" },
      { status: 500 }
    );
  }
}
