import { google } from 'googleapis';
import type { Account } from './types';
import { addAccount, updateAccount } from './store';

const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri(origin: string) {
  return `${process.env.APP_URL || origin}/api/auth/google/callback`;
}

export function createClient(redirect: string, tokens?: Account['tokens']) {
  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirect,
  );
  if (tokens) {
    client.setCredentials({
      refresh_token: tokens.refreshToken,
      access_token: tokens.accessToken,
      expiry_date: tokens.expiry,
    });
  }
  return client;
}

export function authUrl(redirect: string, state: string) {
  const client = createClient(redirect);
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent select_account',
    scope: SCOPES,
    state,
    include_granted_scopes: true,
  });
}

async function emailFor(client: any): Promise<string | undefined> {
  try {
    const oauth2 = google.oauth2({ version: 'v2', auth: client });
    const info = await oauth2.userinfo.get();
    return info.data.email ?? undefined;
  } catch {
    return undefined;
  }
}

/** Connect a Drive account from an OAuth code and return the new account. */
export async function connectFromCode(code: string, redirect: string) {
  const client = createClient(redirect);
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) {
    throw new Error('Google did not return a refresh token. Remove the app access in your Google account and connect again.');
  }
  client.setCredentials(tokens);
  const email = await emailFor(client);
  const account = await addAccount({
    provider: 'google-drive',
    label: email ?? 'Google Drive',
    email,
    tokens: {
      refreshToken: tokens.refresh_token ?? undefined,
      accessToken: tokens.access_token ?? undefined,
      expiry: tokens.expiry_date ?? undefined,
    },
  });
  return account;
}

async function clientFor(account: Account, redirect: string) {
  if (!account.tokens?.refreshToken) throw new Error('This account has no refresh token. Connect it again.');
  return createClient(redirect, account.tokens);
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  path: string;
  createdTime?: string;
  modifiedTime?: string;
  md5Checksum?: string;
}

/** List every image in the drive with its full folder path. */
export async function listDriveFiles(account: Account, origin: string): Promise<DriveFile[]> {
  const client = await clientFor(account, redirectUri(origin));
  const drive = google.drive({ version: 'v3', auth: client });

  const folders = new Map<string, { name: string; parent?: string }>();
  let pageToken: string | undefined;
  do {
    const res: any = await drive.files.list({
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: 'nextPageToken, files(id, name, parents)',
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    for (const file of res.data.files ?? []) {
      folders.set(file.id!, { name: file.name ?? 'Folder', parent: file.parents?.[0] });
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  const pathFor = (id?: string | null): string => {
    const parts: string[] = [];
    let cursor = id ?? undefined;
    let guard = 0;
    while (cursor && guard++ < 30) {
      const folder = folders.get(cursor);
      if (!folder) break;
      parts.unshift(folder.name);
      cursor = folder.parent;
    }
    return parts.length ? parts.join(' / ') : 'My Drive';
  };

  const images: DriveFile[] = [];
  pageToken = undefined;
  do {
    const res: any = await drive.files.list({
      q: "mimeType contains 'image/' and trashed = false",
      fields:
        'nextPageToken, files(id, name, mimeType, size, parents, createdTime, modifiedTime, md5Checksum)',
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    for (const file of res.data.files ?? []) {
      if (file.mimeType === 'image/svg+xml') continue;
      images.push({
        id: file.id!,
        name: file.name ?? 'photo',
        mimeType: file.mimeType ?? 'image/jpeg',
        size: Number(file.size ?? 0),
        path: pathFor(file.parents?.[0]),
        createdTime: file.createdTime ?? undefined,
        modifiedTime: file.modifiedTime ?? undefined,
        md5Checksum: file.md5Checksum ?? undefined,
      });
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  const quota = await drive.about
    .get({ fields: 'storageQuota(usage,limit)' })
    .catch(() => null);
  if (quota?.data.storageQuota) {
    await updateAccount(account.id, {
      quota: {
        usage: Number(quota.data.storageQuota.usage ?? 0),
        limit: Number(quota.data.storageQuota.limit ?? 0),
      },
    });
  }

  return images;
}

export async function downloadDriveFile(account: Account, fileId: string, origin: string) {
  const client = await clientFor(account, redirectUri(origin));
  const drive = google.drive({ version: 'v3', auth: client });
  const res = await drive.files.get(
    { fileId, alt: 'media' },
    { responseType: 'arraybuffer' },
  );
  return Buffer.from(res.data as ArrayBuffer);
}

/** Move one file to the Drive trash. The file stays recoverable for 30 days. */
export async function trashDriveFile(account: Account, fileId: string, origin: string) {
  const client = await clientFor(account, redirectUri(origin));
  const drive = google.drive({ version: 'v3', auth: client });
  await drive.files.update({ fileId, requestBody: { trashed: true } });
}

/** Bring a file back out of the Drive trash (used by undo). */
export async function untrashDriveFile(account: Account, fileId: string, origin: string) {
  const client = await clientFor(account, redirectUri(origin));
  const drive = google.drive({ version: 'v3', auth: client });
  await drive.files.update({ fileId, requestBody: { trashed: false } });
}
