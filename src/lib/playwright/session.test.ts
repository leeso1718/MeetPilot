import { describe, it, expect, afterEach } from 'vitest';
import { profileDir } from './session';

afterEach(() => {
  delete process.env.MEETPILOT_PROFILE_DIR;
});

describe('profileDir', () => {
  it('uses MEETPILOT_PROFILE_DIR root when set', () => {
    process.env.MEETPILOT_PROFILE_DIR = '/tmp/p';
    expect(profileDir('catchtable')).toBe('/tmp/p/catchtable');
    expect(profileDir('naver')).toBe('/tmp/p/naver');
  });
  it('falls back to home default', () => {
    const dir = profileDir('catchtable');
    expect(dir.endsWith('/.meetpilot/profiles/catchtable')).toBe(true);
  });
});
