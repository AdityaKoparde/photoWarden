import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'PhotoWarden', template: '%s · PhotoWarden' },
  description:
    'Search a whole photo library in plain words, find duplicate copies across accounts, and remove the weakest copy first.',
  applicationName: 'PhotoWarden',
  robots: { index: false, follow: false, nocache: true },
  openGraph: {
    title: 'PhotoWarden',
    description:
      'Search a whole photo library in plain words, find duplicate copies across accounts, and remove the weakest copy first.',
    type: 'website',
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#ecedea',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
