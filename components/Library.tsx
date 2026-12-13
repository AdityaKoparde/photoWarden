'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountView, HitView, Notify, PhotoView, StateView } from './types';
import { formatBytes, formatDate, IconSearch, Spinner } from './ui';

interface Props {
  accounts: AccountView[];
  stats?: StateView['stats'];
  model?: StateView['model'];
  onOpenPhoto: (photo: PhotoView) => void;
  notify: Notify;
  onChanged: () => void;
}

const EXAMPLES = [
  'a cat on a sofa',
  'sunset at the beach',
  'birthday cake',
  'mountain hike',
  'bowl of ramen',
];

export default function Library({ accounts, stats, model, onOpenPhoto, notify, onChanged }: Props) {
  const [query, setQuery] = useState('');
  const [photos, setPhotos] = useState<PhotoView[] | null>(null);
  const [result, setResult] = useState<{ mode: string; hits: HitView[] } | null>(null);
  const [filter, setFilter] = useState('');
  const [searching, setSearching] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadPhotos = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: '1000' });
      if (filter) params.set('account', filter);
      const res = await fetch(`/api/photos?${params}`);
      if (!res.ok) return;
      const data = await res.json();
      setPhotos(data.photos as PhotoView[]);
    } catch {
      setPhotos([]);
    }
  }, [filter]);

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setResult(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(text)}`);
        if (res.ok) setResult(await res.json());
      } catch {
        /* keep the previous result */
      } finally {
        setSearching(false);
      }
    }, 420);
    return () => clearTimeout(timer);
  }, [query]);

  const seed = async () => {
    setSeeding(true);
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'demo' }),
      });
      const data = await res.json();
      notify(data.message ?? 'Sample library added.', 'ok');
      onChanged();
    } catch {
      notify('Could not add the sample library.', 'bad');
    } finally {
      setSeeding(false);
    }
  };

  const buildIndex = async () => {
    setIndexing(true);
    try {
      const res = await fetch('/api/embed', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) notify(data.error ?? 'The image index could not be built.', 'bad');
      else notify(`Image search data built for ${data.updated} photos.`, 'ok');
      onChanged();
    } catch {
      notify('The image index could not be built.', 'bad');
    } finally {
      setIndexing(false);
    }
  };

  const byAccount = new Map(accounts.map((a) => [a.id, a]));
  const best = result?.hits[0];
  const missingVectors = stats ? Math.max(0, stats.photos - stats.embedded) : 0;
  const list = result
    ? result.hits.map((h) => ({ photo: h.photo, score: h.score }))
    : (photos ?? []).map((photo) => ({ photo, score: null as number | null }));

  if (stats && stats.photos === 0) {
    return (
      <div className="empty">
        <h3>No photos indexed yet</h3>
        <p>
          Connect a Google Drive account or add photos from this device. The sample library shows how
          search and the duplicate report work before you connect anything.
        </p>
        <div className="empty-actions">
          <button className="btn btn-ink" onClick={seed} disabled={seeding}>
            {seeding ? <Spinner /> : null} Add sample library
          </button>
          <a className="btn" href="/?tab=accounts">
            Connect an account
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="query">
        <div className="query-field">
          <IconSearch size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Describe the photo you want to find"
            aria-label="Describe the photo you want to find"
          />
          {searching ? (
            <Spinner />
          ) : query ? (
            <button
              className="query-clear"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              Clear
            </button>
          ) : (
            <span className="query-mode">image search</span>
          )}
        </div>
        <div className="query-examples">
          <span>Try</span>
          {EXAMPLES.map((example) => (
            <button key={example} className="example" onClick={() => setQuery(example)}>
              {example}
            </button>
          ))}
        </div>
      </section>

      {!result && missingVectors > 0 && (
        <div className="notice">
          <div>
            <strong>{missingVectors} photos have no image search data yet</strong>
            <p>
              Search finds these by file name only. Build the index once and you can also find them by
              description.
            </p>
          </div>
          <button className="btn" onClick={buildIndex} disabled={indexing}>
            {indexing ? <Spinner /> : null} Build image index
          </button>
        </div>
      )}

      {result && best && (
        <article className="slip">
          <button
            className="slip-photo"
            onClick={() => onOpenPhoto(best.photo)}
            aria-label={`Open ${best.photo.name}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/thumb/${best.photo.id}`} alt={best.photo.name} />
          </button>
          <div className="slip-body">
            <div className="slip-top">
              <h2>{best.photo.name}</h2>
              <span className="slip-score">{Math.round(best.score * 100)}% match</span>
            </div>
            <dl className="ledger">
              <div>
                <dt>Account</dt>
                <dd>{byAccount.get(best.photo.accountId)?.label ?? 'Unknown account'}</dd>
              </div>
              <div>
                <dt>Folder</dt>
                <dd>{best.photo.folder}</dd>
              </div>
              <div>
                <dt>Saved as</dt>
                <dd className="mono">{best.photo.name}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>
                  {formatBytes(best.photo.size)} at {best.photo.width} x {best.photo.height}
                </dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>{formatDate(best.photo.modifiedAt ?? best.photo.createdAt)}</dd>
              </div>
              <div>
                <dt>Also found</dt>
                <dd>{Math.max(0, result.hits.length - 1)} more photos</dd>
              </div>
            </dl>
          </div>
        </article>
      )}

      {result && !best && !searching && (
        <div className="empty">
          <h3>No photo matches “{query.trim()}”</h3>
          <p>
            {model?.state === 'unavailable'
              ? 'Image search is off, so only file names were checked. Try a word from the file or folder name.'
              : 'Try a simpler description, or a word from the file or folder name.'}
          </p>
        </div>
      )}

      {result && result.mode === 'keyword' && (
        <p className="row-note query-note">
          Image search is not ready, so this search read file and folder names only.
        </p>
      )}

      <div className="section-head">
        <h2>{result ? 'All matches' : 'Every photo'}</h2>
        <span className="count">
          {result ? result.hits.length : `${photos?.length ?? 0} indexed`}
        </span>
      </div>

      {!result && accounts.length > 0 && (
        <div className="filters">
          <button className={`chip ${filter === '' ? 'on' : ''}`} onClick={() => setFilter('')}>
            All accounts
          </button>
          {accounts.map((account) => (
            <button
              key={account.id}
              className={`chip ${filter === account.id ? 'on' : ''}`}
              onClick={() => setFilter(account.id)}
            >
              {account.label}
            </button>
          ))}
        </div>
      )}

      {photos === null ? (
        <div className="plates">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="skeleton" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="empty empty-inline">
          <h3>No photos here yet</h3>
          <p>Start a scan for this account on the Accounts page.</p>
        </div>
      ) : (
        <div className="plates">
          {list.map(({ photo, score }) => (
            <button key={photo.id} className="plate" onClick={() => onOpenPhoto(photo)}>
              <div className="plate-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/thumb/${photo.id}`} alt={photo.name} loading="lazy" />
                <span className="plate-account">
                  {byAccount.get(photo.accountId)?.label ?? 'Account'}
                </span>
                {score !== null && <span className="plate-score">{Math.round(score * 100)}%</span>}
              </div>
              <div className="plate-body">
                <span className="plate-name">{photo.name}</span>
                <span className="plate-path">{photo.folder}</span>
                <span className="plate-meta">
                  <span>{formatBytes(photo.size)}</span>
                  <span>
                    {photo.width} x {photo.height}
                  </span>
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
