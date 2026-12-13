/**
 * Pure image helpers (no DOM) that make a card's title bar easier for
 * Tesseract to read: grayscale, contrast stretch, and binarisation that always
 * ends up as dark text on a white background, whatever the frame colour.
 */

export interface RawImage {
  /** RGBA bytes, 4 per pixel. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export function toGray({ data, width, height }: RawImage): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
  }
  return gray;
}

/** Stretches the 2nd–98th percentile of the brightness range to 0–255. */
export function stretchContrast(gray: Uint8ClampedArray): Uint8ClampedArray {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const lowTarget = gray.length * 0.02;
  const highTarget = gray.length * 0.98;
  let lo = 0;
  let hi = 255;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lo = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      hi = v;
      break;
    }
  }
  const range = Math.max(1, hi - lo);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = ((gray[i] - lo) * 255) / range;
  return out;
}

export function otsuThreshold(gray: Uint8ClampedArray): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let threshold = 127;
  for (let v = 0; v < 256; v++) {
    weightB += hist[v];
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += v * hist[v];
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const between = weightB * weightF * (meanB - meanF) ** 2;
    if (between > best) {
      best = between;
      threshold = v;
    }
  }
  return threshold;
}

/** Makes the minority colour black: title text always covers less area than its bar. */
function textBlackOnWhite(binary: Uint8ClampedArray): Uint8ClampedArray {
  let dark = 0;
  for (let i = 0; i < binary.length; i++) if (binary[i] === 0) dark++;
  if (dark > binary.length / 2) {
    for (let i = 0; i < binary.length; i++) binary[i] = binary[i] === 0 ? 255 : 0;
  }
  return binary;
}

export function otsuBinarize(gray: Uint8ClampedArray): Uint8ClampedArray {
  const t = otsuThreshold(gray);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = gray[i] > t ? 255 : 0;
  return textBlackOnWhite(out);
}

/** Local-mean threshold (integral image) – copes with gradients and textured title bars. */
export function adaptiveBinarize(
  gray: Uint8ClampedArray,
  width: number,
  height: number,
  windowSize = 31,
  bias = 0.92,
): Uint8ClampedArray {
  const w1 = width + 1;
  const integral = new Float64Array(w1 * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    for (let x = 1; x <= width; x++) {
      rowSum += gray[(y - 1) * width + (x - 1)];
      integral[y * w1 + x] = integral[(y - 1) * w1 + x] + rowSum;
    }
  }
  const half = windowSize >> 1;
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height, y + half + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width, x + half + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum =
        integral[y1 * w1 + x1] - integral[y0 * w1 + x1] - integral[y1 * w1 + x0] + integral[y0 * w1 + x0];
      out[y * width + x] = gray[y * width + x] < (sum / area) * bias ? 0 : 255;
    }
  }
  return textBlackOnWhite(out);
}

/**
 * Erases the title bar's outline: ink blobs that run across a big part of the
 * width, plus anything touching the left/right edges (bar ends, mana symbols).
 */
export function removeBorderBlobs(binary: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = binary.slice();
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  for (let start = 0; start < out.length; start++) {
    if (out[start] !== 0 || seen[start]) continue;
    const members: number[] = [];
    let minX = width;
    let maxX = 0;
    let touchesSide = false;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const index = stack.pop()!;
      members.push(index);
      const x = index % width;
      const y = (index - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (x === 0 || x === width - 1) touchesSide = true;
      if (x > 0 && out[index - 1] === 0 && !seen[index - 1]) (seen[index - 1] = 1), stack.push(index - 1);
      if (x < width - 1 && out[index + 1] === 0 && !seen[index + 1]) (seen[index + 1] = 1), stack.push(index + 1);
      if (y > 0 && out[index - width] === 0 && !seen[index - width]) (seen[index - width] = 1), stack.push(index - width);
      if (y < height - 1 && out[index + width] === 0 && !seen[index + width]) (seen[index + width] = 1), stack.push(index + width);
    }
    const spanned = (maxX - minX + 1) / width;
    if (touchesSide || spanned >= 0.4) for (const index of members) out[index] = 255;
  }
  return out;
}

/** Adds a solid border; Tesseract reads line edges much better with a margin. */
export function padGray(
  gray: Uint8ClampedArray,
  width: number,
  height: number,
  pad: number,
  value = 255,
): RawImage & { gray: Uint8ClampedArray } {
  const w = width + pad * 2;
  const h = height + pad * 2;
  const out = new Uint8ClampedArray(w * h).fill(value);
  for (let y = 0; y < height; y++) {
    out.set(gray.subarray(y * width, (y + 1) * width), (y + pad) * w + pad);
  }
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    data[p] = data[p + 1] = data[p + 2] = out[i];
    data[p + 3] = 255;
  }
  return { gray: out, data, width: w, height: h };
}

export interface OcrVariant {
  name: "binary" | "adaptive" | "contrast";
  image: RawImage;
}

/** The preprocessed versions of a title-bar crop, in the order we try them. */
export function buildOcrVariants(image: RawImage): OcrVariant[] {
  const stretched = stretchContrast(toGray(image));
  const { width, height } = image;
  const pad = 14;
  const make = (name: OcrVariant["name"], gray: Uint8ClampedArray, value: number): OcrVariant => {
    const { data, width: w, height: h } = padGray(gray, width, height, pad, value);
    return { name, image: { data, width: w, height: h } };
  };
  return [
    make("binary", removeBorderBlobs(otsuBinarize(stretched), width, height), 255),
    make("adaptive", removeBorderBlobs(adaptiveBinarize(stretched, width, height), width, height), 255),
    make("contrast", stretched, 255),
  ];
}
