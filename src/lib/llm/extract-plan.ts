import type { MeetingPlan } from "@/types/plan";

interface MessageInput {
  role: string;
  content: string;
}

export async function extractPlanFromMessages(
  messages: MessageInput[]
): Promise<Partial<MeetingPlan>> {
  // TODO: call OpenAI to extract structured plan from conversation
  void messages;

  return {
    status: "collecting",
    participants: { count: 0 },
  };
}
