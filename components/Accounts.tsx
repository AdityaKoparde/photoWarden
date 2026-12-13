'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountView, Notify, StateView } from './types';
import {
  formatBytes,
  formatDate,
  IconArrow,
  IconTrash,
  providerName,
  Spinner,
} from './ui';

interface Job {
  id: string;
  accountId: string;
  status: 'running' | 'done' | 'error';
  total: number;
  done: number;
  added: number;
  failed: number;
  error?: string;
}

interface Props {
  accounts: AccountView[];
  stats?: StateView['stats'];
  counts?: Record<string, number>;
  googleConfigured: boolean;
  notify: Notify;
  onChanged: () => void;
}

export default function Accounts({
  accounts,
  stats,
  counts,
  googleConfigured,
  notify,
  onChanged,
}: Props) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [origin, setOrigin] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/scan', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setJobs(data.jobs as Job[]);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadJobs();
    const timer = setInterval(loadJobs, 2500);
    return () => clearInterval(timer);
  }, [loadJobs]);

  const running = jobs.filter((job) => job.status === 'running');
  const lastDone = jobs.find((job) => job.status !== 'running');

  useEffect(() => {
    if (running.length === 0 && lastDone?.status === 'done') {
      onChanged();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running.length]);

  const scan = async (account: AccountView) => {
    setBusy(account.id);
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: account.id }),
      });
      const data = await res.json();
      if (!res.ok) notify(data.error ?? 'Could not start the scan.', 'bad');
      else notify(`Scanning ${account.label}. Photos arrive as they are read.`, 'ok');
      loadJobs();
    } catch {
      notify('Could not start the scan.', 'bad');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (account: AccountView) => {
    const ok = window.confirm(
      `Remove ${account.label} from PhotoWarden? The photos stay in your cloud. Only the index on this server is removed.`,
    );
    if (!ok) return;
    setBusy(account.id);
    try {
      await fetch(`/api/accounts?id=${account.id}`, { method: 'DELETE' });
      notify(`${account.label} removed from PhotoWarden.`, 'ok');
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const move = async (account: AccountView, direction: 'up' | 'down') => {
    await fetch('/api/accounts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: account.id, direction }),
    });
    onChanged();
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    const form = new FormData();
    for (const file of Array.from(files)) form.append('files', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? 'Upload failed.', 'bad');
      } else {
        notify(
          `${data.added.length} photo${data.added.length === 1 ? '' : 's'} added` +
            (data.failed.length ? `, ${data.failed.length} skipped.` : '.'),
          data.added.length ? 'ok' : 'bad',
        );
        onChanged();
      }
    } catch {
      notify('Upload failed.', 'bad');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const seed = async () => {
    setBusy('seed');
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'demo' }),
      });
      const data = await res.json();
      notify(data.message ?? 'Sample library added.', 'ok');
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const reset = async () => {
    const ok = window.confirm(
      'Delete the whole PhotoWarden index on this server? Cloud photos are not touched, but all local data, thumbnails and account links are removed.',
    );
    if (!ok) return;
    await fetch('/api/reset', { method: 'POST' });
    notify('Local index cleared.', 'ok');
    onChanged();
  };

  return (
    <>
      {running.length > 0 && (
        <div className="scanbar">
          {running.map((job) => {
            const percent = job.total ? Math.round((job.done / job.total) * 100) : 0;
            return (
              <div key={job.id} className="scanbar-item">
                <div className="scanbar-row">
                  <span>
                    Reading files, {job.done} of {job.total}
                  </span>
                  <b>{percent}%</b>
                </div>
                <div className="quota">
                  <i style={{ width: `${percent}%` }} />
                </div>
              </div>
            );
          })}
          <p className="row-note scanbar-note">
            {running[0].added} photos indexed so far. You can keep using the app during the scan.
          </p>
        </div>
      )}

      <section className="sheet" aria-labelledby="add-heading">
        <header className="sheet-head">
          <h2 id="add-heading">Add photos</h2>
          <span className="sheet-note">One read per source. Search runs across all of them.</span>
        </header>

        <ul className="rows">
          <li className="row">
            <div className="row-main">
              <h3>Google Drive</h3>
              <p>
                Reads every image in a Drive account, shared drives included, and re-reads it on each
                scan. You can connect more than one account.
              </p>
              {!googleConfigured && (
                <div className="row-note">
                  Add <span className="mono">GOOGLE_CLIENT_ID</span> and{' '}
                  <span className="mono">GOOGLE_CLIENT_SECRET</span> to the server environment, enable
                  the Drive API for the project, then restart. Allowed redirect URI:
                  <code className="code">
                    {origin || 'https://your-domain'}/api/auth/google/callback
                  </code>
                </div>
              )}
            </div>
            <div className="row-action">
              {googleConfigured ? (
                <a className="btn btn-ink" href="/api/auth/google">
                  Connect
                </a>
              ) : (
                <span className="sheet-note">Needs setup</span>
              )}
            </div>
          </li>

          <li className="row">
            <div className="row-main">
              <h3>Photos on this device</h3>
              <p>
                JPG, PNG, WEBP or HEIC up to 30 MB each. Photos are stored on the server that runs
                PhotoWarden, so you can add them from any device.
              </p>
            </div>
            <div className="row-action">
              <button className="btn" onClick={() => fileInput.current?.click()} disabled={uploading}>
                {uploading ? <Spinner /> : null} {uploading ? 'Indexing' : 'Upload photos'}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => upload(event.target.files)}
              />
            </div>
          </li>

          <li className="row">
            <div className="row-main">
              <h3>Sample library</h3>
              <p>Three sample accounts with real folder names and duplicate copies, to try the report.</p>
            </div>
            <div className="row-action">
              <button className="btn" onClick={seed} disabled={busy === 'seed'}>
                {busy === 'seed' ? <Spinner /> : null} Add sample library
              </button>
            </div>
          </li>
        </ul>
      </section>

      <section className="sheet" aria-labelledby="accounts-heading">
        <header className="sheet-head">
          <h2 id="accounts-heading">Connected accounts</h2>
          <span className="sheet-note">
            {stats?.accounts ?? 0} {stats?.accounts === 1 ? 'account' : 'accounts'}
          </span>
        </header>

        {accounts.length === 0 ? (
          <div className="empty empty-inline">
            <h3>No accounts yet</h3>
            <p>Add the sample library to explore, or connect Google Drive to search your real photos.</p>
          </div>
        ) : (
          <div>
            <div className="acct acct-header">
              <span>Account</span>
              <span>Photos</span>
              <span>Last scan</span>
              <span />
            </div>
            {accounts.map((account, index) => {
              const job = jobs.find((entry) => entry.accountId === account.id);
              const quota = account.quota;
              return (
                <div className="acct" key={account.id}>
                  <div className="acct-main">
                    <div className="acct-name">{account.label}</div>
                    <div className="acct-sub">
                      {providerName(account.provider)}, rank {index + 1}
                      {quota?.limit
                        ? `, ${formatBytes(quota.usage)} of ${formatBytes(quota.limit)} used`
                        : ''}
                      {job?.status === 'running' ? `, scanning ${job.done}/${job.total}` : ''}
                    </div>
                  </div>
                  <div className="acct-cell">{counts?.[account.id] ?? 0}</div>
                  <div className="acct-cell">
                    {account.lastScanAt ? formatDate(account.lastScanAt) : 'Never'}
                  </div>
                  <div className="acct-actions">
                    {account.provider === 'google-drive' && (
                      <button
                        className="btn btn-sm"
                        onClick={() => scan(account)}
                        disabled={busy === account.id || job?.status === 'running'}
                      >
                        {busy === account.id || job?.status === 'running' ? <Spinner /> : null}
                        Scan
                      </button>
                    )}
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => move(account, 'up')}
                      disabled={index === 0}
                      aria-label="Raise account rank"
                      title="Keep copies from this account first"
                    >
                      <IconArrow dir="up" size={11} />
                    </button>
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => move(account, 'down')}
                      disabled={index === accounts.length - 1}
                      aria-label="Lower account rank"
                      title="Keep copies from the account above first"
                    >
                      <IconArrow dir="down" size={11} />
                    </button>
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => remove(account)}
                      disabled={busy === account.id}
                    >
                      <IconTrash size={11} /> Remove
                    </button>
                  </div>
                </div>
              );
            })}
            <p className="row-note">
              Rank breaks ties. When two copies are equally good, PhotoWarden keeps the copy from the
              account higher in this list.
            </p>
          </div>
        )}
      </section>

      <div className="danger-zone">
        <p className="sheet-note">
          Clearing the index removes thumbnails, search data and account links from this server. Your
          photos stay where they are.
        </p>
        <button className="link-danger" onClick={reset}>
          Clear the local index
        </button>
      </div>
    </>
  );
}
