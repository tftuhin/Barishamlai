import type { Metadata, Viewport } from 'next'
import { Inter, Inter_Tight, JetBrains_Mono, Noto_Sans_Bengali } from 'next/font/google'
import Script from 'next/script'
import './globals.css'
import './site.css'
import { LanguageProvider } from '@/components/layout/LanguageContext'
import { ThemeProvider } from '@/components/layout/ThemeContext'
import { PostHogProvider } from '@/components/layout/PostHogProvider'
import { LogoLoader } from '@/components/ui/LogoLoader'
import { SplashGate } from '@/components/ui/SplashGate'

// Variable fonts (no weight list): one file per font instead of one per weight.
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
})

// Not preloaded: the Bengali files are only fetched by pages that actually show Bengali text.
const notoBengali = Noto_Sans_Bengali({
  subsets: ['bengali', 'latin'],
  display: 'swap',
  preload: false,
  variable: '--font-noto-bn',
})

const interTight = Inter_Tight({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter-tight',
})

const jbMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-jb-mono',
})

export const metadata: Metadata = {
  title: 'বাড়ি সামলাই — ভবন ব্যবস্থাপনা সিস্টেম',
  description: 'আপনার ভবন, সামলানো হয়েছে। বিল, খরচ, রসিদ এবং বাসিন্দাদের যোগাযোগ — এক প্ল্যাটফর্মে।',
  metadataBase: new URL(process.env.NEXT_PUBLIC_MAIN_URL || 'https://barishamlai.com'),
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '32x32 48x48' },
      { url: '/brand/icon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: '/apple-touch-icon.png',
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    type: 'website',
    siteName: 'বাড়ি সামলাই — Bari Shamlai',
    images: [{ url: '/brand/og-image.png', width: 1200, height: 630, alt: 'বাড়ি সামলাই — Bari Shamlai' }],
  },
  twitter: { card: 'summary_large_image', images: ['/brand/og-image.png'] },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" suppressHydrationWarning className={`${inter.variable} ${notoBengali.variable} ${interTight.variable} ${jbMono.variable}`}>
      <head>
        {/* Before first paint: the saved day/night choice, else the device setting (no flash of the wrong theme) */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){var d=document.documentElement,t;try{t=localStorage.getItem('bs_theme')}catch(e){}if(t!=='dark'&&t!=='light'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}d.setAttribute('data-theme',t);d.style.colorScheme=t})()` }} />
      </head>
      <body>
        {/* First-load splash: plain HTML + CSS, so it animates before any JS arrives.
            SplashGate (rendered next to the page, inside the same Suspense) removes it once the page has mounted. */}
        <LogoLoader variant="splash" id="bs-splash" />
        <noscript><style>{'#bs-splash{display:none}'}</style></noscript>
        {/* The home page is fully drawn by the server HTML, so its splash lifts as soon as the document is parsed instead of waiting for the app to start */}
        <script dangerouslySetInnerHTML={{ __html: `if(location.pathname==='/')document.addEventListener('DOMContentLoaded',function(){document.documentElement.setAttribute('data-booted','')})` }} />
        <ThemeProvider>
          <LanguageProvider>
            {/* No Suspense around the page: anything that waits on the URL here would push the whole page to browser-only rendering */}
            <PostHogProvider>
              {children}
            </PostHogProvider>
            <SplashGate />
          </LanguageProvider>
        </ThemeProvider>
        {/* Analytics loads after the page is interactive, so it never competes with the first paint */}
        <Script src="https://www.googletagmanager.com/gtag/js?id=G-4F5H83BZ8G" strategy="lazyOnload" />
        <Script id="ga-init" strategy="lazyOnload">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-4F5H83BZ8G');`}</Script>
      </body>
    </html>
  )
}
