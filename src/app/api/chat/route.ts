import { NextResponse } from "next/server";
import { generateChatReply } from "@/lib/llm/chat";
import { extractPlanFromMessages } from "@/lib/llm/extract-plan";
import type { ChatMessageInput } from "@/lib/llm/messages";

function isChatMessage(value: unknown): value is ChatMessageInput {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return (
    (message.role === "user" ||
      message.role === "assistant" ||
      message.role === "system") &&
    typeof message.content === "string"
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { messages } = body;

    if (!Array.isArray(messages) || !messages.every(isChatMessage)) {
      return NextResponse.json(
        { error: "messages array is required" },
        { status: 400 }
      );
    }

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        {
          error:
            "OPENAI_API_KEY is not configured. Copy .env.example to .env.local and add your key.",
        },
        { status: 503 }
      );
    }

    const [reply, plan] = await Promise.all([
      generateChatReply(messages),
      extractPlanFromMessages(messages),
    ]);

    return NextResponse.json({ reply, plan });
  } catch (error) {
    console.error("[api/chat]", error);
    return NextResponse.json(
      { error: "Failed to process chat" },
      { status: 500 }
    );
  }
}
