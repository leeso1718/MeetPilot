import { describe, it, expect } from 'vitest';
import { detectPlatform, getAdapter } from './index';

describe('detectPlatform', () => {
  it('detects catchtable', () => {
    expect(detectPlatform('https://app.catchtable.co.kr/xyz')).toBe(
      'catchtable',
    );
  });
  it('detects naver booking', () => {
    expect(detectPlatform('https://booking.naver.com/booking/1/abc')).toBe(
      'naver',
    );
  });
  it('returns unsupported for unknown host', () => {
    expect(detectPlatform('https://example.com/r/1')).toBe('unsupported');
  });
  it('returns unsupported for malformed url', () => {
    expect(detectPlatform('not-a-url')).toBe('unsupported');
  });
});

describe('getAdapter', () => {
  it('returns catchtable adapter with matching name', () => {
    expect(getAdapter('https://catchtable.co.kr/r/1')?.name).toBe('catchtable');
  });
  it('returns naver adapter with matching name', () => {
    expect(getAdapter('https://booking.naver.com/booking/1')?.name).toBe(
      'naver',
    );
  });
  it('returns null for unsupported url', () => {
    expect(getAdapter('https://example.com')).toBeNull();
  });
});
