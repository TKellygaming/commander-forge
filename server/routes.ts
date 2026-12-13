import type { Express, NextFunction, Request, Response } from "express";
import type { Server } from "http";
import passport from "passport";
import { z } from "zod";
import { storage } from "./storage";
import { hashPassword, requireAuth, toPublicUser } from "./auth";
import {
  credentialsSchema,
  fullDeckSchema,
  insertDeckSchema,
  updateDeckSchema,
  type Deck,
  type PublicUser,
} from "@shared/schema";
import { normalizeScryfallCard, type LookupCard, type ScryfallCard } from "@shared/cards";
import { cardNameSimilarity, normalizeOcrText, queryVariants } from "@shared/card-match";
import type { TwoCardCombo } from "@shared/brackets";

const USER_AGENT = "CommanderForge/1.0";
const COMMANDER_SPELLBOOK_VARIANTS_URL =
  "https://backend.commanderspellbook.com/variants/";
const COMMANDER_SPELLBOOK_FIND_URL =
  "https://backend.commanderspellbook.com/find-my-combos";
const SCRYFALL_API = "https://api.scryfall.com";
const COMBO_PAGE_SIZE = 24;

interface SpellbookVariant {
  id?: string;
  identity?: string;
  bracketTag?: string | null;
  manaValueNeeded?: number | null;
  uses?: {
    card?: { name?: string };
    quantity?: number;
    mustBeCommander?: boolean;
  }[];
  produces?: {
    feature?: { name?: string };
    quantity?: number;
  }[];
  requires?: {
    card?: { name?: string };
    template?: { name?: string };
    quantity?: number;
    mustBeCommander?: boolean;
  }[];
  description?: string;
  easyPrerequisites?: string;
  notablePrerequisites?: string;
  manaNeeded?: string;
  popularity?: number | null;
  variantCount?: number;
}

interface SpellbookVariantPage {
  count?: number | null;
  next?: string | null;
  previous?: string | null;
  results?: SpellbookVariant[];
}

function withinIdentity(identity: string | undefined, commanderColors: Set<string>): boolean {
  if (!identity || identity.toUpperCase() === "C") return true;
  return Array.from(identity.toUpperCase()).every((color) => commanderColors.has(color));
}

function sendZodError(res: Response, error: z.ZodError, message = "Invalid request") {
  return res.status(400).json({
    error: error.errors[0]?.message ?? message,
    details: error.errors.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
  });
}

/** Tiny in-memory rate limiter for the auth endpoints (per IP). */
function rateLimit(
  limit: number,
  windowMs: number,
  message = "Too many attempts. Please wait a few minutes and try again.",
) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip ?? "unknown";
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 10_000) {
        hits.forEach((value, mapKey) => {
          if (value.resetAt <= now) hits.delete(mapKey);
        });
      }
      return next();
    }
    entry.count += 1;
    if (entry.count > limit) {
      res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    return next();
  };
}

function currentUser(req: Request): PublicUser {
  return req.user as PublicUser;
}

const deckIdSchema = z.string().min(1).max(64);

const matchQuerySchema = z.object({
  q: z.string().min(1).max(300),
  alts: z.enum(["0", "1"]).optional(),
});

const CONFIDENT_MATCH = 0.82;

class ScryfallError extends Error {
  constructor(public status: number) {
    super("Scryfall returned " + status);
  }
}

/** Throws on rate limiting / outages so callers can tell "no match" from "Scryfall is unavailable". */
function assertScryfallAvailable(upstream: globalThis.Response) {
  if (upstream.status === 429 || upstream.status >= 500) throw new ScryfallError(upstream.status);
}

/** Names suggested by Scryfall's autocomplete (up to 20, best first). */
async function autocompleteNames(query: string): Promise<string[]> {
  const upstream = await scryfallFetch(SCRYFALL_API + "/cards/autocomplete?" + new URLSearchParams({ q: query }).toString());
  assertScryfallAvailable(upstream);
  if (!upstream.ok) return [];
  const body = (await upstream.json()) as { data?: string[] };
  return Array.isArray(body.data) ? body.data.filter((name) => typeof name === "string") : [];
}

/** Fuzzy name match. Returns null for "not found" and for "ambiguous". */
async function fuzzyCard(query: string): Promise<ScryfallCard | null> {
  const upstream = await scryfallFetch(SCRYFALL_API + "/cards/named?" + new URLSearchParams({ fuzzy: query }).toString());
  assertScryfallAvailable(upstream);
  if (upstream.status === 404 || upstream.status === 400) return null;
  if (!upstream.ok) throw new ScryfallError(upstream.status);
  return (await upstream.json()) as ScryfallCard;
}

async function collectionByName(names: string[]): Promise<ScryfallCard[]> {
  if (!names.length) return [];
  const upstream = await scryfallFetch(SCRYFALL_API + "/cards/collection", {
    method: "POST",
    body: JSON.stringify({ identifiers: names.slice(0, 20).map((name) => ({ name })) }),
  });
  assertScryfallAvailable(upstream);
  if (!upstream.ok) return [];
  const body = (await upstream.json()) as { data?: ScryfallCard[] };
  const order = new Map(names.map((name, index) => [name.toLowerCase(), index]));
  return (body.data ?? []).sort(
    (a, b) => (order.get(a.name.toLowerCase()) ?? 99) - (order.get(b.name.toLowerCase()) ?? 99),
  );
}

const lookupSchema = z.object({
  names: z.array(z.string().trim().min(1).max(200)).min(1).max(250),
});

const inDeckCombosSchema = z.object({
  commander: z.string().trim().min(1).max(200),
  cards: z.array(z.string().trim().min(1).max(200)).max(150),
});

// Scryfall asks for at most ~10 requests per second: space every request we send
// (from any route) at least 110 ms apart.
const SCRYFALL_MIN_GAP_MS = 110;
let scryfallGate: Promise<void> = Promise.resolve();
function waitForScryfallSlot(): Promise<void> {
  const turn = scryfallGate.then(() => new Promise<void>((resolve) => setTimeout(resolve, SCRYFALL_MIN_GAP_MS)));
  scryfallGate = turn;
  return turn;
}

async function scryfallFetch(url: string, init?: RequestInit) {
  await waitForScryfallSlot();
  return fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------
  const authLimiter = rateLimit(30, 15 * 60 * 1000);

  app.post("/api/auth/register", authLimiter, async (req, res, next) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    try {
      const existing = await storage.getUserByUsername(parsed.data.username);
      if (existing) {
        return res.status(409).json({ error: "That username is already taken." });
      }
      const user = await storage.createUser({
        username: parsed.data.username,
        password: await hashPassword(parsed.data.password),
      });
      const publicUser = toPublicUser(user);
      req.login(publicUser, (error) => {
        if (error) return next(error);
        return res.status(201).json(publicUser);
      });
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/auth/login", authLimiter, (req, res, next) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    req.body = parsed.data;
    passport.authenticate(
      "local",
      (error: unknown, user: PublicUser | false) => {
        if (error) return next(error);
        if (!user) return res.status(401).json({ error: "Incorrect username or password." });
        req.login(user, (loginError) => {
          if (loginError) return next(loginError);
          return res.json(user);
        });
      },
    )(req, res, next);
  });

  app.post("/api/auth/logout", (req, res, next) => {
    req.logout((error) => {
      if (error) return next(error);
      req.session.destroy(() => {
        res.clearCookie("cf.sid");
        res.status(204).end();
      });
    });
  });

  app.get("/api/auth/me", (req, res) => {
    if (!req.isAuthenticated() || !req.user) {
      return res.status(401).json({ error: "Not signed in." });
    }
    return res.json(currentUser(req));
  });

  // -------------------------------------------------------------------------
  // Combos (Commander Spellbook)
  // -------------------------------------------------------------------------
  // Search the maintained Commander Spellbook catalog for infinite combos
  // that fit the selected commander's full color identity.
  app.get("/api/combos", async (req, res) => {
    const rawColors = req.query.colors;
    if (typeof rawColors !== "string" || /[^WUBRG]/i.test(rawColors)) {
      return res.status(400).json({ error: "Provide a valid commander color identity." });
    }

    const commanderColors = new Set(rawColors.toUpperCase());
    const colorIdentity = "WUBRG"
      .split("")
      .filter((color) => commanderColors.has(color))
      .join("")
      .toLowerCase() || "c";

    const rawCommanderName = req.query.commanderName;
    if (
      typeof rawCommanderName !== "string" ||
      rawCommanderName.trim().length === 0 ||
      rawCommanderName.trim().length > 120
    ) {
      return res.status(400).json({ error: "Provide the selected commander's name." });
    }
    const commanderName = rawCommanderName.trim().replace(/\s+/g, " ");
    const escapedCommanderName = commanderName
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"');

    const rawOffset = req.query.offset ?? "0";
    if (typeof rawOffset !== "string" || !/^\d+$/.test(rawOffset)) {
      return res.status(400).json({ error: "The combo page offset must be a non-negative integer." });
    }
    const offset = Number(rawOffset);
    if (!Number.isSafeInteger(offset) || offset > 10_000_000) {
      return res.status(400).json({ error: "The combo page offset is out of range." });
    }

    const rawSearch = req.query.search ?? "";
    if (typeof rawSearch !== "string" || rawSearch.trim().length > 80) {
      return res.status(400).json({ error: "Search by a card name using 80 characters or fewer." });
    }
    const search = rawSearch.trim().replace(/\s+/g, " ");

    const queryParts = [
      `ci<=${colorIdentity}`,
      "result:infinite",
      "legal:commander",
      `(-is:commander OR commander:"${escapedCommanderName}")`,
    ];
    if (search) {
      const escapedSearch = search
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"');
      queryParts.push(`card:"${escapedSearch}"`);
    }

    const params = new URLSearchParams({
      q: queryParts.join(" "),
      count: "true",
      groupByCombo: "true",
      limit: String(COMBO_PAGE_SIZE),
      offset: String(offset),
      ordering: "-popularity",
    });

    res.locals.suppressResponseBodyLogging = true;
    try {
      const upstreamResponse = await fetch(
        `${COMMANDER_SPELLBOOK_VARIANTS_URL}?${params.toString()}`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": USER_AGENT,
          },
          signal: AbortSignal.timeout(15_000),
        },
      );

      if (upstreamResponse.status === 429) {
        const retryAfter = upstreamResponse.headers.get("retry-after");
        if (retryAfter) res.setHeader("Retry-After", retryAfter);
        return res.status(429).json({
          error: "The combo catalog is temporarily rate-limiting requests. Please wait and retry.",
        });
      }
      if (!upstreamResponse.ok) {
        return res.status(502).json({ error: "The combo catalog could not be reached." });
      }

      const page = (await upstreamResponse.json()) as SpellbookVariantPage;
      if (!Array.isArray(page.results)) {
        return res.status(502).json({ error: "The combo catalog returned an unexpected response." });
      }

      const results = page.results
        // Defense in depth: never suggest combos outside the commander's identity.
        .filter((variant) => withinIdentity(variant.identity, commanderColors))
        .map((variant, index) => {
        const setupRequirements = [
          variant.manaNeeded ? `Mana needed: ${variant.manaNeeded}` : "",
          variant.notablePrerequisites ?? "",
          variant.easyPrerequisites ?? "",
          ...(variant.requires ?? []).map((requirement) => {
            const name = requirement.card?.name ?? requirement.template?.name;
            if (!name) return "";
            const requirementName = requirement.quantity && requirement.quantity > 1
              ? `${requirement.quantity} × ${name}`
              : name;
            return requirement.mustBeCommander
              ? `${requirementName} (must be your commander)`
              : requirementName;
          }),
        ].filter((requirement, position, all) =>
          requirement.length > 0 && all.indexOf(requirement) === position,
        );

        return {
          id: variant.id ?? `result-${offset + index}`,
          identity: variant.identity ?? "",
          cards: (variant.uses ?? []).flatMap((use) =>
            use.card?.name
              ? [{
                  name: use.card.name,
                  quantity: use.quantity ?? 1,
                  mustBeCommander: use.mustBeCommander ?? false,
                }]
              : [],
          ),
          outcomes: (variant.produces ?? []).flatMap((production) =>
            production.feature?.name
              ? [{
                  name: production.feature.name,
                  quantity: production.quantity ?? 1,
                }]
              : [],
          ),
          setupRequirements,
          steps: variant.description ?? "",
          popularity: variant.popularity ?? null,
          variantCount: variant.variantCount ?? 1,
        };
      });

      return res.json({
        count: typeof page.count === "number" ? page.count : null,
        offset,
        limit: COMBO_PAGE_SIZE,
        hasNext: Boolean(page.next),
        hasPrevious: Boolean(page.previous),
        results,
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      return res
        .status(isTimeout ? 504 : 502)
        .json({ error: "The combo catalog request failed. Please try again." });
    }
  });
  

  // Find the combos that are already fully inside a deck. Used for bracket checks.
  app.post("/api/combos/in-deck", async (req, res) => {
    const parsed = inDeckCombosSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    res.locals.suppressResponseBodyLogging = true;
    try {
      const upstream = await fetch(COMMANDER_SPELLBOOK_FIND_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({
          commanders: [{ card: parsed.data.commander, quantity: 1 }],
          main: parsed.data.cards.map((card) => ({ card, quantity: 1 })),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: "The combo catalog could not be reached." });
      }
      const body = (await upstream.json()) as { results?: { included?: SpellbookVariant[] } };
      const included = body.results?.included ?? [];
      const twoCardInfinite: TwoCardCombo[] = included
        .filter((variant) => {
          const pieces = (variant.uses ?? []).reduce((sum, use) => sum + (use.quantity ?? 1), 0);
          const outcomes = (variant.produces ?? []).map((p) => p.feature?.name ?? "");
          return pieces === 2 && outcomes.some((name) => /infinite|win the game/i.test(name));
        })
        .map((variant) => ({
          id: variant.id ?? "",
          cards: (variant.uses ?? []).flatMap((use) => (use.card?.name ? [use.card.name] : [])),
          outcomes: (variant.produces ?? []).flatMap((p) => (p.feature?.name ? [p.feature.name] : [])),
          bracketTag: variant.bracketTag ?? null,
          manaValueNeeded: variant.manaValueNeeded ?? null,
        }));
      return res.json({ totalIncluded: included.length, twoCardInfinite });
    } catch {
      return res.status(502).json({ error: "The combo catalog request failed. Please try again." });
    }
  });

  // -------------------------------------------------------------------------
  // Cards (Scryfall)
  // -------------------------------------------------------------------------

  // Search Commander-legal cards inside a color identity.
  app.get("/api/cards/search", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const colors = typeof req.query.colors === "string" ? req.query.colors.toUpperCase() : "";
    const page = typeof req.query.page === "string" && /^\d{1,3}$/.test(req.query.page) ? req.query.page : "1";
    if (q.length < 2 || q.length > 100) {
      return res.status(400).json({ error: "Search with 2 to 100 characters." });
    }
    if (/[^WUBRG]/.test(colors)) {
      return res.status(400).json({ error: "Invalid color identity." });
    }
    const identity = colors.toLowerCase() || "c";
    const params = new URLSearchParams({
      q: "(" + q + ") legal:commander game:paper id<=" + identity,
      order: "edhrec",
      unique: "cards",
      page,
    });
    res.locals.suppressResponseBodyLogging = true;
    try {
      const upstream = await scryfallFetch(SCRYFALL_API + "/cards/search?" + params.toString());
      if (upstream.status === 404) {
        return res.json({ total: 0, hasMore: false, cards: [] });
      }
      if (upstream.status === 400) {
        const body = (await upstream.json().catch(() => ({}))) as { details?: string };
        return res.status(400).json({ error: body.details ?? "Scryfall couldn't understand that search." });
      }
      if (!upstream.ok) {
        return res.status(502).json({ error: "Scryfall could not be reached." });
      }
      const body = (await upstream.json()) as {
        total_cards?: number;
        has_more?: boolean;
        data?: ScryfallCard[];
      };
      return res.json({
        total: body.total_cards ?? 0,
        hasMore: Boolean(body.has_more),
        cards: (body.data ?? []).slice(0, 60).map(normalizeScryfallCard),
      });
    } catch {
      return res.status(502).json({ error: "The card search failed. Please try again." });
    }
  });

  // Match noisy text (OCR from the Card Scanner, or typed by hand) to real cards.
  //   GET /api/cards/match?q=Sol%20Rimg[&alts=1]
  // -> { query, confidence (0-1), confident, match, alternates }
  // Tries Scryfall fuzzy matching on the text and trimmed variants of it, then
  // autocomplete, and returns a few alternates when unsure (or when alts=1).
  const matchLimiter = rateLimit(
    120,
    60 * 1000,
    "You're scanning very fast. Please wait a few seconds and try again.",
  );
  app.get("/api/cards/match", matchLimiter, async (req, res) => {
    const parsed = matchQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: "Provide the card text to match in ?q=." });
    const query = normalizeOcrText(parsed.data.q);
    if (query.length < 2) {
      return res.status(400).json({ error: "That doesn't look like a card name. Try again or type it." });
    }
    res.locals.suppressResponseBodyLogging = true;
    try {
      const variants = queryVariants(query);
      let best: ScryfallCard | null = null;
      for (const variant of variants.slice(0, 4)) {
        best = await fuzzyCard(variant);
        if (best) break;
      }

      const score = (name: string) => Math.max(...variants.map((variant) => cardNameSimilarity(variant, name)));
      const wantAlternates = parsed.data.alts === "1";
      let suggestions: string[] = [];
      const addSuggestions = (names: string[]) => {
        for (const name of names) if (!suggestions.includes(name)) suggestions.push(name);
      };
      if (!best || score(best.name) < 0.95 || wantAlternates) {
        addSuggestions(await autocompleteNames(variants[0] ?? query));
      }
      if (!best && !suggestions.some((name) => score(name) >= CONFIDENT_MATCH)) {
        // Misread text: autocomplete on the start of the name and on its longest word.
        const first = variants[0] ?? query;
        const tokens = first.split(" ");
        const probes = [
          tokens[0],
          first.slice(0, Math.max(3, Math.ceil(first.length * 0.6))),
          [...tokens].sort((a, b) => b.length - a.length)[0],
        ].filter((probe, index, all) => probe && probe.length >= 3 && probe !== first && all.indexOf(probe) === index);
        for (const probe of probes) {
          addSuggestions(await autocompleteNames(probe));
          if (suggestions.some((name) => score(name) >= CONFIDENT_MATCH)) break;
        }
      }
      suggestions.sort((a, b) => score(b) - score(a));

      if (!best && suggestions.length && score(suggestions[0]) >= 0.45) {
        best = await fuzzyCard(suggestions[0]);
        if (!best) best = (await collectionByName([suggestions[0]]))[0] ?? null;
      }

      if (!best) {
        return res.json({ query, confidence: 0, confident: false, match: null, alternates: [] });
      }

      const confidence = score(best.name);
      const confident = confidence >= CONFIDENT_MATCH;
      let alternates: LookupCard[] = [];
      if (!confident || wantAlternates) {
        const names = suggestions
          .filter((name) => name.toLowerCase() !== best!.name.toLowerCase())
          .slice(0, 4);
        alternates = (await collectionByName(names)).map(normalizeScryfallCard);
      }
      return res.json({
        query,
        confidence: Math.round(confidence * 100) / 100,
        confident,
        match: normalizeScryfallCard(best),
        alternates,
      });
    } catch (error) {
      if (error instanceof ScryfallError && error.status === 429) {
        res.setHeader("Retry-After", "5");
        return res.status(429).json({ error: "Scryfall is busy right now. Wait a few seconds and scan again." });
      }
      return res.status(502).json({ error: "Scryfall could not be reached. Please try again." });
    }
  });

  // Look up exact cards by name (prices, CMC, purchase links, legality).
  app.post("/api/cards/lookup", async (req, res) => {
    const parsed = lookupSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const unique = Array.from(new Set(parsed.data.names));
    res.locals.suppressResponseBodyLogging = true;
    try {
      const found: ScryfallCard[] = [];
      const notFound: string[] = [];
      for (let i = 0; i < unique.length; i += 75) {
        const chunk = unique.slice(i, i + 75);
        const upstream = await scryfallFetch(SCRYFALL_API + "/cards/collection", {
          method: "POST",
          body: JSON.stringify({ identifiers: chunk.map((name) => ({ name })) }),
        });
        if (!upstream.ok) {
          return res.status(502).json({ error: "Scryfall could not be reached." });
        }
        const body = (await upstream.json()) as {
          data?: ScryfallCard[];
          not_found?: { name?: string }[];
        };
        found.push(...(body.data ?? []));
        notFound.push(...(body.not_found ?? []).flatMap((item) => (item.name ? [item.name] : [])));
        if (i + 75 < unique.length) await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return res.json({ cards: found.map(normalizeScryfallCard), notFound });
    } catch {
      return res.status(502).json({ error: "The card lookup failed. Please try again." });
    }
  });

  // -------------------------------------------------------------------------
  // Decks (signed-in users only, scoped to their own decks)
  // -------------------------------------------------------------------------

  app.get("/api/decks", requireAuth, async (req, res, next) => {
    try {
      res.json(await storage.getDecks(currentUser(req).id));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/decks/:id", requireAuth, async (req, res, next) => {
    try {
      const id = deckIdSchema.safeParse(req.params.id);
      if (!id.success) return res.status(404).json({ error: "Deck not found." });
      const deck = await storage.getDeck(id.data, currentUser(req).id);
      if (!deck) return res.status(404).json({ error: "Deck not found." });
      res.json(deck);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/decks", requireAuth, async (req, res, next) => {
    const parsed = insertDeckSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error, "Invalid deck data");
    try {
      const deck = await storage.createDeck(currentUser(req).id, parsed.data);
      res.status(201).json(deck);
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/decks/:id", requireAuth, async (req, res, next) => {
    const patch = updateDeckSchema.safeParse(req.body);
    if (!patch.success) return sendZodError(res, patch.error, "Invalid deck data");
    try {
      const userId = currentUser(req).id;
      const existing = await storage.getDeck(req.params.id, userId);
      if (!existing) return res.status(404).json({ error: "Deck not found." });
      const merged = fullDeckSchema.safeParse({ ...pickDeckFields(existing), ...patch.data });
      if (!merged.success) return sendZodError(res, merged.error, "Invalid deck data");
      const deck = await storage.updateDeck(existing.id, userId, merged.data);
      if (!deck) return res.status(404).json({ error: "Deck not found." });
      res.json(deck);
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/decks/:id", requireAuth, async (req, res, next) => {
    try {
      const deleted = await storage.deleteDeck(req.params.id, currentUser(req).id);
      if (!deleted) return res.status(404).json({ error: "Deck not found." });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // Unknown API routes get a JSON 404 instead of the SPA's index.html.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  return httpServer;
}

function pickDeckFields(deck: Deck) {
  return {
    name: deck.name,
    commanderId: deck.commanderId,
    commanderName: deck.commanderName,
    commanderImage: deck.commanderImage,
    commanderColors: deck.commanderColors,
    bracketLevel: deck.bracketLevel,
    cards: deck.cards,
    checkedCards: deck.checkedCards,
  };
}
