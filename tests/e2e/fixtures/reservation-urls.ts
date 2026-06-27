// 주: 실제 예약 URL은 데이터가 움직인다. 깨지면 갱신 필요.
// 분기당 최소 1개. available은 미래 평일 점심 기준 여유석 식당.
//
// ⚠️ REPLACE_ME 필수: L1은 이제 로그인된 영속 프로필로 동작한다. 따라서
// catchtable.available / catchtable.unavailable 은 반드시
//   (1) 로그인 세션으로 접근 가능한 실제 shop URL 이고
//   (2) available 은 `futureDate` 시점에 실제로 빈 자리가 있는 날짜/식당
//   (3) unavailable 은 같은 시점에 자리가 없는(또는 예약 불가) 식당
// 으로 채워야 한다. 채우기 전에는 @live 테스트(`npm run e2e:live`)가
// 'unknown'으로 실패한다(의도된 동작 — 가짜 URL을 넣지 말 것).
// 먼저 영속 프로필로 로그인해 두어야 한다(watch와 동일한 프로필).
// Naver fixture는 이번 라운드 범위 밖이므로 그대로 둔다.

export const RESERVATION_FIXTURES = {
  catchtable: {
    available: 'https://app.catchtable.co.kr/REPLACE_ME',
    unavailable: 'https://app.catchtable.co.kr/REPLACE_ME',
    unsupported: 'https://example.com/x',
  },
  naver: {
    available: 'https://booking.naver.com/booking/REPLACE_ME',
    unavailable: 'https://booking.naver.com/booking/REPLACE_ME',
  },
  // 테스트에 쓸 미래 날짜 (CI 시점 기준 갱신 권장)
  futureDate: '2026-07-04',
} as const;
