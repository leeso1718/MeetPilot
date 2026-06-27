import type { MeetingPlan } from "@/types/plan";
import { getOpenAIClient } from "./client";
import { type ChatMessageInput, toOpenAIMessages } from "./messages";
import { normalizePlan } from "./normalize-plan";
import { buildPlanExtractionPrompt } from "./prompts";

const EXTRACTION_MODEL = process.env.OPENAI_EXTRACTION_MODEL ?? "gpt-4o-mini";

export async function extractPlanFromMessages(
  messages: ChatMessageInput[]
): Promise<Partial<MeetingPlan>> {
  if (messages.length === 0) {
    return { status: "collecting", participants: { count: 0 } };
  }

  const client = getOpenAIClient();
  const today = new Date().toISOString().slice(0, 10);

  const response = await client.chat.completions.create({
    model: EXTRACTION_MODEL,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: buildPlanExtractionPrompt(today) },
      ...toOpenAIMessages(messages),
    ],
    temperature: 0,
    max_tokens: 400,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    return { status: "collecting", participants: { count: 0 } };
  }

  try {
    return normalizePlan(JSON.parse(content));
  } catch {
    return { status: "collecting", participants: { count: 0 } };
  }
}
