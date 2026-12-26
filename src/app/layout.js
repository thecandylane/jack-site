import { JetBrains_Mono } from 'next/font/google';
import Strip from '@/components/Strip';
import MatrixRain from '@/components/MatrixRain';
import Motion from '@/components/Motion';
import Terminal from '@/components/Terminal';
import { allPosts } from '@/lib/posts';
import './globals.css';

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata = {
  metadataBase: new URL('https://schliewesystems.com'),
  title: 'Jack Schliewe · Software engineer',
  description: 'Jack Schliewe builds AI software and tests its security. He makes ref-radar, prior art for coding agents, at ref.lookit.space.',
  authors: [{ name: 'Jack Schliewe' }],
  robots: { index: true, follow: true },
  alternates: { canonical: '/', types: { 'application/rss+xml': [{ url: '/blog/rss.xml', title: 'Jack Schliewe' }] } },
  openGraph: {
    title: 'Jack Schliewe · Software engineer',
    description: 'Jack Schliewe builds AI software and tests its security. He makes ref-radar, prior art for coding agents, at ref.lookit.space.',
    url: 'https://schliewesystems.com',
    siteName: 'Jack Schliewe',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Jack Schliewe · Software engineer',
    description: 'Jack Schliewe builds AI software and tests its security. He makes ref-radar, prior art for coding agents, at ref.lookit.space.',
  },
};

// Before the first paint: the saved phosphor, so amber readers never see a green flash, and the way to /og for those who took the blue pill.
// `flat` keeps the city from loading while the browser is on its way there.
const PHOSPHOR = "document.documentElement.classList.add('js');try{if(localStorage.getItem('phosphor')==='p12')document.documentElement.classList.add('p12');if(localStorage.getItem('pill')==='blue'&&location.pathname==='/'){document.documentElement.classList.add('flat');location.replace('/og'+location.search+location.hash)}}catch(e){}";

export default async function RootLayout({ children }) {
  const posts = (await allPosts()).map((p) => ({ slug: p.slug, title: p.title, date: p.date }));
  return (
    <html lang="en" className={jetbrains.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PHOSPHOR }} />
        {process.env.GOOGLE_SITE_VERIFICATION ? <meta name="google-site-verification" content={process.env.GOOGLE_SITE_VERIFICATION} /> : null}
        <link rel="preload" href="/fonts/temple8.woff" as="font" type="font/woff" crossOrigin="" />
      </head>
      <body>
        <MatrixRain />
        <Strip />
        {children}
        <Motion />
        <Terminal posts={posts} />
      </body>
    </html>
  );
}
