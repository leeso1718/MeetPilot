import os from 'node:os';
import path from 'node:path';
import { chromium, type BrowserContext } from 'playwright';

export function profileDir(platform: 'catchtable' | 'naver'): string {
  const root =
    process.env.MEETPILOT_PROFILE_DIR ||
    path.join(os.homedir(), '.meetpilot', 'profiles');
  return path.join(root, platform);
}

export async function launchPersistent(
  platform: 'catchtable' | 'naver',
  opts: { headless?: boolean } = {},
): Promise<BrowserContext> {
  // headed 기본: 최초 로그인/캡차를 사람이 처리해야 함.
  return chromium.launchPersistentContext(profileDir(platform), {
    headless: opts.headless ?? false,
  });
}
