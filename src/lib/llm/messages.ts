export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

export function toOpenAIMessages(messages: ChatMessageInput[]) {
  return messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role as "user" | "assistant",
      content: message.content,
    }));
}
