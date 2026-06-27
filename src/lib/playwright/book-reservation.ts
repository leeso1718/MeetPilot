import fs from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright';
import type {
  BookFormInput,
  BookResult,
  WatchJob,
} from '@/types/reservation';
import type { ReservationAdapter } from './types';
import {
  decideConfirmGate,
  matchDesiredTime,
  readAutoConfirmEnv,
} from './booking-logic';

export interface RunBookParams {
  adapter: ReservationAdapter;
  page: Page;
  slots: string[]; // 현재 가용 슬롯 (원본 라벨)
  desiredTimes?: string[]; // 원하는 시간(들). 미지정이면 첫 가용 슬롯.
  confirm: boolean; // 요청 confirm 플래그 (--confirm / confirm:true)
  partySize: number;
  form?: BookFormInput;
  shotDir?: string; // 스크린샷 출력 디렉토리 (미지정 시 .debug/booking-<ts>)
  onUpdate: (patch: Partial<WatchJob>) => void;
}

function defaultShotDir(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(process.cwd(), '.debug', `booking-${stamp}`);
}

function lastScreenshot(result: BookResult): string | undefined {
  for (let i = result.steps.length - 1; i >= 0; i--) {
    const p = result.steps[i].screenshotPath;
    if (p) return p;
  }
  return undefined;
}

// BookResult → WatchJob 패치 매핑.
export function bookResultToPatch(result: BookResult): Partial<WatchJob> {
  const screenshotPath = lastScreenshot(result);
  switch (result.outcome) {
    case 'confirmed':
      return { state: 'confirmed', message: result.message, screenshotPath };
    case 'stopped_before_confirm':
      return { state: 'booked', message: result.message, screenshotPath };
    case 'unknown':
    case 'error':
      return { state: 'error', message: result.message, screenshotPath };
  }
}

// L3 오케스트레이터: 원하는 시간 매칭 → 게이팅 판단 → 어댑터 완주 플로우.
// 반환: 실제 예약을 시도한 경우 BookResult, 매칭 슬롯이 없으면 null.
export async function runBook(params: RunBookParams): Promise<BookResult | null> {
  const {
    adapter,
    page,
    slots,
    desiredTimes,
    confirm,
    partySize,
    form,
    onUpdate,
  } = params;

  const match = matchDesiredTime(slots, desiredTimes);
  if (!match) {
    onUpdate({
      state: 'found',
      slots,
      message:
        desiredTimes && desiredTimes.length > 0
          ? '원하는 시간이 아직 가용 목록에 없습니다.'
          : '가용 시간을 해석하지 못했습니다.',
    });
    return null;
  }

  const gate = decideConfirmGate({
    envAutoConfirm: readAutoConfirmEnv(),
    confirmRequested: confirm,
  });

  const shotDir = params.shotDir ?? defaultShotDir();
  await fs.mkdir(shotDir, { recursive: true });

  const result = await adapter.completeBooking({
    page,
    slot: match.slot,
    confirm: gate === 'confirm',
    partySize,
    form,
    shotDir,
  });

  onUpdate(bookResultToPatch(result));
  return result;
}
