import { describe, it, expect } from 'vitest';
import { decideNext } from './watch-reservation';

const base = { autoBook: false, elapsedMs: 0, maxMs: 7_200_000, stopped: false };

describe('decideNext', () => {
  it('stopped wins', () => {
    expect(
      decideNext({ ...base, slot: { status: 'available' }, stopped: true }),
    ).toBe('stopped');
  });
  it('timeout when elapsed exceeds max', () => {
    expect(
      decideNext({
        ...base,
        slot: { status: 'unavailable' },
        elapsedMs: 8_000_000,
      }),
    ).toBe('timeout');
  });
  it('found when available and not autoBook', () => {
    expect(decideNext({ ...base, slot: { status: 'available' } })).toBe('found');
  });
  it('booking when available and autoBook', () => {
    expect(
      decideNext({ ...base, slot: { status: 'available' }, autoBook: true }),
    ).toBe('booking');
  });
  it('keep watching when unavailable', () => {
    expect(decideNext({ ...base, slot: { status: 'unavailable' } })).toBe(
      'watching',
    );
  });
  it('keep watching when unknown', () => {
    expect(decideNext({ ...base, slot: { status: 'unknown' } })).toBe(
      'watching',
    );
  });

  it('keep watching when available but desired time not matched', () => {
    expect(
      decideNext({
        ...base,
        slot: { status: 'available' },
        desiredMatched: false,
      }),
    ).toBe('watching');
  });

  it('found when available and desired matched (no autoBook)', () => {
    expect(
      decideNext({
        ...base,
        slot: { status: 'available' },
        desiredMatched: true,
      }),
    ).toBe('found');
  });

  it('booking when available, desired matched and autoBook', () => {
    expect(
      decideNext({
        ...base,
        slot: { status: 'available' },
        desiredMatched: true,
        autoBook: true,
      }),
    ).toBe('booking');
  });
});
