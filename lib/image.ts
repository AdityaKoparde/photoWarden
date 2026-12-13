import crypto from 'node:crypto';
import sharp from 'sharp';

export interface ImageAnalysis {
  width: number;
  height: number;
  pHash: string;
  contentHash: string;
  sharpness: number;
  thumb: Buffer;
  fingerprint: number[];
}

/** 8x8 difference hash: 64 bits, written as 16 hex chars. */
export function differenceHash(raw: Buffer, width = 9, height = 8): string {
  let bits = '';
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width - 1; x++) {
      const left = raw[y * width + x];
      const right = raw[y * width + x + 1];
      bits += left > right ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

/** Coarse 12x12 grayscale signature, used for similarity as a second signal. */
async function signature(input: Buffer): Promise<number[]> {
  const raw = await sharp(input)
    .resize(12, 12, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();
  const mean = raw.reduce((sum, v) => sum + v, 0) / raw.length;
  return Array.from(raw, (v) => v - mean);
}

export async function analyzeImage(buffer: Buffer): Promise<ImageAnalysis> {
  const image = sharp(buffer, { failOn: 'none' });
  const meta = await image.metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;

  const raw = await sharp(buffer).resize(9, 8, { fit: 'fill' }).grayscale().raw().toBuffer();
  const stats = await sharp(buffer).stats();
  const sig = await signature(buffer);
  const thumb = await sharp(buffer)
    .rotate()
    .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 72 })
    .toBuffer();

  return {
    width,
    height,
    pHash: differenceHash(raw),
    contentHash: crypto.createHash('sha1').update(buffer).digest('hex'),
    sharpness: Math.max(0, Math.min(1, stats.sharpness ?? 0)),
    thumb,
    fingerprint: sig,
  };
}

export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    let v = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (v) {
      distance += v & 1;
      v >>= 1;
    }
  }
  return distance;
}

export function correlation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

export function aspect(width: number, height: number) {
  if (!width || !height) return 1;
  return width / height;
}
