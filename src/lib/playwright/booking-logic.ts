// 순수 로직(브라우저 비의존): 시간 매칭 + 최종 확정 게이팅.
// 단위 테스트는 booking-logic.test.ts 참고.

// 시간 라벨을 24시간 "HH:MM"으로 정규화.
// 지원: "오후 9:00", "오전 9:00", "9:00 PM", "21:00", "9:00".
// 파싱 불가 시 null.
export function normalizeTimeLabel(label: string): string | null {
  const s = (label ?? '').trim();
  if (!s) return null;

  const ko = /(오전|오후)\s*(\d{1,2}):(\d{2})/.exec(s);
  if (ko) {
    let h = Number(ko[2]);
    const m = ko[3];
    const pm = ko[1] === '오후';
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
    if (h > 23) return null;
    return `${String(h).padStart(2, '0')}:${m}`;
  }

  const en = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(s);
  if (en) {
    let h = Number(en[1]);
    const m = en[2];
    const pm = en[3].toUpperCase() === 'PM';
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
    if (h > 23) return null;
    return `${String(h).padStart(2, '0')}:${m}`;
  }

  const plain = /(\d{1,2}):(\d{2})/.exec(s);
  if (plain) {
    const h = Number(plain[1]);
    if (h > 23) return null;
    return `${String(h).padStart(2, '0')}:${plain[2]}`;
  }

  return null;
}

export interface TimeMatch {
  slot: string; // available 원본 라벨 (클릭에 사용)
  normalized: string; // "21:00"
}

// 가용 슬롯과 원하는 시간을 매칭한다.
// - desired 미지정/빈 배열  → 첫 가용 슬롯 반환(기존 동작과 호환)
// - desired 지정            → 정규화 후 일치하는 첫 가용 슬롯, 없으면 null
//   (desired가 모두 파싱 불가하면 임의 예약을 막기 위해 null 반환)
export function matchDesiredTime(
  available: readonly string[],
  desired?: readonly string[] | null,
): TimeMatch | null {
  const avail: TimeMatch[] = [];
  for (const s of available) {
    const normalized = normalizeTimeLabel(s);
    if (normalized) avail.push({ slot: s, normalized });
  }
  if (avail.length === 0) return null;

  if (!desired || desired.length === 0) return avail[0];

  const wanted = new Set(
    desired
      .map((d) => normalizeTimeLabel(d))
      .filter((x): x is string => x !== null),
  );
  if (wanted.size === 0) return null;

  for (const a of avail) {
    if (wanted.has(a.normalized)) return a;
  }
  return null;
}

// ---- 최종 확정 게이팅 ----

export interface GatingInput {
  envAutoConfirm: boolean; // RESERVATION_AUTO_CONFIRM === 'true'
  confirmRequested: boolean; // 요청/CLI 의 confirm:true (--confirm)
}

export type GatingDecision = 'confirm' | 'stop';

// 환경 플래그 + 명시적 confirm 요청이 모두 true일 때만 'confirm'.
// 그 외에는 항상 'stop'(결제 직전 정지). 절대 사고로 확정 클릭을 하지 않는다.
export function decideConfirmGate(input: GatingInput): GatingDecision {
  return input.envAutoConfirm && input.confirmRequested ? 'confirm' : 'stop';
}

export function readAutoConfirmEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.RESERVATION_AUTO_CONFIRM === 'true';
}
