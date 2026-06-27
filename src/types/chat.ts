import type { MeetingPlan } from "./plan";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
}

export interface ChatSession {
  id: string;
  messages: ChatMessage[];
  plan?: Partial<MeetingPlan>;
}
