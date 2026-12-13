import { getAccounts, getPhotos } from '@/lib/store';
import { findDuplicates } from '@/lib/dedupe';

export const dynamic = 'force-dynamic';

function cell(value: unknown) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function GET() {
  const [accounts, photos] = await Promise.all([getAccounts(), getPhotos()]);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const groups = findDuplicates(photos, new Map(accounts.map((a) => [a.id, a.priority])));

  const status = new Map<string, string>();
  for (const group of groups) {
    for (const photo of group.photos) {
      status.set(
        photo.id,
        photo.id === group.keep.photo.id ? 'keep' : 'suggested delete',
      );
    }
  }

  const header = [
    'account',
    'provider',
    'folder',
    'file name',
    'size bytes',
    'width',
    'height',
    'date',
    'duplicate status',
  ];
  const rows = photos.map((photo) => {
    const account = accountMap.get(photo.accountId);
    return [
      account?.label ?? photo.accountId,
      account?.provider ?? '',
      photo.folder,
      photo.name,
      photo.size,
      photo.width,
      photo.height,
      (photo.modifiedAt ?? photo.createdAt ?? '').slice(0, 10),
      status.get(photo.id) ?? 'unique',
    ];
  });

  const csv = [header, ...rows].map((row) => row.map(cell).join(',')).join('\n');
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="photowarden-report.csv"',
    },
  });
}
