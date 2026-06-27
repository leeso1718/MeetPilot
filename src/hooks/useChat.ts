"use client";

import { useCallback, useState } from "react";
import type { ChatMessage } from "@/types/chat";
import type { MeetingPlan } from "@/types/plan";

const WELCOME_MESSAGE =
  "안녕! MeetPilot이야. 언제, 어디서, 누구랑 만날지만 알려주면 장소부터 예약, 이동까지 같이 짜볼게.";

function createMessage(role: ChatMessage["role"], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    createMessage("assistant", WELCOME_MESSAGE),
  ]);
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

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Chat request failed");
      }

      setPlan(data.plan ?? null);
      setMessages((prev) => [
        ...prev,
        createMessage("assistant", data.reply ?? "응답을 생성하지 못했어요."),
      ]);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "오류가 발생했어요. 다시 시도해주세요.";
      setMessages((prev) => [...prev, createMessage("assistant", message)]);
    } finally {
      setIsLoading(false);
    }
  }, [messages]);

  return { messages, plan, isLoading, sendMessage };
}
