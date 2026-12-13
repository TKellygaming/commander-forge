import type { LookupCard } from "@shared/cards";
import { ApiError } from "@/lib/queryClient";
import { readTitleRegion, type PixelRect } from "@/lib/ocr";

export interface MatchResponse {
  query: string;
  /** 0–1 similarity between what we read and the matched card's name. */
  confidence: number;
  confident: boolean;
  match: LookupCard | null;
  alternates: LookupCard[];
}

// Remember answers so auto-scan reading the same text again doesn't hit Scryfall again.
const matchCache = new Map<string, MatchResponse>();

/** Asks our server (which asks Scryfall) which card some noisy text means. */
export async function matchCard(text: string, options: { alternates?: boolean; signal?: AbortSignal } = {}): Promise<MatchResponse> {
  const cacheKey = text.trim().toLowerCase() + (options.alternates ? "|alts" : "");
  const cached = matchCache.get(cacheKey);
  if (cached) return cached;
  const params = new URLSearchParams({ q: text });
  if (options.alternates) params.set("alts", "1");
  const res = await fetch("/api/cards/match?" + params.toString(), { signal: options.signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string }).error ?? "Card matching failed.");
  if (matchCache.size >= 200) matchCache.clear();
  matchCache.set(cacheKey, body as MatchResponse);
  return body as MatchResponse;
}

/** Where the card title sits inside a card (fractions of the card's width/height). */
export const TITLE_BOX = { x: 0.06, y: 0.036, w: 0.82, h: 0.068 } as const;
export const CARD_ASPECT = 5 / 7;

/** Vertical nudges (fraction of card height) tried when the first read fails. */
export const SHIFTS = [0, -0.012, 0.012, -0.024, 0.024] as const;

export function titleRect(card: PixelRect, shift = 0): PixelRect {
  return {
    x: card.x + card.w * TITLE_BOX.x,
    y: card.y + card.h * (TITLE_BOX.y + shift),
    w: card.w * TITLE_BOX.w,
    h: card.h * TITLE_BOX.h,
  };
}

/** Largest 5:7 card frame (about 90% of the height) centred in a container. */
export function guideRect(containerW: number, containerH: number): PixelRect {
  let h = containerH * 0.9;
  let w = h * CARD_ASPECT;
  if (w > containerW * 0.92) {
    w = containerW * 0.92;
    h = w / CARD_ASPECT;
  }
  return { x: (containerW - w) / 2, y: (containerH - h) / 2, w, h };
}

/** Maps a rectangle in an object-fit: cover container onto the video's own pixels. */
export function containerToVideoRect(
  rect: PixelRect,
  container: { width: number; height: number },
  video: { width: number; height: number },
): PixelRect {
  const scale = Math.max(container.width / video.width, container.height / video.height);
  const offsetX = (video.width * scale - container.width) / 2;
  const offsetY = (video.height * scale - container.height) / 2;
  return {
    x: (rect.x + offsetX) / scale,
    y: (rect.y + offsetY) / scale,
    w: rect.w / scale,
    h: rect.h / scale,
  };
}

/** The biggest 5:7 card inside an image, used for uploaded photos. */
export function fitCard(width: number, height: number): PixelRect[] {
  const whole: PixelRect = { x: 0, y: 0, w: width, h: height };
  const ratio = width / height;
  if (Math.abs(ratio - CARD_ASPECT) < 0.08) return [whole];
  let h = height * 0.96;
  let w = h * CARD_ASPECT;
  if (w > width * 0.96) {
    w = width * 0.96;
    h = w / CARD_ASPECT;
  }
  const centred: PixelRect = { x: (width - w) / 2, y: (height - h) / 2, w, h };
  return ratio < CARD_ASPECT ? [whole, centred] : [centred, whole];
}

function clampRect(rect: PixelRect, bounds: { width: number; height: number }): PixelRect | null {
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  const w = Math.min(bounds.width - x, rect.w - (x - rect.x));
  const h = Math.min(bounds.height - y, rect.h - (y - rect.y));
  return w >= 24 && h >= 8 ? { x, y, w, h } : null;
}

export interface ScanOutcome extends MatchResponse {
  /** What the OCR read for the winning attempt. */
  text: string;
}

export interface ScanOptions {
  shifts?: readonly number[];
  onStatus?: (status: string) => void;
  shouldStop?: () => boolean;
}

/**
 * Reads the title inside each candidate card frame (nudging the crop up and
 * down) and matches it with Scryfall until one match is confident. Returns the
 * best attempt, or null when nothing readable was found.
 */
export async function scanCardFrames(
  source: CanvasImageSource,
  bounds: { width: number; height: number },
  cards: PixelRect[],
  options: ScanOptions = {},
): Promise<ScanOutcome | null> {
  const shifts = options.shifts ?? SHIFTS;
  const tried = new Set<string>();
  let best: ScanOutcome | null = null;
  let attempt = 0;
  const total = cards.length * shifts.length;
  for (const card of cards) {
    for (const shift of shifts) {
      attempt += 1;
      if (options.shouldStop?.()) return best;
      const rect = clampRect(titleRect(card, shift), bounds);
      if (!rect) continue;
      options.onStatus?.(attempt === 1 ? "Reading the card name…" : "Trying again (" + attempt + "/" + total + ")…");
      const readings = await readTitleRegion(source, rect);
      for (const reading of readings.slice(0, 2)) {
        const key = reading.text.toLowerCase();
        if (tried.has(key)) continue;
        tried.add(key);
        options.onStatus?.("Matching “" + reading.text + "” on Scryfall…");
        const response = await matchCard(reading.text);
        if (response.match && (!best || response.confidence > best.confidence)) {
          best = { ...response, text: reading.text };
        }
        if (response.match && response.confident) return best;
      }
    }
  }
  return best;
}
