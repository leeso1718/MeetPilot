import { describe, it, expect } from 'vitest';
import type { BookResult } from '@/types/reservation';
import { bookResultToPatch } from './book-reservation';

function result(partial: Partial<BookResult>): BookResult {
  return {
    outcome: 'unknown',
    steps: [],
    message: 'm',
    ...partial,
  };
}

describe('bookResultToPatch', () => {
  it("maps 'confirmed' to state 'confirmed'", () => {
    const patch = bookResultToPatch(result({ outcome: 'confirmed' }));
    expect(patch.state).toBe('confirmed');
  });
  it("maps 'stopped_before_confirm' to state 'booked'", () => {
    const patch = bookResultToPatch(
      result({ outcome: 'stopped_before_confirm' }),
    );
    expect(patch.state).toBe('booked');
  });
  it("maps 'unknown' to state 'error'", () => {
    expect(bookResultToPatch(result({ outcome: 'unknown' })).state).toBe(
      'error',
    );
  });
  it("maps 'error' to state 'error'", () => {
    expect(bookResultToPatch(result({ outcome: 'error' })).state).toBe('error');
  });
  it('carries the last available screenshot path', () => {
    const patch = bookResultToPatch(
      result({
        outcome: 'stopped_before_confirm',
        steps: [
          { step: 'time_selected', ok: true, at: 'x', screenshotPath: '/a.png' },
          { step: 'pre_confirm', ok: true, at: 'y', screenshotPath: '/b.png' },
        ],
      }),
    );
    expect(patch.screenshotPath).toBe('/b.png');
  });
});
