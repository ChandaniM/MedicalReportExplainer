import type { Metadata } from 'next';
import { Source_Sans_3 } from 'next/font/google';
import Link from 'next/link';

import { DemoBanner } from '@/components/DemoBanner';
import { ROUTES } from '@/constants/routes';

import './globals.css';
import { Providers } from './providers';

const sourceSans = Source_Sans_3({
  variable: '--font-source-sans',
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
    <html lang="en" className={`${sourceSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <DemoBanner />
        <header className="border-b border-line bg-surface">
          <p className="mx-auto w-full max-w-4xl px-4 py-3 text-lg font-bold text-primary">
            <Link href={ROUTES.UPLOAD}>Medical Report Explainer</Link>
          </p>
        </header>
        <Providers>
          <main className="mx-auto w-full max-w-4xl grow px-4 py-8">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
