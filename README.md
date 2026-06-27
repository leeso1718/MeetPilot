# MeetPilot
AI agent that plans, books, and gets you there.

## 예약 확인·감시·자동진입 (팀원 B / Playwright)

CatchTable / 네이버 예약을 3개 레이어로 다룬다.

- **L1 check** — 익명, 1회, 예약 가능 여부 판정
- **L2 watch** — 영속 로그인 세션 + 30초 폴링으로 빈자리 감시
- **L3 book** — 빈자리 시 예약 폼 자동 진입, **결제 직전 정지 + 스크린샷** (결제는 사람이)

### CLI

```bash
# L1: 1회 확인
npm run reservation-check -- --url <URL> --date YYYY-MM-DD --party <N>

# L2/L3: 빈자리 감시 (--book 시 폼 진입까지)
npm run reservation-watch -- --url <URL> --date YYYY-MM-DD --party <N> [--book]
```

### API

- `POST /api/reservation` — body `{ bookingUrl, date, partySize }` → `ReservationCheckResult`
- `POST /api/reservation/watch` — body `{ bookingUrl, date, partySize, autoBook }` → `{ jobId }`
- `GET /api/reservation/watch?jobId=...` → `WatchJob`
- `DELETE /api/reservation/watch?jobId=...` → `{ stopped: true }`

### 환경 / 안전

- L1: `.env`에 `PLAYWRIGHT_ENABLED=true` (로컬/데모), prod 미설정 시 degraded 응답
- L2/L3: 영속 프로필 `~/.meetpilot/profiles/<platform>` 에 **사람이 1회 수동 로그인**. 자격증명은 코드에 저장하지 않음
- L3는 결제/확정 버튼을 코드가 클릭하지 않음. 결제 직전 스크린샷 후 사람이 진행
- L2/L3는 영속 세션 필요 → 로컬 전용 (Vercel 불가, VPS/Docker 가능)
- 지원 플랫폼: CatchTable, 네이버 예약

### 테스트

```bash
npm test          # unit (파싱/라우팅/상태머신/검증)
npm run e2e       # e2e (contract; @live 제외)
npm run e2e:live  # 실페이지 라이브 (fixture URL 필요)
```
