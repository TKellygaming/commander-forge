import type { DeckCard } from "./schema";
import { GAME_CHANGERS } from "./brackets";

/** The subset of a Scryfall card object Commander Forge uses. */
export interface ScryfallCard {
  id: string;
  name: string;
  layout?: string;
  set?: string;
  type_line?: string;
  mana_cost?: string;
  cmc?: number;
  oracle_text?: string;
  color_identity?: string[];
  game_changer?: boolean;
  legalities?: Record<string, string>;
  prices?: Record<string, string | null | undefined>;
  image_uris?: { normal?: string; small?: string; art_crop?: string };
  card_faces?: {
    name?: string;
    mana_cost?: string;
    type_line?: string;
    oracle_text?: string;
    image_uris?: { normal?: string; small?: string; art_crop?: string };
  }[];
  purchase_uris?: { tcgplayer?: string; cardmarket?: string; cardhoarder?: string };
}

/** A card as returned by the Commander Forge card API. */
export type LookupCard = DeckCard & {
  legalInCommander: boolean;
  artCrop?: string;
};

const FRONT_FACE_LAYOUTS = new Set([
  "transform",
  "modal_dfc",
  "adventure",
  "flip",
  "meld",
  "reversible_card",
  "prepare",
]);

const COLORS = new Set(["W", "U", "B", "R", "G"]);

function toPrice(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeScryfallCard(card: ScryfallCard): LookupCard {
  const faces = card.card_faces ?? [];
  const front = faces[0];
  const typeLine = card.type_line ?? front?.type_line ?? "";
  const oracleText = (
    card.oracle_text ??
    faces.map((face) => face.oracle_text ?? "").filter(Boolean).join("\n//\n")
  ).slice(0, 4000);
  const manaCost =
    card.mana_cost ||
    faces.map((face) => face.mana_cost ?? "").filter(Boolean).join(" // ");
  const buyName =
    card.layout && FRONT_FACE_LAYOUTS.has(card.layout) && front?.name
      ? front.name
      : card.name;

  return {
    name: card.name,
    buyName,
    scryfallId: card.id,
    quantity: 1,
    set: (card.set ?? "").toUpperCase().slice(0, 12),
    typeLine: typeLine.slice(0, 300),
    manaCost: manaCost.slice(0, 120),
    cmc: typeof card.cmc === "number" ? card.cmc : 0,
    colorIdentity: (card.color_identity ?? []).filter((c): c is DeckCard["colorIdentity"][number] =>
      COLORS.has(c),
    ),
    priceUsd: toPrice(card.prices?.usd) ?? toPrice(card.prices?.usd_foil) ?? toPrice(card.prices?.usd_etched),
    priceEur: toPrice(card.prices?.eur) ?? toPrice(card.prices?.eur_foil),
    image: card.image_uris?.normal ?? front?.image_uris?.normal,
    artCrop: card.image_uris?.art_crop ?? front?.image_uris?.art_crop,
    purchaseUris: {
      tcgplayer: safeUrl(card.purchase_uris?.tcgplayer),
      cardmarket: safeUrl(card.purchase_uris?.cardmarket),
      cardhoarder: safeUrl(card.purchase_uris?.cardhoarder),
    },
    gameChanger: Boolean(card.game_changer) || GAME_CHANGERS.has(card.name),
    oracleText,
    multipleAllowed:
      /\bBasic\b/.test(typeLine) ||
      /A deck can have any number of cards named/i.test(oracleText) ||
      /A deck can have up to \w+ cards named/i.test(oracleText),
    legalInCommander: card.legalities?.commander === "legal",
  };
}

/** True when every color of the card is inside the commander's identity. */
export function fitsColorIdentity(
  cardIdentity: readonly string[],
  commanderColors: readonly string[],
): boolean {
  const allowed = new Set(commanderColors);
  return cardIdentity.every((color) => allowed.has(color));
}

export function isLand(card: Pick<DeckCard, "typeLine">): boolean {
  // Only the front face decides: modal DFC spell//land counts as a spell.
  return /\bLand\b/.test(card.typeLine.split("//")[0]);
}

export function cardCount(cards: readonly Pick<DeckCard, "quantity">[]): number {
  return cards.reduce((sum, card) => sum + card.quantity, 0);
}

/** Retail-friendly card name (front face for double-faced cards). */
export function retailName(card: Pick<DeckCard, "name" | "buyName">): string {
  return card.buyName || card.name;
}

/** Strips lookup-only fields so a card can be stored in a deck. */
export function toDeckCard(card: LookupCard | DeckCard): DeckCard {
  const { legalInCommander: _legal, artCrop: _art, ...rest } = card as LookupCard;
  return rest;
}

export const CARD_TYPE_ORDER = [
  "Creature",
  "Planeswalker",
  "Battle",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Land",
] as const;

/** Primary type used to group a decklist (front face only). */
export function primaryType(card: Pick<DeckCard, "typeLine">): string {
  const front = card.typeLine.split("//")[0];
  return CARD_TYPE_ORDER.find((type) => new RegExp("\\b" + type + "\\b").test(front)) ?? "Other";
}
