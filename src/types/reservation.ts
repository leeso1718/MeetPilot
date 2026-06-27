export type ReservationStatus = 'available' | 'unavailable' | 'unknown';

export type ReservationPlatform = 'catchtable' | 'naver' | 'unsupported';

// ---- L1: check ----

export interface ReservationCheckRequest {
  bookingUrl: string;
  date: string; // "2026-07-04" (ISO date, YYYY-MM-DD)
  partySize: number; // 1~20
}

export interface ReservationCheckResult {
  status: ReservationStatus;
  platform: ReservationPlatform;
  bookingUrl: string;
  slots?: string[]; // ["18:00", "18:30"]
  message?: string;
  degraded?: boolean; // true = Playwright 미실행 (prod fallback)
  checkedAt: string; // ISO timestamp
}

// ---- L2/L3: watch / book ----

export type WatchJobState =
  | 'watching'
  | 'found'
  | 'booking'
  | 'booked' // 결제/확정 직전 정지 (기본 안전 동작)
  | 'confirmed' // 최종 확정/결제까지 완료 (auto-confirm 게이팅 통과 시에만)
  | 'timeout'
  | 'stopped'
  | 'error';

export interface WatchStartRequest {
  bookingUrl: string;
  date: string; // YYYY-MM-DD
  partySize: number; // 1~20
  autoBook: boolean; // true=L3 폼 진입, false=L2 감지만
  // 원하는 시간(들). 미지정이면 첫 가용 슬롯. "21:00" | "오후 9:00" 등 혼용 허용.
  desiredTimes?: string[];
  // 최종 확정/결제까지 진행 요청. RESERVATION_AUTO_CONFIRM=true 와 모두 충족돼야 실제 확정.
  confirm?: boolean;
}

export interface WatchJob {
  jobId: string;
  state: WatchJobState;
  platform: ReservationPlatform;
  bookingUrl: string;
  slots?: string[];
  message?: string;
  screenshotPath?: string; // 'booked'/'confirmed'일 때 마지막 스샷
  startedAt: string; // ISO
  updatedAt: string; // ISO
  pollCount: number;
}

// ---- L3: book (최종 확정 플로우) ----

// 예약 폼 진행 결과.
// - 'stopped_before_confirm': 결제/확정 직전까지 도달 후 안전 정지 (기본값)
// - 'confirmed': 최종 확정/결제까지 완료 (게이팅 모두 통과 시에만)
// - 'unknown': 예상 DOM과 다름(셀렉터 미발견 등) → 추측 클릭 없이 안전 정지
// - 'error': 그 외 예외
export type BookOutcome =
  | 'stopped_before_confirm'
  | 'confirmed'
  | 'unknown'
  | 'error';

export type BookStepName =
  | 'drawer_open'
  | 'date_selected'
  | 'party_selected'
  | 'time_selected'
  | 'form_filled'
  | 'pre_confirm'
  | 'post_confirm';

export interface BookStepShot {
  step: BookStepName;
  ok: boolean;
  detail?: string;
  screenshotPath?: string;
  at: string; // ISO
}

export interface BookFormInput {
  name?: string;
  phone?: string;
  request?: string; // 요청사항/메모
}

export interface BookResult {
  outcome: BookOutcome;
  matchedTime?: string; // 실제 선택한 시간 라벨(원본)
  steps: BookStepShot[];
  message: string;
}
