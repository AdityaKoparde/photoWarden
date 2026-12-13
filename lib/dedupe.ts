import type { DuplicateGroup, Photo, QualityPart, ScoredPhoto } from './types';
import { aspect, correlation, hamming } from './image';

const BIT_WEIGHTS = { resolution: 34, sharpness: 26, bitrate: 18, recency: 12, account: 10 };

export function qualityParts(photo: Photo, peers: Photo[], priority: number): QualityPart[] {
  const maxPixels = Math.max(...peers.map((p) => p.width * p.height), 1);
  const maxSharp = Math.max(...peers.map((p) => p.sharpness), 0.001);
  const maxBpp = Math.max(...peers.map((p) => p.size / Math.max(p.width * p.height, 1)), 0.001);
  const times = peers.map((p) => Date.parse(p.modifiedAt ?? p.createdAt ?? '') || 0);
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);

  const pixels = photo.width * photo.height;
  const resScore = Math.log10(pixels + 10) / Math.log10(maxPixels + 10);
  const sharpScore = photo.sharpness / maxSharp;
  const bpp = photo.size / Math.max(pixels, 1);
  const bitrateScore = Math.min(1, bpp / maxBpp);
  const time = Date.parse(photo.modifiedAt ?? photo.createdAt ?? '') || 0;
  const recencyScore = maxTime === minTime ? 1 : (time - minTime) / (maxTime - minTime);
  const accountScore = 1 - Math.min(1, (priority - 1) / 5);

  return [
    {
      label: 'Resolution',
      score: resScore,
      weight: BIT_WEIGHTS.resolution,
      note: `${photo.width}×${photo.height}`,
    },
    {
      label: 'Sharpness',
      score: sharpScore,
      weight: BIT_WEIGHTS.sharpness,
      note: `${Math.round(photo.sharpness * 100)}/100`,
    },
    {
      label: 'Data per pixel',
      score: bitrateScore,
      weight: BIT_WEIGHTS.bitrate,
      note: `${(bpp).toFixed(2)} B/px`,
    },
    {
      label: 'Newest copy',
      score: recencyScore,
      weight: BIT_WEIGHTS.recency,
      note: (photo.modifiedAt ?? photo.createdAt ?? '').slice(0, 10) || 'unknown date',
    },
    {
      label: 'Account order',
      score: accountScore,
      weight: BIT_WEIGHTS.account,
      note: `rank ${priority}`,
    },
  ];
}

export function scorePhoto(photo: Photo, peers: Photo[], priority: number): ScoredPhoto {
  const parts = qualityParts(photo, peers, priority);
  const score = parts.reduce((sum, p) => sum + p.score * p.weight, 0);
  return { photo, score, parts };
}

class UnionFind {
  private parent = new Map<string, string>();
  find(id: string): string {
    const p = this.parent.get(id);
    if (!p || p === id) return id;
    const root = this.find(p);
    this.parent.set(id, root);
    return root;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function similar(a: Photo, b: Photo): { same: boolean; score: number } {
  if (a.contentHash && a.contentHash === b.contentHash) return { same: true, score: 1 };
  const ar = aspect(a.width, a.height);
  const br = aspect(b.width, b.height);
  if (Math.abs(ar - br) / Math.max(ar, br) > 0.08) return { same: false, score: 0 };

  const distance = hamming(a.pHash, b.pHash);
  let score = 1 - distance / 64;
  if (distance <= 6) return { same: true, score };

  // A resized or recropped copy keeps the same light and dark layout,
  // so the coarse signature still lines up.
  if (a.signature && b.signature && a.signature.length && b.signature.length) {
    const strength = correlation(a.signature, b.signature);
    if (strength >= 0.94 && distance <= 26) return { same: true, score: strength };
  }
  if (distance <= 10 && a.width * a.height > 0 && b.width * b.height > 0) {
    const ratio = Math.min(a.width * a.height, b.width * b.height) / Math.max(a.width * a.height, b.width * b.height);
    if (ratio > 0.25) return { same: true, score };
  }

  if (a.embedding && b.embedding) {
    let dot = 0;
    for (let i = 0; i < a.embedding.length; i++) dot += a.embedding[i] * b.embedding[i];
    score = Math.max(score, dot);
    if (dot >= 0.975 && distance <= 22) return { same: true, score: dot };
  }
  return { same: false, score };
}

export function findDuplicates(photos: Photo[], priorities: Map<string, number>): DuplicateGroup[] {
  const active = photos.filter((p) => !p.ignored && !p.trashed);
  const uf = new UnionFind();
  const best = new Map<string, number>();

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const result = similar(active[i], active[j]);
      if (!result.same) continue;
      uf.union(active[i].id, active[j].id);
      const key = `${active[i].id}|${active[j].id}`;
      best.set(key, result.score);
    }
  }

  const buckets = new Map<string, Photo[]>();
  for (const photo of active) {
    const root = uf.find(photo.id);
    const list = buckets.get(root) ?? [];
    list.push(photo);
    buckets.set(root, list);
  }

  const groups: DuplicateGroup[] = [];
  for (const [root, list] of buckets) {
    if (list.length < 2) continue;
    const priority = (p: Photo) => priorities.get(p.accountId) ?? 99;
    const scored = list
      .map((p) => scorePhoto(p, list, priority(p)))
      .sort((a, b) => b.score - a.score || b.photo.size - a.photo.size);
    const keep = scored[0];
    const remove = scored.slice(1);
    const reclaimable = remove.reduce((sum, s) => sum + s.photo.size, 0);
    let similarity = 0;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const value = best.get(`${list[i].id}|${list[j].id}`) ?? 1;
        similarity = Math.max(similarity, value);
      }
    }
    const kind =
      list.every((p) => p.contentHash === list[0].contentHash) ? 'exact' : 'near';
    groups.push({
      id: root,
      kind,
      photos: list,
      keep,
      remove,
      reclaimable,
      similarity,
    });
  }

  return groups.sort((a, b) => b.reclaimable - a.reclaimable);
}
