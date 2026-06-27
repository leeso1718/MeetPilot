import { chromium, type Browser } from 'playwright';

export function isPlaywrightEnabled(): boolean {
  return process.env.PLAYWRIGHT_ENABLED === 'true';
}

export async function launchBrowser(): Promise<Browser> {
  if (!isPlaywrightEnabled()) {
    throw new Error('PLAYWRIGHT_DISABLED');
  }
  return chromium.launch({ headless: true });
}
