export type Provider = 'google-drive' | 'demo' | 'upload';

export interface Account {
  id: string;
  provider: Provider;
  label: string;
  email?: string;
  /** Lower number wins when two copies have equal quality. */
  priority: number;
  addedAt: string;
  lastScanAt?: string;
  tokens?: {
    refreshToken?: string;
    accessToken?: string;
    expiry?: number;
  };
  quota?: { usage: number; limit: number };
  demo?: boolean;
}

export interface Photo {
  id: string;
  accountId: string;
  /** Remote file id (Drive) or local storage key. */
  fileId: string;
  name: string;
  /** Human readable path, e.g. "My Drive / Travel / 2024". */
  folder: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  createdAt?: string;
  modifiedAt?: string;
  /** Difference hash, 16 hex chars. */
  pHash: string;
  contentHash: string;
  /** 0..1, from image stats. */
  sharpness: number;
  /** File name inside data/thumbs. */
  thumb: string;
  /** 12x12 grayscale signature, used as a second similarity signal. */
  signature?: number[] | null;
  /** Set on writes. Reads report `hasVector` and keep the vector in the database. */
  embedding?: number[] | null;
  hasVector?: boolean;
  ignored?: boolean;
  trashed?: boolean;
  sourceLabel?: string;
}

export interface QualityPart {
  label: string;
  score: number;
  weight: number;
  note: string;
}

export interface ScoredPhoto {
  photo: Photo;
  score: number;
  parts: QualityPart[];
}

export interface DuplicateGroup {
  id: string;
  kind: 'exact' | 'near';
  photos: Photo[];
  keep: ScoredPhoto;
  remove: ScoredPhoto[];
  reclaimable: number;
  similarity: number;
}
