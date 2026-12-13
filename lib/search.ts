import type { Account, Photo } from './types';
import { embedText } from './ai';
import { ensureSchema, query } from './db';
import { mapPhoto, PHOTO_COLUMNS, type PhotoRow } from './store';

export interface Hit {
  photo: Photo;
  score: number;
  semantic: number;
  keyword: number;
}

export interface SearchResult {
  mode: 'semantic' | 'keyword';
  hits: Hit[];
  accountMap: Record<string, { label: string; provider: string; email?: string }>;
}

type Row = PhotoRow & { similarity?: number };

/** Semantic search runs in Postgres with pgvector; keyword search runs beside it. */
export async function searchLibrary(term: string, accounts: Account[]): Promise<SearchResult> {
  const q = term.trim();
  const words = q.toLowerCase().split(/\s+/).filter((word) => word.length > 1);
  const vector = await embedText(q);
  const mode: 'semantic' | 'keyword' = vector ? 'semantic' : 'keyword';

  await ensureSchema();

  const accountMap: Record<string, { label: string; provider: string; email?: string }> = {};
  for (const account of accounts) {
    accountMap[account.id] = {
      label: account.label,
      provider: account.provider,
      email: account.email,
    };
  }

  const collected = new Map<string, { photo: Photo; similarity: number }>();

  if (vector) {
    const rows = await query<Row>(
      `SELECT ${PHOTO_COLUMNS}, 1 - (p.embedding <=> $1::vector) AS similarity
       FROM photos p
       WHERE p.trashed = false AND p.embedding IS NOT NULL
       ORDER BY p.embedding <=> $1::vector
       LIMIT 80`,
      [`[${vector.join(',')}]`],
    );
    for (const row of rows) {
      collected.set(row.id, { photo: mapPhoto(row), similarity: Number(row.similarity ?? 0) });
    }
  }

  if (words.length) {
    const patterns = words.map((word) => `%${word}%`);
    const rows = await query<Row>(
      `SELECT ${PHOTO_COLUMNS} FROM photos p
       WHERE p.trashed = false
         AND (p.name ILIKE ANY($1) OR p.folder ILIKE ANY($1) OR COALESCE(p.source_label, '') ILIKE ANY($1))
       LIMIT 120`,
      [patterns],
    );
    for (const row of rows) {
      if (!collected.has(row.id)) collected.set(row.id, { photo: mapPhoto(row), similarity: 0 });
    }
  }

  const hits: Hit[] = [];
  for (const { photo, similarity } of collected.values()) {
    const hay = `${photo.name} ${photo.folder} ${photo.sourceLabel ?? ''}`.toLowerCase();
    const keyword = words.length
      ? words.filter((word) => hay.includes(word)).length / words.length
      : 0;
    const semantic = Math.max(0, similarity);

    let score: number;
    if (mode === 'semantic') {
      score = semantic * 0.9 + keyword * 0.1;
      if (semantic < 0.21 && keyword === 0) continue;
    } else {
      if (keyword === 0) continue;
      score = keyword;
    }
    hits.push({ photo, score, semantic, keyword });
  }

  hits.sort((a, b) => b.score - a.score || b.photo.size - a.photo.size);
  return { mode, hits: hits.slice(0, 60), accountMap };
}

/** Strip hashes and vectors before sending a photo to the browser. */
export function publicPhoto(photo: Photo) {
  const { embedding, signature, contentHash, pHash, hasVector, ...rest } = photo;
  return {
    ...rest,
    hasEmbedding: Boolean(photo.hasVector || embedding),
    fingerprint: pHash.slice(0, 8),
  };
}
