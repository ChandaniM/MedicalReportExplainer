import type { Metadata } from 'next';
import { Newsreader, Source_Sans_3 } from 'next/font/google';
import Link from 'next/link';

import { DemoBanner } from '@/components/DemoBanner';
import { ROUTES } from '@/constants/routes';

import './globals.css';
import { Providers } from './providers';

const sourceSans = Source_Sans_3({
  variable: '--font-source-sans',
  subsets: ['latin'],
});

const newsreader = Newsreader({
  variable: '--font-newsreader',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Medical Report Explainer',
  description: 'Understand your lab report in plain language. For information only.',
  robots: { index: false, follow: false },
};

/**
 * Root layout: page frame, demo warning, and providers.
 * @param props.children - The active page
 * @returns The HTML document
 */
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${sourceSans.variable} ${newsreader.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <DemoBanner />
        <header className="mx-auto w-full max-w-2xl px-5 pt-8 sm:pt-10">
          <Link href={ROUTES.UPLOAD} className="font-serif text-lg text-ink">
            Medical Report Explainer
          </Link>
        </header>
        <Providers>
          <main className="mx-auto w-full max-w-2xl grow px-5 pt-10 pb-20 sm:pt-14">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
