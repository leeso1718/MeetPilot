import { NextResponse } from "next/server";
import { extractPlanFromMessages } from "@/lib/llm/extract-plan";
import { SYSTEM_PROMPT } from "@/lib/llm/prompts";

export async function POST(request: Request) {
  try {
    const { messages } = await request.json();

    if (!Array.isArray(messages)) {
      return NextResponse.json(
        { error: "messages array is required" },
        { status: 400 }
      );
    }

    // TODO: OpenAI streaming response via Vercel AI SDK
    const plan = await extractPlanFromMessages(messages);

    return NextResponse.json({
      systemPrompt: SYSTEM_PROMPT,
      plan,
      reply: "모임 정보를 확인했어요. 맛집을 찾아볼게요!",
    });
  } catch (error) {
    console.error("[api/chat]", error);
    return NextResponse.json(
      { error: "Failed to process chat" },
      { status: 500 }
    );
  }
}
