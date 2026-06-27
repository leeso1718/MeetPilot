import type { MeetingPlan } from "@/types/plan";

interface PlanSummaryProps {
  plan: Partial<MeetingPlan>;
}

export function PlanSummary({ plan }: PlanSummaryProps) {
  return (
    <div
      style={{
        padding: "0.875rem 1rem",
        borderRadius: "0.5rem",
        background: "#1a1d24",
        border: "1px solid #2a2d35",
        fontSize: "0.875rem",
      }}
    >
      <p style={{ fontWeight: 600, marginBottom: "0.5rem" }}>수집된 모임 정보</p>
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "0.25rem", color: "#9aa0a6" }}>
        <li>언제: {plan.when ? `${plan.when.date} ${plan.when.time}` : "미정"}</li>
        <li>어디서: {plan.where?.name ?? plan.where?.address ?? "미정"}</li>
        <li>인원: {plan.participants?.count ? `${plan.participants.count}명` : "미정"}</li>
        <li>상태: {plan.status ?? "collecting"}</li>
      </ul>
    </div>
  );
}
