import { z } from 'zod';
import type { ReservationCheckResult } from '@/types/reservation';
import {
  checkReservation,
  detectPlatform,
} from '@/lib/playwright/check-reservation';
import { isPlaywrightEnabled } from '@/lib/playwright/browser';

const bodySchema = z.object({
  bookingUrl: z.string().url(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partySize: z.number().int().min(1).max(20),
});

export function parseReservationBody(input: unknown) {
  return bodySchema.safeParse(input);
}

function degradedResult(bookingUrl: string): ReservationCheckResult {
  return {
    status: 'unknown',
    platform: detectPlatform(bookingUrl),
    bookingUrl,
    message: '예약 가능 여부는 예약 페이지에서 직접 확인해 주세요.',
    degraded: true,
    checkedAt: new Date().toISOString(),
  };
}

function errorResult(bookingUrl: string): ReservationCheckResult {
  return {
    status: 'unknown',
    platform: detectPlatform(bookingUrl),
    bookingUrl,
    message: '예약 페이지 확인 중 오류가 발생했습니다.',
    checkedAt: new Date().toISOString(),
  };
}

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }

  const parsed = parseReservationBody(json);
  if (!parsed.success) {
    return Response.json(
      { error: 'invalid body', issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { bookingUrl, date, partySize } = parsed.data;

  if (!isPlaywrightEnabled()) {
    return Response.json(degradedResult(bookingUrl));
  }

  try {
    const result = await checkReservation({ bookingUrl, date, partySize });
    return Response.json(result);
  } catch {
    return Response.json(errorResult(bookingUrl)); // HTTP 200 유지
  }
}
