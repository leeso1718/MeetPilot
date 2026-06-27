import { NextResponse } from "next/server";
import type { MeetingPlan } from "@/types/plan";

export async function POST(request: Request) {
  try {
    const plan: MeetingPlan = await request.json();

    if (!plan.when?.date || !plan.when?.time) {
      return NextResponse.json(
        { error: "when.date and when.time are required" },
        { status: 400 }
      );
    }

    // TODO: orchestrate restaurants → reservation → transport → ride
    return NextResponse.json({
      plan: { ...plan, status: "searching" as const },
      steps: ["restaurants", "reservation", "transport", "ride"],
    });
  } catch (error) {
    console.error("[api/plan]", error);
    return NextResponse.json(
      { error: "Failed to create plan" },
      { status: 500 }
    );
  }
}
