# Commander Forge

Build Magic: The Gathering Commander decks for the official Commander Brackets (1 Exhibition, 2 Core,
3 Upgraded, 4 Optimized, 5 cEDH), track what you own with a shopping checklist, and send only the
missing cards to TCGplayer, Card Kingdom or Cardmarket.

Stack: React 19 + Vite + Tailwind + shadcn/Radix + wouter (client), Express + Passport + Drizzle ORM +
Postgres (server, with an in-memory fallback for local development).

## Run locally

```bash
npm ci
cp .env.example .env   # optional – fill in DATABASE_URL / SESSION_SECRET
npm run dev            # http://localhost:5000
```

Without `DATABASE_URL` the server keeps users, sessions and decks in memory (lost on restart).

## Production

```bash
npm run check          # TypeScript
npm run build          # client -> dist/public, server -> dist/index.cjs
DATABASE_URL=... SESSION_SECRET=... npm start
```

Required environment variables in production:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `SESSION_SECRET` | 16+ character random secret for session cookies |
| `PORT` | Port to listen on (default 5000) |

### Database

The schema lives in `shared/schema.ts`; SQL migrations are in `migrations/`.

```bash
npm run db:migrate     # apply migrations (needs DATABASE_URL)
npm run db:generate    # create a new migration after changing the schema
npm run db:push        # or: sync the schema directly (development)
```

The session table (`user_sessions`) is created automatically on first start.

## API

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | `{ username, password }` → 201, 400, 409 |
| POST | `/api/auth/login` | → 200, 400, 401 |
| POST | `/api/auth/logout` | → 204 |
| GET | `/api/auth/me` | → 200 user, 401 |
| GET/POST | `/api/decks` | signed-in user's decks (401 when signed out) |
| GET/PATCH/DELETE | `/api/decks/:id` | only the owner's decks (404 otherwise) |
| GET | `/api/cards/search?q=&colors=` | Scryfall search, Commander-legal, within a color identity |
| POST | `/api/cards/lookup` | `{ names: string[] }` → prices, CMC, purchase links, legality |
| GET | `/api/combos` | Commander Spellbook combo suggestions |
| POST | `/api/combos/in-deck` | two-card infinite combos contained in a deck |

Unknown `/api/*` routes return a JSON 404.

## Brackets data

`shared/brackets.ts` holds the official bracket rules, the Game Changers fallback list (live data comes
from Scryfall's `game_changer` flag), the mass land denial list and the extra-turn/tutor checks. Update
it when Wizards of the Coast publishes bracket changes.

## Mobile (iOS / Android)

The web app is the base for a Capacitor wrapper:

```bash
npm i @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init "Commander Forge" com.example.commanderforge --web-dir dist/public
npx cap add ios && npx cap add android
```

Point the app at your deployed API (same-origin cookies need the app to load from your domain, or
switch to token auth) and add icons/splash screens before submitting to the stores.

## Legal

Commander Forge is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy.
Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast.
©Wizards of the Coast LLC. Card data and images: Scryfall. Combo data: Commander Spellbook.
