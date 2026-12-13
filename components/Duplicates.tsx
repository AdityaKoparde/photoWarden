'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AccountView, GroupView, Notify, PhotoView, ScoredView, StateView } from './types';
import { formatBytes, formatDate, IconTrash, Spinner } from './ui';

interface Props {
  accounts: AccountView[];
  stats?: StateView['stats'];
  notify: Notify;
  onChanged: () => void;
  onOpenPhoto: (photo: PhotoView) => void;
}

const REASON_WORDS: Record<string, string> = {
  Resolution: 'Lower resolution',
  Sharpness: 'Softer focus',
  'Data per pixel': 'More compressed',
  'Newest copy': 'Older copy',
  'Account order': 'Lower ranked account',
};

function reasonsFor(keep: ScoredView, drop: ScoredView) {
  return keep.parts
    .map((part, index) => {
      const other = drop.parts[index];
      const gap = (part.score - (other?.score ?? 0)) * part.weight;
      return { label: part.label, gap, note: other?.note ?? '' };
    })
    .filter((entry) => entry.gap > 0.6)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 2)
    .map((entry) => `${REASON_WORDS[entry.label] ?? entry.label} (${entry.note})`);
}

export default function Duplicates({ accounts, stats, notify, onChanged, onOpenPhoto }: Props) {
  const [groups, setGroups] = useState<GroupView[] | null>(null);
  const [ignored, setIgnored] = useState<PhotoView[]>([]);
  const [batches, setBatches] = useState<{ id: string; count: number; undone: boolean }[]>([]);
  const [showIgnored, setShowIgnored] = useState(false);
  const [dryRun, setDryRun] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, history] = await Promise.all([
        fetch('/api/duplicates', { cache: 'no-store' }),
        fetch('/api/history', { cache: 'no-store' }),
      ]);
      if (!res.ok) return;
      const data = await res.json();
      setGroups(data.groups as GroupView[]);
      setIgnored((data.ignored ?? []) as PhotoView[]);
      if (history.ok) {
        const past = await history.json();
        setBatches(past.batches ?? []);
      }
    } catch {
      setGroups([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (ids: string[], action: 'trash' | 'ignore' | 'restore') => {
    if (!ids.length) return;
    if (action === 'trash' && !dryRun) {
      const ok = window.confirm(
        `Move ${ids.length} file${ids.length === 1 ? '' : 's'} to the trash? Drive files stay recoverable for 30 days.`,
      );
      if (!ok) return;
    }
    setBusy(ids[0]);
    try {
      const res = await fetch('/api/duplicates/act', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoIds: ids, action, dryRun: action === 'trash' ? dryRun : false }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? 'The action failed.', 'bad');
        return;
      }
      const failed = (data.results as { ok: boolean; message: string }[]).filter((r) => !r.ok);
      if (failed.length) notify(failed[0].message, 'bad');
      else notify(data.results[0].message, action === 'trash' && dryRun ? 'info' : 'ok');
      await load();
      onChanged();
    } catch {
      notify('The action failed.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  const undoCleanup = async (batchId: string) => {
    setBusy('undo');
    try {
      const res = await fetch('/api/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId }),
      });
      const data = await res.json();
      notify(data.message ?? data.error ?? 'Undo finished.', res.ok ? 'ok' : 'bad');
      await load();
      onChanged();
    } catch {
      notify('The undo failed.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  const byAccount = new Map(accounts.map((a) => [a.id, a]));
  const sorted = groups ?? [];
  const lastBatch = batches.find((batch) => !batch.undone);

  return (
    <>
      <div className="docket">
        <div className="docket-cell">
          <b>{stats?.groups ?? sorted.length}</b>
          <span>duplicate groups</span>
        </div>
        <div className="docket-cell">
          <b>{formatBytes(stats?.wastedBytes ?? 0)}</b>
          <span>can be freed</span>
        </div>
        <div className="docket-cell">
          <b>{stats?.photos ?? 0}</b>
          <span>photos indexed</span>
        </div>
        <div className="docket-cell">
          <b>{formatBytes(stats?.totalBytes ?? 0)}</b>
          <span>in all originals</span>
        </div>
      </div>

      <div className="toolbar">
        <label className="switch">
          <input type="checkbox" checked={dryRun} onChange={(event) => setDryRun(event.target.checked)} />
          <span className="track" />
          Test mode (no files are deleted)
        </label>
        <span className="sheet-note">
          Keep order: resolution, focus, compression, date, account rank.
        </span>
        <div className="spacer" />
        {lastBatch && (
          <button
            className="btn btn-sm"
            disabled={busy !== null}
            onClick={() => undoCleanup(lastBatch.id)}
            title="Put the last cleaned-up files back"
          >
            {busy === 'undo' ? <Spinner /> : null}
            Undo last cleanup ({lastBatch.count})
          </button>
        )}
      </div>

      {groups === null ? (
        <div className="empty">
          <p>Comparing photos.</p>
        </div>
      ) : sorted.length === 0 ? (
        <div className="empty">
          <h3>No duplicates found</h3>
          <p>
            Every indexed photo is unique so far. Add more accounts or run a scan and PhotoWarden
            compares new copies with these.
          </p>
        </div>
      ) : (
        sorted.map((group) => {
          const keep = group.keep;
          return (
            <section className="dossier" key={group.id}>
              <header className="dossier-head">
                <h2>{keep.photo.name}</h2>
                <span className="dossier-meta">{group.photos.length} copies</span>
                <span className="dossier-meta">
                  {group.kind === 'exact' ? 'exact match' : 'near match'}
                </span>
                <span className="dossier-meta">
                  <b>{formatBytes(group.reclaimable)}</b> reclaimable
                </span>
                <div className="spacer" />
                <button
                  className="btn btn-sm btn-danger"
                  disabled={busy !== null}
                  onClick={() => act(group.remove.map((entry) => entry.photo.id), 'trash')}
                >
                  {busy && group.remove.some((entry) => entry.photo.id === busy) ? (
                    <Spinner />
                  ) : (
                    <IconTrash size={12} />
                  )}
                  {dryRun ? 'Preview removal' : 'Move extra copies to trash'}
                </button>
              </header>

              <div className="strip">
                <div className="frame frame-keep">
                  <div className="frame-img">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/thumb/${keep.photo.id}`} alt={keep.photo.name} loading="lazy" />
                    <span className="frame-account">
                      {byAccount.get(keep.photo.accountId)?.label ?? 'Account'}
                    </span>
                  </div>
                  <div className="frame-body">
                    <span className="frame-name">{keep.photo.name}</span>
                    <span className="frame-path">{keep.photo.folder}</span>
                    <span className="frame-data">
                      {formatBytes(keep.photo.size)}, {keep.photo.width} x {keep.photo.height},{" "}
                      {formatDate(keep.photo.modifiedAt ?? keep.photo.createdAt)}
                    </span>
                    <span className="verdict verdict-keep">Keep this copy</span>
                    <div className="frame-actions">
                      <button className="btn btn-sm btn-ghost" onClick={() => onOpenPhoto(keep.photo)}>
                        Details
                      </button>
                    </div>
                  </div>
                </div>

                {group.remove.map((entry) => {
                  const reasons = reasonsFor(keep, entry);
                  return (
                    <div className="frame frame-drop" key={entry.photo.id}>
                      <div className="frame-img">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/thumb/${entry.photo.id}`} alt={entry.photo.name} loading="lazy" />
                        <span className="frame-account">
                          {byAccount.get(entry.photo.accountId)?.label ?? 'Account'}
                        </span>
                      </div>
                      <div className="frame-body">
                        <span className="frame-name">{entry.photo.name}</span>
                        <span className="frame-path">{entry.photo.folder}</span>
                        <span className="frame-data">
                          {formatBytes(entry.photo.size)}, {entry.photo.width} x {entry.photo.height},{" "}
                          {formatDate(entry.photo.modifiedAt ?? entry.photo.createdAt)}
                        </span>
                        <ul className="frame-notes">
                          {reasons.length ? (
                            reasons.map((reason) => <li key={reason}>{reason}</li>)
                          ) : (
                            <li>Same photo, stored twice</li>
                          )}
                        </ul>
                        <span className="verdict verdict-drop">Suggested removal</span>
                        <div className="frame-actions">
                          <button
                            className="btn btn-sm btn-danger"
                            disabled={busy !== null}
                            onClick={() => act([entry.photo.id], 'trash')}
                          >
                            {busy === entry.photo.id ? <Spinner /> : <IconTrash size={11} />}
                            {dryRun ? 'Preview' : 'Trash'}
                          </button>
                          <button
                            className="btn btn-sm btn-ghost"
                            disabled={busy !== null}
                            onClick={() => act([entry.photo.id], 'ignore')}
                            title="This is a different photo. Hide it from this report."
                          >
                            Not a copy
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })
      )}

      {ignored.length > 0 && (
        <section className="hidden-copies">
          <button
            className="hidden-toggle"
            onClick={() => setShowIgnored((value) => !value)}
            aria-expanded={showIgnored}
          >
            {showIgnored ? 'Hide' : 'Show'} {ignored.length} hidden{' '}
            {ignored.length === 1 ? 'copy' : 'copies'}
          </button>
          {showIgnored && (
            <ul className="rows">
              {ignored.map((photo) => (
                <li className="row" key={photo.id}>
                  <div className="row-main">
                    <h3>{photo.name}</h3>
                    <p>
                      {byAccount.get(photo.accountId)?.label ?? 'Unknown account'}, {photo.folder}
                    </p>
                  </div>
                  <div className="row-action">
                    <button
                      className="btn btn-sm"
                      disabled={busy !== null}
                      onClick={() => act([photo.id], 'restore')}
                    >
                      Put back in the report
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
