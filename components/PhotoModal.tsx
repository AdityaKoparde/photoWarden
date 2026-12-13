'use client';

import { useEffect, useRef } from 'react';
import type { AccountView, PhotoView } from './types';
import { accountLabel, driveUrl, formatBytes, formatDate, providerName } from './ui';

interface Props {
  photo: PhotoView;
  accounts: AccountView[];
  onClose: () => void;
}

export default function PhotoModal({ photo, accounts, onClose }: Props) {
  const account = accounts.find((a) => a.id === photo.accountId);
  const link = driveUrl(photo, account);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div className="scrim" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={photo.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="dialog-photo" src={`/api/thumb/${photo.id}`} alt={photo.name} />
        <div className="dialog-body">
          <div className="dialog-head">
            <div>
              <h2>{photo.name}</h2>
              <p className="dialog-sub">
                {accountLabel(accounts, photo.accountId)},{' '}
                {providerName(account?.provider ?? 'upload')}
              </p>
            </div>
            <button ref={closeRef} className="dialog-close" onClick={onClose}>
              Close
            </button>
          </div>

          <dl className="ledger dialog-ledger">
            <div>
              <dt>Folder</dt>
              <dd>{photo.folder}</dd>
            </div>
            <div>
              <dt>Saved as</dt>
              <dd className="mono">{photo.name}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{formatBytes(photo.size)}</dd>
            </div>
            <div>
              <dt>Pixels</dt>
              <dd>
                {photo.width} x {photo.height}
              </dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{formatDate(photo.modifiedAt ?? photo.createdAt)}</dd>
            </div>
            <div>
              <dt>Fingerprint</dt>
              <dd className="mono">{photo.fingerprint ?? 'None'}</dd>
            </div>
          </dl>

          {link && (
            <div className="dialog-foot">
              <a className="btn" href={link} target="_blank" rel="noreferrer">
                Open in Google Drive
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
