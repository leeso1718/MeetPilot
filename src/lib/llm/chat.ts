import { getOpenAIClient } from "./client";
import { type ChatMessageInput, toOpenAIMessages } from "./messages";
import { SYSTEM_PROMPT } from "./prompts";

const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL ?? "gpt-4o-mini";

export async function generateChatReply(
  messages: ChatMessageInput[]
): Promise<string> {
  const client = getOpenAIClient();

  const response = await client.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      ...toOpenAIMessages(messages),
    ],
    temperature: 0.7,
    max_tokens: 500,
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "응답을 생성하지 못했어요."
  );
}
