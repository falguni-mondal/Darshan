import {
  Bricolage_Grotesque,
  Plus_Jakarta_Sans,
  Noto_Sans_Bengali,
  JetBrains_Mono,
} from 'next/font/google';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-bricolage',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const bengali = Noto_Sans_Bengali({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bengali',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata = {
  title: 'Darshan (দর্শন) — Sacred, Uninterrupted Viewing',
  description:
    'A calm, dark-themed, auto-resuming video viewer with smart unfinished-episode memory and persistent cinema controls.',
  applicationName: 'Darshan',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Darshan',
  },
};

export const viewport = {
  themeColor: '#0A0D14',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="bn"
      suppressHydrationWarning
      className={`${bricolage.variable} ${jakarta.variable} ${bengali.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="bg-canvas text-ivory font-sans antialiased selection:bg-diya/30 selection:text-ivory"
      >
        {children}
      </body>
    </html>
  );
}