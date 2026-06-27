import type { Page } from 'playwright';
import type {
  ReservationCheckResult,
  BookResult,
  BookFormInput,
  BookStepShot,
} from '@/types/reservation';

export type SlotParseResult = Pick<
  ReservationCheckResult,
  'status' | 'slots' | 'message'
>;

export interface AdapterCheckParams {
  url: string;
  date: string; // YYYY-MM-DD
  partySize: number;
  page: Page;
}

export type AdapterResult = SlotParseResult;

export interface EnterBookingResult {
  ok: boolean;
  screenshotPath?: string;
  message?: string;
}

export interface ReservationAdapter {
  name: 'catchtable' | 'naver';
  canHandle(url: string): boolean;

  // L1: 익명 page에서 1회 파싱
  check(params: AdapterCheckParams): Promise<SlotParseResult>;

  // L2/L3 공통: SPA 진입 (홈→검색 or 직접)
  navigateToShop(params: AdapterCheckParams): Promise<void>;

  // L2/L3: 현재 page 상태에서 slot 파싱
  parseSlots(params: {
    page: Page;
    date: string;
    partySize: number;
  }): Promise<SlotParseResult>;

  // L3 (legacy): slot 클릭 → 예약폼 진입 → 결제/확정 직전 정지 + 스샷.
  // completeBooking으로 대체되었지만 하위 호환을 위해 유지.
  enterBooking(params: {
    page: Page;
    slot: string;
    screenshotPath: string;
  }): Promise<EnterBookingResult>;

  // L3: 시간 선택 → 폼 작성 → 최종 확정 화면 도달.
  // confirm=true(게이팅 통과) 일 때만 최종 확정 버튼을 클릭하고 성공 지표를 검증한다.
  // 예상 DOM과 다르면(셀렉터 미발견) 추측 클릭 없이 'unknown'으로 정지한다.
  completeBooking(params: BookParams): Promise<BookResult>;

  // 로그인 상태 확인
  isLoggedIn(page: Page): Promise<boolean>;
}

export interface BookParams {
  page: Page;
  slot: string; // 선택할 시간 라벨 (available 원본)
  confirm: boolean; // 게이팅 통과 시 true → 최종 확정 버튼 클릭
  partySize: number;
  form?: BookFormInput;
  shotDir: string; // 단계별 스크린샷을 저장할 디렉토리 (호출 측에서 보장)
  onStep?: (step: BookStepShot) => void;
}
