"use client";

import { useState } from "react";
import { useChat } from "@/hooks/useChat";
import { MessageBubble } from "./MessageBubble";
import { PlanSummary } from "./PlanSummary";

export function ChatPanel() {
  const { messages, plan, isLoading, sendMessage } = useChat();
  const [input, setInput] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    const text = input.trim();
    setInput("");
    await sendMessage(text);
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
      }}
    >
      <header
        style={{
          padding: "1rem 1.25rem",
          borderBottom: "1px solid #2a2d35",
        }}
      >
        <h1 style={{ fontSize: "1.125rem", fontWeight: 600 }}>MeetPilot</h1>
        <p style={{ fontSize: "0.875rem", color: "#9aa0a6", marginTop: "0.25rem" }}>
          모임 계획부터 예약, 이동까지
        </p>
      </header>

      {plan && (
        <div style={{ padding: "0.75rem 1.25rem" }}>
          <PlanSummary plan={plan} />
        </div>
      )}

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "1rem 1.25rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.75rem",
        }}
      >
        {messages.length === 0 && (
          <p style={{ color: "#9aa0a6", fontSize: "0.875rem" }}>
            예: &quot;내일 저녁 7시 강남에서 친구 4명이랑 고기 먹고 싶어&quot;
          </p>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        style={{
          padding: "1rem 1.25rem",
          borderTop: "1px solid #2a2d35",
          display: "flex",
          gap: "0.5rem",
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="모임 정보를 알려주세요..."
          disabled={isLoading}
          style={{
            flex: 1,
            padding: "0.75rem 1rem",
            borderRadius: "0.5rem",
            border: "1px solid #2a2d35",
            background: "#1a1d24",
            color: "#e8eaed",
          }}
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          style={{
            padding: "0.75rem 1.25rem",
            borderRadius: "0.5rem",
            border: "none",
            background: "#4f8cff",
            color: "#fff",
            opacity: isLoading || !input.trim() ? 0.5 : 1,
          }}
        >
          전송
        </button>
      </form>
    </div>
  );
}
