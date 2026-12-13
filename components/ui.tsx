import type { AccountView, PhotoView } from './types';

export function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function formatDate(value?: string) {
  if (!value) return 'Unknown date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function providerName(provider: string) {
  if (provider === 'google-drive') return 'Google Drive';
  if (provider === 'demo') return 'Sample drive';
  return 'This device';
}

export function accountLabel(accounts: AccountView[], id: string) {
  return accounts.find((a) => a.id === id)?.label ?? 'Unknown account';
}

export function driveUrl(photo: PhotoView, account?: AccountView) {
  if (account?.provider === 'google-drive') {
    return `https://drive.google.com/file/d/${photo.fileId}/view`;
  }
  return null;
}

export const IconSearch = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20.5 20.5-4-4" />
  </svg>
);

export const IconPlay = ({ size = 15 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.2c0-.9 1-1.4 1.7-.9l9 6.8a1.1 1.1 0 0 1 0 1.8l-9 6.8c-.7.5-1.7 0-1.7-.9V5.2Z" />
  </svg>
);

export const IconTrash = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 4h4M6.5 7l.8 12.1A2 2 0 0 0 9.3 21h5.4a2 2 0 0 0 2-1.9L17.5 7" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

export const IconArrow = ({ dir = 'up', size = 13 }: { dir?: 'up' | 'down'; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: dir === 'down' ? 'rotate(180deg)' : undefined }}>
    <path d="M12 19V5m0 0-6 6m6-6 6 6" />
  </svg>
);

export const Spinner = () => <span className="spinner" aria-hidden="true" />;
