import sharp from 'sharp';
import crypto from 'node:crypto';
import type { Account } from './types';
import { addAccount, getAccounts, getPhotos, putPhotos } from './store';
import { indexBuffer } from './scan';
import path from 'node:path';
import { promises as fs } from 'node:fs';

interface Copy {
  account: string;
  folder: string;
  name: string;
  width: number;
  quality: number;
  date: string;
  mime?: string;
  reuse?: string;
}

interface Source {
  file: string;
  copies: Copy[];
}

const SOURCES: Source[] = [
  {
    file: 'beach.jpg',
    copies: [
      {
        account: 'personal',
        folder: 'My Drive / Photos / 2024 / Goa trip',
        name: 'IMG_4821.jpg',
        width: 1184,
        quality: 92,
        date: '2024-12-28T18:22:00.000Z',
      },
      {
        account: 'work',
        folder: 'My Drive / Shared / Marketing',
        name: 'beach-hero-final.jpg',
        width: 960,
        quality: 78,
        date: '2025-02-03T10:05:00.000Z',
      },
      {
        account: 'backup',
        folder: 'Phone Backup / 2021',
        name: 'IMG_4821.jpg',
        width: 520,
        quality: 42,
        date: '2021-12-30T21:10:00.000Z',
      },
    ],
  },
  {
    file: 'cat.jpg',
    copies: [
      {
        account: 'personal',
        folder: 'My Drive / Pets',
        name: 'cat-nap.jpg',
        width: 1184,
        quality: 90,
        date: '2025-04-11T14:40:00.000Z',
      },
      {
        account: 'backup',
        folder: 'Phone Backup / 2022',
        name: 'cat-nap.jpg',
        width: 1184,
        quality: 90,
        date: '2022-04-12T09:12:00.000Z',
        reuse: 'cat-exact',
      },
      {
        account: 'work',
        folder: 'My Drive / Downloads',
        name: 'cat-nap (1).jpg',
        width: 1184,
        quality: 38,
        date: '2025-05-02T16:00:00.000Z',
      },
    ],
  },
  {
    file: 'cake.jpg',
    copies: [
      {
        account: 'personal',
        folder: 'My Drive / Family / Birthday 2023',
        name: 'IMG_9931.jpg',
        width: 1184,
        quality: 91,
        date: '2023-09-09T19:30:00.000Z',
      },
      {
        account: 'backup',
        folder: 'Phone Backup / 2023',
        name: 'IMG_9931.JPG',
        width: 720,
        quality: 55,
        date: '2023-09-10T08:02:00.000Z',
      },
    ],
  },
  {
    file: 'hike.jpg',
    copies: [
      {
        account: 'personal',
        folder: 'My Drive / Photos / 2023 / Ladakh',
        name: 'DSC_0912.JPG',
        width: 1184,
        quality: 92,
        date: '2023-06-18T05:45:00.000Z',
      },
      {
        account: 'backup',
        folder: 'Phone Backup / 2023',
        name: 'DSC_0912.jpg',
        width: 800,
        quality: 60,
        date: '2023-06-19T11:20:00.000Z',
      },
    ],
  },
  {
    file: 'dog.jpg',
    copies: [
      {
        account: 'personal',
        folder: 'My Drive / Pets',
        name: 'dog-park.jpg',
        width: 1184,
        quality: 90,
        date: '2025-01-14T16:10:00.000Z',
      },
    ],
  },
  {
    file: 'ramen.jpg',
    copies: [
      {
        account: 'work',
        folder: 'My Drive / Food',
        name: 'ramen-2024.jpg',
        width: 1184,
        quality: 88,
        date: '2024-11-02T13:05:00.000Z',
      },
    ],
  },
];

async function variant(source: Buffer, copy: Copy, cache: Map<string, Buffer>) {
  if (copy.reuse && cache.has(copy.reuse)) return cache.get(copy.reuse)!;
  const out = await sharp(source)
    .resize({ width: copy.width, withoutEnlargement: true })
    .jpeg({ quality: copy.quality, mozjpeg: false })
    .toBuffer();
  if (copy.reuse) cache.set(copy.reuse, out);
  return out;
}

/** Fill the app with a small sample library across three accounts. */
export async function seedDemo() {
  const existing = await getAccounts();
  if (existing.some((a) => a.provider === 'demo')) {
    return { seeded: false, photos: (await getPhotos()).length };
  }

  const accounts: Account[] = [];
  const specs = [
    { key: 'personal', label: 'alex.personal@example.com', priority: 1 },
    { key: 'work', label: 'alex.work@example.com', priority: 2 },
    { key: 'backup', label: 'Old phone backup', priority: 3 },
  ];
  for (const spec of specs) {
    accounts.push(
      await addAccount({
        provider: spec.key === 'backup' ? 'upload' : 'demo',
        label: spec.label,
        email: spec.key === 'backup' ? undefined : spec.label,
        priority: spec.priority,
        demo: true,
      }),
    );
  }
  const byKey = new Map(specs.map((spec, index) => [spec.key, accounts[index]]));

  const cache = new Map<string, Buffer>();
  const photos = [];
  for (const source of SOURCES) {
    const file = path.join(process.cwd(), 'demo-assets/source', source.file);
    const buffer = await fs.readFile(file);
    for (const copy of source.copies) {
      const account = byKey.get(copy.account)!;
      const data = await variant(buffer, copy, cache);
      photos.push(
        await indexBuffer({
          accountId: account.id,
          fileId: crypto.createHash('sha1').update(data).digest('hex'),
          name: copy.name,
          folder: copy.folder,
          mime: 'image/jpeg',
          createdAt: copy.date,
          modifiedAt: copy.date,
          sourceLabel: copy.name,
          buffer: data,
        }),
      );
    }
  }
  await putPhotos(photos);
  return { seeded: true, photos: photos.length };
}
