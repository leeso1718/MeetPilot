# MeetPilot

AI agent that plans, books, and gets you there.

## Quick Start

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Project Structure

```
src/
├── app/              # Next.js pages & API routes
├── components/       # UI (chat, map, plan)
├── lib/              # Business logic (llm, kakao, uber, playwright)
├── types/            # Shared types (team contract)
├── hooks/            # React hooks
└── features/         # Future: collaboration, voting
```

## Team Ownership

| Area | Path |
|------|------|
| LLM / Chat | `src/lib/llm/`, `src/app/api/chat/` |
| Playwright | `src/lib/playwright/`, `src/app/api/reservation/` |
| Kakao / Map | `src/lib/kakao/`, `src/components/map/` |
| Uber / Integration | `src/lib/uber/`, `src/app/page.tsx` |

## API Routes

- `POST /api/chat` — LLM conversation
- `POST /api/plan` — Full plan orchestration
- `POST /api/restaurants` — Restaurant search
- `POST /api/reservation` — Reservation availability (Playwright)
- `POST /api/transport` — Route & duration (Kakao)
- `POST /api/ride` — Uber deep link
- `POST /api/location` — Reverse geocode

## Scripts

```bash
npm run reservation-check -- <url>   # Playwright reservation test
```
