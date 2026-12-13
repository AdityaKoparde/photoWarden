export type Tab = 'library' | 'duplicates' | 'accounts';

export interface AccountView {
  id: string;
  provider: 'google-drive' | 'demo' | 'upload';
  label: string;
  email?: string;
  priority: number;
  addedAt: string;
  lastScanAt?: string;
  quota?: { usage: number; limit: number };
  connected: boolean;
  demo?: boolean;
}

export interface PhotoView {
  id: string;
  accountId: string;
  fileId: string;
  name: string;
  folder: string;
  mime?: string;
  size: number;
  width: number;
  height: number;
  createdAt?: string;
  modifiedAt?: string;
  thumb: string;
  ignored?: boolean;
  sourceLabel?: string;
  hasEmbedding?: boolean;
  fingerprint?: string;
}

export interface StateView {
  accounts: AccountView[];
  counts?: Record<string, number>;
  stats: {
    photos: number;
    accounts: number;
    groups: number;
    wastedBytes: number;
    totalBytes: number;
    embedded: number;
  };
  model: { state: string; model: string; error?: string };
  googleConfigured: boolean;
  passwordProtected?: boolean;
}

export interface QualityPart {
  label: string;
  score: number;
  weight: number;
  note: string;
}

export interface ScoredView {
  photo: PhotoView;
  score: number;
  parts: QualityPart[];
}

export interface GroupView {
  id: string;
  kind: 'exact' | 'near';
  similarity: number;
  reclaimable: number;
  keep: ScoredView;
  remove: ScoredView[];
  photos: PhotoView[];
}

export interface HitView {
  score: number;
  semantic: number;
  photo: PhotoView;
}

export type Notify = (text: string, tone?: 'info' | 'ok' | 'bad') => void;
