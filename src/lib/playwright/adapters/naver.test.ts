import { describe, it, expect } from 'vitest';
import { parseNaverSlots } from './naver';

describe('parseNaverSlots', () => {
  it('returns available with enabled slots', () => {
    const r = parseNaverSlots(['12:00', '12:30'], [false, true]);
    expect(r.status).toBe('available');
    expect(r.slots).toEqual(['12:00']);
  });
  it('returns unavailable when all disabled', () => {
    const r = parseNaverSlots(['12:00'], [true]);
    expect(r.status).toBe('unavailable');
    expect(r.message).toBe('해당 날짜 예약이 마감되었습니다');
  });
  it('returns unknown when nothing found', () => {
    const r = parseNaverSlots([], []);
    expect(r.status).toBe('unknown');
  });
});
