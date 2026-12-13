import type { Deck } from "@shared/schema";
import { MAX_DECK_CARDS } from "@shared/schema";
import { cardCount, fitsColorIdentity, retailName, toDeckCard, type LookupCard } from "@shared/cards";
import { apiRequest } from "@/lib/queryClient";

// ---------------------------------------------------------------------------
// Session list of scanned cards (kept in sessionStorage so signing in doesn't lose it)
// ---------------------------------------------------------------------------

export interface ScannedEntry {
  key: string;
  card: LookupCard;
  quantity: number;
  scannedAt: number;
}

const STORAGE_KEY = "commander-forge:scanned:v1";

export function entryKey(card: Pick<LookupCard, "scryfallId" | "name">): string {
  return (card.scryfallId ?? card.name).toLowerCase();
}

export function loadScanned(): ScannedEntry[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScannedEntry[];
    return Array.isArray(parsed)
      ? parsed.filter((entry) => entry && entry.card && typeof entry.card.name === "string" && entry.quantity >= 1)
      : [];
  } catch {
    return [];
  }
}

export function saveScanned(entries: ScannedEntry[]) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Best effort only.
  }
}

/** Adds a card, or bumps the quantity when it was already scanned. */
export function addScanned(entries: ScannedEntry[], card: LookupCard): ScannedEntry[] {
  const key = entryKey(card);
  if (entries.some((entry) => entry.key === key)) {
    return entries.map((entry) => (entry.key === key ? { ...entry, quantity: Math.min(99, entry.quantity + 1) } : entry));
  }
  return [{ key, card, quantity: 1, scannedAt: Date.now() }, ...entries];
}

export function scannedTotals(entries: ScannedEntry[]) {
  let usd = 0;
  let eur = 0;
  let cards = 0;
  let unpriced = 0;
  for (const entry of entries) {
    cards += entry.quantity;
    if (entry.card.priceUsd === null) unpriced += entry.quantity;
    usd += (entry.card.priceUsd ?? 0) * entry.quantity;
    eur += (entry.card.priceEur ?? 0) * entry.quantity;
  }
  return { usd, eur, cards, unpriced };
}

/** "2 Sol Ring" lines, same format as the Builder's exports. */
export function scannedDecklistText(entries: ScannedEntry[]): string {
  return entries.map((entry) => entry.quantity + " " + retailName(entry.card)).join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Adding scanned cards to a deck (same rules as the Builder)
// ---------------------------------------------------------------------------

export interface DeckCheck {
  /** Reasons the card can't go into the deck. */
  blockers: string[];
  /** Non-blocking notes. */
  notes: string[];
}

export function checkForDeck(deck: Deck, card: LookupCard): DeckCheck {
  const blockers: string[] = [];
  const notes: string[] = [];
  const existing = deck.cards.find((item) => item.name.toLowerCase() === card.name.toLowerCase());
  if (card.name === deck.commanderName) blockers.push("It's your commander.");
  if (!card.legalInCommander) blockers.push("Not legal in Commander.");
  if (!fitsColorIdentity(card.colorIdentity, deck.commanderColors)) {
    blockers.push("Outside " + deck.name + "'s color identity.");
  }
  if (existing && !card.multipleAllowed) blockers.push("Already in this deck (Commander is singleton).");
  if (cardCount(deck.cards) >= MAX_DECK_CARDS) blockers.push("This deck already has " + MAX_DECK_CARDS + " cards.");
  if (existing && card.multipleAllowed) notes.push("Adds another copy (you have " + existing.quantity + ").");
  return { blockers, notes };
}

export interface AddResult {
  added: string[];
  skipped: string[];
  deck: Deck | null;
}

/** Re-reads the deck, adds every card that passes the checks, saves it once. */
export async function addCardsToDeck(
  deckId: string,
  items: { card: LookupCard; quantity?: number }[],
): Promise<AddResult> {
  const fresh = (await (await apiRequest("GET", "/api/decks/" + deckId)).json()) as Deck;
  const cards = fresh.cards.map((card) => ({ ...card }));
  const added: string[] = [];
  const skipped: string[] = [];
  for (const { card, quantity = 1 } of items) {
    const { blockers } = checkForDeck({ ...fresh, cards }, card);
    if (blockers.length) {
      skipped.push(card.name + " (" + blockers[0].replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) + ")");
      continue;
    }
    const room = MAX_DECK_CARDS - cardCount(cards);
    const existing = cards.find((item) => item.name.toLowerCase() === card.name.toLowerCase());
    if (existing) {
      // Only reachable for basic lands and "any number of" cards.
      existing.quantity = Math.min(99, existing.quantity + Math.min(quantity, room));
    } else {
      cards.push({ ...toDeckCard(card), quantity: card.multipleAllowed ? Math.min(quantity, room) : 1 });
    }
    added.push(card.name);
  }
  if (!added.length) return { added, skipped, deck: null };
  const res = await apiRequest("PATCH", "/api/decks/" + deckId, { cards });
  return { added, skipped, deck: (await res.json()) as Deck };
}
