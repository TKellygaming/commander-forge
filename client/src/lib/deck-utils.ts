import type { DeckCard } from "@shared/schema";
import { retailName } from "@shared/cards";

export interface ShoppingItem {
  name: string;
  buyName: string;
  quantity: number;
  set: string;
  priceUsd: number | null;
  priceEur: number | null;
  purchaseUris?: DeckCard["purchaseUris"];
  isCommander: boolean;
}

/** Commander first, then the 99 – one line per card name. */
export function buildShoppingItems(commander: DeckCard | null, cards: DeckCard[]): ShoppingItem[] {
  const list: ShoppingItem[] = [];
  const toItem = (card: DeckCard, isCommander: boolean): ShoppingItem => ({
    name: card.name,
    buyName: retailName(card),
    quantity: card.quantity,
    set: card.set,
    priceUsd: card.priceUsd,
    priceEur: card.priceEur,
    purchaseUris: card.purchaseUris,
    isCommander,
  });
  if (commander) list.push(toItem(commander, true));
  for (const card of cards) list.push(toItem(card, false));
  return list;
}

export function sumPrice(items: { quantity: number; priceUsd: number | null }[]): number {
  return items.reduce((sum, item) => sum + (item.priceUsd ?? 0) * item.quantity, 0);
}

export function sumPriceEur(items: { quantity: number; priceEur: number | null }[]): number {
  return items.reduce((sum, item) => sum + (item.priceEur ?? 0) * item.quantity, 0);
}

export function formatUsd(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function formatEur(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "EUR" });
}

/** "1 Sol Ring" lines. */
export function toDecklistLines(items: { quantity: number; buyName: string }[]): string[] {
  return items.map((item) => item.quantity + " " + item.buyName);
}

/** TCGplayer Mass Entry pre-filled with the given cards. */
export function tcgplayerMassEntryUrl(items: { quantity: number; buyName: string }[]): string {
  const params = new URLSearchParams({
    productline: "Magic",
    c: toDecklistLines(items).join("||"),
  });
  return "https://www.tcgplayer.com/massentry?" + params.toString();
}

/** Card Kingdom deck builder pre-filled with the given cards. */
export function cardKingdomBuilderUrl(items: { quantity: number; buyName: string }[]): string {
  const params = new URLSearchParams({ c: toDecklistLines(items).join("\r\n") });
  return "https://www.cardkingdom.com/builder?" + params.toString();
}

/**
 * Cardmarket has no pre-filled URL; its Wants page has an "Add Deck List"
 * import, so we copy the list to the clipboard and open the Wants page.
 */
export const CARDMARKET_WANTS_URL = "https://www.cardmarket.com/en/Magic/Wants";

export function downloadTextFile(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFilename(name: string): string {
  return (name.replace(/[^a-z0-9-_ ]/gi, "").trim().replace(/\s+/g, "-") || "deck").slice(0, 80);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Local draft (for decks that haven't been saved to an account yet)
// ---------------------------------------------------------------------------

export interface CommanderSelection {
  id: string;
  name: string;
  image: string;
  colors: string[];
}

export interface DeckDraft {
  version: 1;
  name: string;
  commander: CommanderSelection | null;
  bracketLevel: number;
  cards: DeckCard[];
  checkedCards: Record<string, boolean>;
}

const DRAFT_KEY = "commander-forge:draft:v1";

export function loadDraft(): DeckDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as DeckDraft;
    if (draft?.version !== 1 || !Array.isArray(draft.cards)) return null;
    return draft;
  } catch {
    return null;
  }
}

export function saveDraft(draft: DeckDraft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or disabled – drafts are best-effort.
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}
