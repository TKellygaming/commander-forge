# Commander Forge

Build Magic: The Gathering Commander decks for the official Commander Brackets (1 Exhibition, 2 Core,
3 Upgraded, 4 Optimized, 5 cEDH), track what you own with a shopping checklist, and send only the
missing cards to TCGplayer, Card Kingdom or Cardmarket.

Stack: React 19 + Vite + Tailwind + shadcn/Radix + wouter (client), Express + Passport + Drizzle ORM +
Postgres (server, with an in-memory fallback for local development).

## Card Scanner

Open **Card Scanner** in the menu (`/scanner`) to identify real cards with your camera. Everything is free: no paid
API and no API keys.

- **Camera**: press *Start camera* (the rear camera is preferred on phones), line the card's name up with the highlighted box
  inside the card-shaped guide and press *Scan card*, or switch on *Auto-scan*. The camera needs HTTPS (or `localhost`);
  permission errors show a clear message.
- **Fallbacks**: *Choose or take a photo* works when the camera is denied or unavailable (including iOS Safari), and you can
  always type the card name.
- **How it works**: the title bar is cropped, cleaned up (grayscale, contrast stretch, thresholding, outline removal) and read
  with [Tesseract.js](https://github.com/naptha/tesseract.js) **inside your browser** – photos never leave your device. The
  OCR engine is lazy-loaded the first time you scan, and its worker, wasm core and English model are self-hosted from
  `/ocr/*` (copied from `node_modules` by a small Vite plugin in `vite.config.ts`). Only the recognised text is sent to
  `GET /api/cards/match`, which asks Scryfall (fuzzy name match, then autocomplete) with the `CommanderForge/1.0` user agent.
  Server-side Scryfall requests are spaced ≥110 ms apart and the route is rate limited per IP.
- **Results**: card image, name, type, USD/EUR price, a confidence note and alternates to pick from when unsure.
- **Actions**: keep cards in a session *Scanned cards* list with running USD/EUR totals, export it as `.txt` (`1 Sol Ring`
  lines) or copy it, and add cards to any of your decks (signed in). Adding follows the Builder rules: Commander-legal,
  inside the deck's color identity, singleton (basics excepted), not the commander, max 99 cards. Not signed in? You can
  still scan; the list is kept while you sign in.

Limitations: OCR reads the printed title, so heavy glare, foil sheen, very stylised or non-English titles, and some
showcase/borderless frames may need a second try, the "similar cards" picker or typing the name.

## Life Counter

**Life Counter** in the menu (`/life`) tracks life for 2, 4, 6 or 8 players. It needs no login and no server: the game is saved in the
browser's local storage, so a refresh keeps it.

- Player-count buttons (2 / 4 / 6 / 8) at the top; switching, changing the starting life or resetting asks for confirmation if a game is in progress.
- Commander starting life is 40, with a quick 20-life option and a Reset button.
- 2 players face each other (stacked); 4, 6 and 8 use a two-column grid. Panels on the far side of the table are rotated 180° so each player can read their own.
- Big − / + tap areas change life by 1; press and hold for about half a second to change by 5. A running-change badge (e.g. −2, +3) shows briefly.
- Tap a player's name or life total to edit the name, pick one of 8 colors, adjust life by ±1/±5/±10, track poison (10 is lethal) and commander damage
  from each opponent (21 from one commander is lethal; commander damage also lowers life), or concede.
- Players at 0 life, 10 poison, 21 commander damage or conceded are marked **Out**.
- "First player" picks a random player, a sun button keeps the screen awake where the browser supports the Wake Lock API, and a full-screen button is shown where supported.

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
| GET | `/api/cards/match?q=&alts=` | Card Scanner: noisy/OCR text → best Scryfall card + confidence + alternates (rate limited) |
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
