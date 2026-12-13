/**
 * Browser OCR for the Card Scanner. Tesseract.js is loaded lazily (dynamic
 * import) the first time a scan runs, so it never touches the main bundle.
 * The worker, wasm core and English model are served from our own origin
 * (/ocr/*, see vite.config.ts); if that fails we fall back to the public CDN.
 */
import type { Worker } from "tesseract.js";
import { normalizeOcrText } from "@shared/card-match";
import { buildOcrVariants, type RawImage } from "./ocr-preprocess";

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OcrReading {
  /** Cleaned text (letters, spaces, apostrophes, commas, hyphens). */
  text: string;
  /** Tesseract's own 0–100 confidence. */
  confidence: number;
  variant: string;
}

let enginePromise: Promise<Worker> | null = null;

function ownUrl(path: string): string {
  return new URL(path, window.location.origin).href;
}

/** Starts (once) and returns the shared Tesseract worker. */
export function loadOcrEngine(): Promise<Worker> {
  if (!enginePromise) {
    enginePromise = (async () => {
      const { createWorker, PSM } = await import("tesseract.js");
      let worker: Worker;
      try {
        worker = await createWorker("eng", 1, {
          workerPath: ownUrl("/ocr/worker.min.js"),
          corePath: ownUrl("/ocr/core"),
          langPath: ownUrl("/ocr/lang"),
          gzip: true,
        });
      } catch {
        worker = await createWorker("eng", 1);
      }
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
        preserve_interword_spaces: "1",
      });
      return worker;
    })();
    enginePromise.catch(() => {
      enginePromise = null;
    });
  }
  return enginePromise;
}

export async function releaseOcrEngine(): Promise<void> {
  const pending = enginePromise;
  enginePromise = null;
  if (!pending) return;
  try {
    await (await pending).terminate();
  } catch {
    // already gone
  }
}

function toCanvas(image: RawImage): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser can't process images.");
  context.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  return canvas;
}

const TARGET_LINE_HEIGHT = 90;
const MAX_LINE_WIDTH = 1600;

function letterCount(text: string): number {
  return (text.match(/[A-Za-z\u00C0-\u00FF]/g) ?? []).length;
}

/**
 * Crops the title region out of a video frame / photo, cleans it up and reads it.
 * Returns the readings best-first (empty when nothing readable was found).
 */
export async function readTitleRegion(source: CanvasImageSource, rect: PixelRect): Promise<OcrReading[]> {
  const scale = Math.min(MAX_LINE_WIDTH / rect.w, TARGET_LINE_HEIGHT / rect.h);
  const width = Math.max(32, Math.round(rect.w * scale));
  const height = Math.max(16, Math.round(rect.h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Your browser can't process images.");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);

  const worker = await loadOcrEngine();
  const readings: OcrReading[] = [];
  for (const variant of buildOcrVariants({ data: pixels.data, width, height })) {
    const { data } = await worker.recognize(toCanvas(variant.image));
    const text = normalizeOcrText(data.text ?? "");
    if (letterCount(text) < 3) continue;
    readings.push({ text, confidence: data.confidence ?? 0, variant: variant.name });
    // A clean first read is good enough – skip the other variants.
    if (variant.name === "binary" && (data.confidence ?? 0) >= 80 && letterCount(text) >= 4) break;
  }
  return readings.sort((a, b) => b.confidence - a.confidence);
}
