import { describe, it, expect } from 'vitest';
import { dateAriaFragment, summarizeTimes, type TimeBtn } from './catchtable';

describe('dateAriaFragment', () => {
  it('builds calendar aria-label fragment "M월 D,"', () => {
    expect(dateAriaFragment('2026-07-04')).toBe('7월 4,');
    expect(dateAriaFragment('2026-06-27')).toBe('6월 27,');
  });
  it('returns empty for invalid date', () => {
    expect(dateAriaFragment('not-a-date')).toBe('');
  });
});

describe('summarizeTimes', () => {
  it('returns available with free times only', () => {
    const btns: TimeBtn[] = [
      { time: '오후 6:00', busy: true },
      { time: '오후 9:00', busy: false },
    ];
    const r = summarizeTimes(btns);
    expect(r.status).toBe('available');
    expect(r.slots).toEqual(['오후 9:00']);
  });
  it('dedupes repeated free times', () => {
    const btns: TimeBtn[] = [
      { time: '오후 9:00', busy: false },
      { time: '오후 9:00', busy: false },
    ];
    expect(summarizeTimes(btns).slots).toEqual(['오후 9:00']);
  });
  it('returns unavailable when all busy', () => {
    const btns: TimeBtn[] = [{ time: '오후 6:00', busy: true }];
    expect(summarizeTimes(btns).status).toBe('unavailable');
  });
  it('returns unavailable when empty list', () => {
    expect(summarizeTimes([]).status).toBe('unavailable');
  });
  it('returns unknown when null (grid not found)', () => {
    expect(summarizeTimes(null).status).toBe('unknown');
  });
});
