/**
 * Helpers for turning noisy OCR text into Scryfall lookups. Shared by the
 * server route (which talks to Scryfall) and the scanner page.
 */

/** Strips OCR junk (mana symbols, stray punctuation) but keeps real card-name characters. */
export function normalizeOcrText(raw: string): string {
  return raw
    .replace(/[\u2018\u2019`\u00B4]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[^A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF'\-, ]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s'\-,]+|[\s'\-,]+$/g, "")
    .trim()
    .slice(0, 100);
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return prev[b.length];
}

/** 0..1 similarity ignoring case, accents and punctuation. */
export function nameSimilarity(a: string, b: string): number {
  const x = fold(a);
  const y = fold(b);
  const longest = Math.max(x.length, y.length);
  if (longest === 0) return 0;
  return 1 - levenshtein(x, y) / longest;
}

/** Best similarity between the query and a card name or any of its faces ("A // B"). */
export function cardNameSimilarity(query: string, cardName: string): number {
  const faces = cardName.split("//").map((face) => face.trim());
  return Math.max(nameSimilarity(query, cardName), ...faces.map((face) => nameSimilarity(query, face)));
}

/**
 * Query variants to try, best first: the full text, then versions with
 * short junk tokens (mana-cost leftovers) trimmed from either end.
 */
export function queryVariants(text: string): string[] {
  const clean = normalizeOcrText(text);
  if (clean.length < 2) return [];
  const tokens = clean.split(" ");
  const out = [clean];
  const isJunk = (token: string) => fold(token).length <= 2;
  let trimmed = tokens.slice();
  for (let i = 0; i < 2; i++) {
    if (trimmed.length > 1 && isJunk(trimmed[trimmed.length - 1])) {
      trimmed = trimmed.slice(0, -1);
      out.push(trimmed.join(" "));
    }
  }
  let lead = tokens.slice();
  if (lead.length > 1 && isJunk(lead[0])) {
    lead = lead.slice(1);
    out.push(lead.join(" "));
    if (lead.length > 1 && isJunk(lead[lead.length - 1])) out.push(lead.slice(0, -1).join(" "));
  }
  return Array.from(new Set(out.filter((value) => value.length >= 2)));
}
