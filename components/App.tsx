'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Notify, PhotoView, StateView, Tab } from './types';
import Library from './Library';
import Duplicates from './Duplicates';
import Accounts from './Accounts';
import PhotoModal from './PhotoModal';
import { IconPlay, Spinner } from './ui';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'bad';
}

export default function App() {
  const [state, setState] = useState<StateView | null>(null);
  const [tab, setTab] = useState<Tab>('library');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [openPhoto, setOpenPhoto] = useState<PhotoView | null>(null);
  const [scanning, setScanning] = useState(false);
  const [version, setVersion] = useState(0);

  const notify = useCallback<Notify>((text, tone = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, text, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 6500);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (res.ok) setState((await res.json()) as StateView);
    } catch {
      /* keep the last known view */
    }
  }, []);

  const reload = useCallback(() => {
    setVersion((v) => v + 1);
    refresh();
  }, [refresh]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 25000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('tab');
    if (requested === 'accounts' || requested === 'duplicates' || requested === 'library') {
      setTab(requested);
    }
    const connected = params.get('connected');
    const error = params.get('error');
    if (connected) notify(`Connected ${connected}. Start a scan to read its photos.`, 'ok');
    if (error) notify(`Google connection failed: ${error.replace(/_/g, ' ')}`, 'bad');
    if (connected || error || requested) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startScan = useCallback(async () => {
    setScanning(true);
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) notify(data.error ?? 'Could not start the scan.', 'bad');
      else {
        notify(`Scan started for ${data.started} account${data.started === 1 ? '' : 's'}.`, 'ok');
        setTab('accounts');
      }
    } catch {
      notify('Could not start the scan.', 'bad');
    } finally {
      setScanning(false);
    }
  }, [notify]);

  const stats = state?.stats;
  const accounts = state?.accounts ?? [];
  const driveAccounts = accounts.filter((a) => a.provider === 'google-drive');

  const statusText =
    state?.model.state === 'ready'
      ? 'Image search ready'
      : state?.model.state === 'loading'
        ? 'Starting image search'
        : state?.model.state === 'unavailable'
          ? 'Image search is off'
          : 'Image search starts on first use';

  const headings: Record<Tab, { title: string; sub: string }> = {
    library: {
      title: 'Find any photo',
      sub: 'Describe a photo in plain words. PhotoWarden answers with the account, the folder and the exact saved file name.',
    },
    duplicates: {
      title: 'Duplicate cleanup',
      sub: 'Copies are grouped by how the photo looks, not by file name. The best copy stays. The weaker copies are listed first.',
    },
    accounts: {
      title: 'Accounts',
      sub: 'Each source is read once, then searched together. Add every place your photos live.',
    },
  };

  return (
    <div className="app">
      <aside className="rail">
        <a className="wordmark" href="/" aria-label="PhotoWarden home">
          <span className="mark" aria-hidden="true" />
          <span>PhotoWarden</span>
        </a>

        <nav className="rail-nav" aria-label="Sections">
          <button
            aria-current={tab === 'library' ? 'page' : undefined}
            onClick={() => setTab('library')}
          >
            <span>Library</span>
            <span className="n">{stats?.photos ?? 0}</span>
          </button>
          <button
            aria-current={tab === 'duplicates' ? 'page' : undefined}
            onClick={() => setTab('duplicates')}
          >
            <span>Duplicates</span>
            <span className="n">{stats?.groups ?? 0}</span>
          </button>
          <button
            aria-current={tab === 'accounts' ? 'page' : undefined}
            onClick={() => setTab('accounts')}
          >
            <span>Accounts</span>
            <span className="n">{stats?.accounts ?? 0}</span>
          </button>
        </nav>

        <div className="rail-foot">
          <div className="model">
            <span
              className={`dot ${state?.model.state === 'ready' ? 'on' : state?.model.state === 'unavailable' ? 'warn' : ''}`}
            />
            <span>{statusText}</span>
          </div>
          <a className="rail-link" href="/api/report">
            Download report (CSV)
          </a>
          {state?.passwordProtected && (
            <a className="rail-link" href="/api/logout">
              Sign out
            </a>
          )}
        </div>
      </aside>

      <main className="page">
        <header className="masthead">
          <div>
            <h1>{headings[tab].title}</h1>
            <p>{headings[tab].sub}</p>
          </div>
          <button
            className="btn btn-ink"
            onClick={startScan}
            disabled={scanning || driveAccounts.length === 0}
            title={
              driveAccounts.length
                ? 'Scan every connected Drive account'
                : 'Connect a Google Drive account first'
            }
          >
            {scanning ? <Spinner /> : <IconPlay size={12} />} Scan accounts
          </button>
        </header>

        {tab === 'library' && (
          <Library
            key={`library-${version}`}
            accounts={accounts}
            stats={stats}
            model={state?.model}
            onOpenPhoto={setOpenPhoto}
            notify={notify}
            onChanged={reload}
          />
        )}
        {tab === 'duplicates' && (
          <Duplicates
            key={`duplicates-${version}`}
            accounts={accounts}
            stats={stats}
            notify={notify}
            onChanged={reload}
            onOpenPhoto={setOpenPhoto}
          />
        )}
        {tab === 'accounts' && (
          <Accounts
            key={`accounts-${version}`}
            accounts={accounts}
            stats={stats}
            counts={state?.counts}
            googleConfigured={state?.googleConfigured ?? false}
            notify={notify}
            onChanged={reload}
          />
        )}
      </main>

      {openPhoto && (
        <PhotoModal photo={openPhoto} accounts={accounts} onClose={() => setOpenPhoto(null)} />
      )}

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${toast.tone === 'ok' ? 'ok' : toast.tone === 'bad' ? 'bad' : ''}`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}
