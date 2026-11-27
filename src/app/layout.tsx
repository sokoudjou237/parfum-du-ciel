import type { Metadata } from 'next';
import { Cormorant_Garamond, DM_Sans } from 'next/font/google';
import { NotificationToastProvider } from '@/components/storefront/notification-toast';
import './globals.css';

const cormorantGaramond = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['600'],
  variable: '--font-cormorant',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'PARFUM DU CIEL — Ministère des Femmes',
  description:
    'Agendas et calendriers 2027 illustrés à la main, édités en petites séries par PARFUM DU CIEL — Ministère des Femmes.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className={`${cormorantGaramond.variable} ${dmSans.variable}`}
    >
      <body className="min-h-screen bg-[#FFFFFF] text-[#18181B] antialiased">
        <NotificationToastProvider>{children}</NotificationToastProvider>
      </body>
    </html>
  );
}
