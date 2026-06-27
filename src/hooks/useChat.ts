"use client";

import { useCallback, useState } from "react";
import type { ChatMessage } from "@/types/chat";
import type { MeetingPlan } from "@/types/plan";

function createMessage(role: ChatMessage["role"], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [plan, setPlan] = useState<Partial<MeetingPlan> | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const sendMessage = useCallback(async (content: string) => {
    const userMessage = createMessage("user", content);
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content: text }) => ({
            role,
            content: text,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error("Chat request failed");
      }

      const data = await response.json();
      setPlan(data.plan ?? null);
      setMessages((prev) => [
        ...prev,
        createMessage("assistant", data.reply ?? "응답을 생성하지 못했어요."),
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        createMessage("assistant", "오류가 발생했어요. 다시 시도해주세요."),
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [messages]);

  return { messages, plan, isLoading, sendMessage };
}
