import type { Metadata, Viewport } from 'next'
import { Analytics } from '@vercel/analytics/next'
import { siteDescription, siteName, siteTitle, siteUrl } from '@/lib/site'
import './globals.css'
import { ExploreHost } from '@/components/explore/explore-host'
import { getGitHubShowcase } from '@/lib/github'
import { MotionPreferences } from '@/components/motion-preferences'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  applicationName: siteName,
  authors: [{ name: siteName, url: siteUrl }],
  creator: siteName,
  publisher: siteName,
  category: 'technology',
  keywords: [
    'software engineer Nepal',
    'compiler engineer',
    'Sajilo programming language',
    'C++ compiler',
    'C++ developer Nepal',
    'C++ systems engineer',
    'systems programming',
    'network software engineer',
    'remote software engineer',
    'remote developer Nepal',
    'performance engineering',
    'Suraj Adhikari',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'profile',
    url: '/',
    title: siteTitle,
    description: siteDescription,
    siteName,
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f5ef' },
    { media: '(prefers-color-scheme: dark)', color: '#1b1c20' },
  ],
  colorScheme: 'dark light',
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const github = await getGitHubShowcase()
  // Every project is a prayer flag at Camp II.
  const climbProjects = github.repositories.map((repo) => ({
    name: repo.name,
    url: repo.html_url,
    homepage: repo.homepage,
    language: repo.language,
    description: repo.description,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
  }))
  return (
    <html lang="en" className="bg-background" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint, on every page. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('suraj-theme');document.documentElement.classList.toggle('dark',t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches)}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <MotionPreferences>
          {children}
          <ExploreHost projects={climbProjects} />
        </MotionPreferences>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
