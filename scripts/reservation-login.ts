// 최초 1회 수동 로그인용 스크립트.
// 영속 프로필에 headed 브라우저를 열고, 사람이 로그인할 때까지 기다린다.
// 로그인 완료 후 터미널에서 Enter를 누르면 세션(쿠키)이 프로필에 저장된다.
//
// 사용:
//   npx tsx scripts/reservation-login.ts --platform catchtable
//   npx tsx scripts/reservation-login.ts --platform naver
import readline from 'node:readline';
import { launchPersistent } from '@/lib/playwright/session';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const LOGIN_URL: Record<'catchtable' | 'naver', string> = {
  catchtable: 'https://app.catchtable.co.kr',
  naver: 'https://nid.naver.com/nidlogin.login',
};

function waitForEnter(prompt: string): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => rl.question(prompt, () => {
    rl.close();
    resolve();
  }));
}

async function main() {
  const platform = arg('platform');
  if (platform !== 'catchtable' && platform !== 'naver') {
    console.error('Usage: npx tsx scripts/reservation-login.ts --platform <catchtable|naver>');
    process.exit(2);
  }

  // headed로 띄워야 사람이 로그인/캡차/SMS를 처리할 수 있다.
  const context = await launchPersistent(platform, { headless: false });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(LOGIN_URL[platform]).catch(() => undefined);

  console.log(`\n[${platform}] 브라우저에서 로그인을 완료하세요.`);
  console.log('로그인이 끝나면 이 터미널로 돌아와 Enter를 누르세요.');
  await waitForEnter('완료 후 Enter > ');

  // context.close()가 프로필 디렉토리에 세션(쿠키)을 저장한다.
  await context.close();
  console.log(`세션 저장 완료: ${platform}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
