import type { ChatMessage } from "@/types/chat";

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";

  return (
    <div
      style={{
        alignSelf: isUser ? "flex-end" : "flex-start",
        maxWidth: "80%",
        padding: "0.75rem 1rem",
        borderRadius: "0.75rem",
        background: isUser ? "#4f8cff" : "#1a1d24",
        fontSize: "0.9375rem",
        lineHeight: 1.5,
      }}
    >
      {message.content}
    </div>
  );
}
