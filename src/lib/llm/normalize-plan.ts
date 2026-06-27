import type { MeetingPlan } from "@/types/plan";

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function normalizePlan(raw: unknown): Partial<MeetingPlan> {
  const data =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const whenRaw =
    data.when && typeof data.when === "object"
      ? (data.when as Record<string, unknown>)
      : null;
  const whereRaw =
    data.where && typeof data.where === "object"
      ? (data.where as Record<string, unknown>)
      : null;
  const participantsRaw =
    data.participants && typeof data.participants === "object"
      ? (data.participants as Record<string, unknown>)
      : null;

  const plan: Partial<MeetingPlan> = {
    participants: {
      count: readNumber(participantsRaw?.count) ?? 0,
    },
    status: "collecting",
  };

  const date = readString(whenRaw?.date);
  const time = readString(whenRaw?.time);
  if (date && time) {
    plan.when = { date, time };
  }

  const placeName = readString(whereRaw?.name);
  const address = readString(whereRaw?.address);
  if (placeName || address) {
    plan.where = {
      name: placeName ?? "",
      address: address ?? "",
      lat: readNumber(whereRaw?.lat) ?? 0,
      lng: readNumber(whereRaw?.lng) ?? 0,
    };
  }

  const preferences = participantsRaw?.preferences;
  if (Array.isArray(preferences)) {
    const parsed = preferences
      .map((item) => readString(item))
      .filter((item): item is string => Boolean(item));
    if (parsed.length > 0) {
      plan.participants!.preferences = parsed;
    }
  }

  const status = readString(data.status);
  if (
    status === "collecting" ||
    status === "searching" ||
    status === "confirmed"
  ) {
    plan.status = status;
  }

  if (plan.when?.date && plan.when?.time && plan.status === "collecting") {
    plan.status = "searching";
  }

  return plan;
}
