import { describe, it, expect } from 'vitest';
import {
  normalizeTimeLabel,
  matchDesiredTime,
  decideConfirmGate,
  readAutoConfirmEnv,
} from './booking-logic';

describe('normalizeTimeLabel', () => {
  it('parses Korean 오후 to 24h', () => {
    expect(normalizeTimeLabel('오후 9:00')).toBe('21:00');
    expect(normalizeTimeLabel('오후 12:30')).toBe('12:30');
  });
  it('parses Korean 오전 to 24h', () => {
    expect(normalizeTimeLabel('오전 9:00')).toBe('09:00');
    expect(normalizeTimeLabel('오전 12:00')).toBe('00:00');
  });
  it('parses English AM/PM', () => {
    expect(normalizeTimeLabel('9:00 PM')).toBe('21:00');
    expect(normalizeTimeLabel('12:00 am')).toBe('00:00');
  });
  it('parses plain 24h and pads', () => {
    expect(normalizeTimeLabel('21:00')).toBe('21:00');
    expect(normalizeTimeLabel('9:30')).toBe('09:30');
  });
  it('returns null for unparseable / out of range', () => {
    expect(normalizeTimeLabel('not a time')).toBeNull();
    expect(normalizeTimeLabel('')).toBeNull();
    expect(normalizeTimeLabel('25:00')).toBeNull();
  });
});

describe('matchDesiredTime', () => {
  it('returns first available when no desired given', () => {
    expect(matchDesiredTime(['오후 6:00', '오후 9:00'])).toEqual({
      slot: '오후 6:00',
      normalized: '18:00',
    });
  });
  it('matches desired across mixed formats', () => {
    expect(matchDesiredTime(['오후 6:00', '오후 9:00'], ['21:00'])).toEqual({
      slot: '오후 9:00',
      normalized: '21:00',
    });
  });
  it('returns null when desired not available', () => {
    expect(matchDesiredTime(['오후 6:00'], ['21:00'])).toBeNull();
  });
  it('returns null when no available slots', () => {
    expect(matchDesiredTime([], ['21:00'])).toBeNull();
    expect(matchDesiredTime([])).toBeNull();
  });
  it('returns null when desired given but all unparseable (avoid wrong booking)', () => {
    expect(matchDesiredTime(['오후 9:00'], ['저녁때쯤'])).toBeNull();
  });
  it('picks the earliest matching available slot', () => {
    expect(
      matchDesiredTime(['오후 6:00', '오후 9:00'], ['18:00', '21:00'])?.slot,
    ).toBe('오후 6:00');
  });
});

describe('decideConfirmGate', () => {
  it('confirms ONLY when env AND request flag are both true', () => {
    expect(
      decideConfirmGate({ envAutoConfirm: true, confirmRequested: true }),
    ).toBe('confirm');
  });
  it('stops when env true but flag false', () => {
    expect(
      decideConfirmGate({ envAutoConfirm: true, confirmRequested: false }),
    ).toBe('stop');
  });
  it('stops when flag true but env false', () => {
    expect(
      decideConfirmGate({ envAutoConfirm: false, confirmRequested: true }),
    ).toBe('stop');
  });
  it('stops when both false', () => {
    expect(
      decideConfirmGate({ envAutoConfirm: false, confirmRequested: false }),
    ).toBe('stop');
  });
});

describe('readAutoConfirmEnv', () => {
  it('true only for exact "true"', () => {
    expect(readAutoConfirmEnv({ RESERVATION_AUTO_CONFIRM: 'true' })).toBe(true);
    expect(readAutoConfirmEnv({ RESERVATION_AUTO_CONFIRM: '1' })).toBe(false);
    expect(readAutoConfirmEnv({ RESERVATION_AUTO_CONFIRM: 'TRUE' })).toBe(false);
    expect(readAutoConfirmEnv({})).toBe(false);
  });
});
