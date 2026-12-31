import { usePageContext } from 'vike-react/usePageContext'
import { DEFAULT_LOCALE, LOCALES, localizedPath, messages } from '../shared/i18n.ts'
import { SITE_URL } from '../shared/site.ts'

// Before first paint, so the chosen theme does not flash.
const applyTheme = `try{const t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}`

export default function Head() {
  const { urlPathname, locale = DEFAULT_LOCALE } = usePageContext()
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="light dark" />
      {LOCALES.map((locale) => (
        <link key={locale} rel="alternate" hrefLang={locale} href={SITE_URL + localizedPath(locale, urlPathname)} />
      ))}
      <link rel="icon" href="/favicon.ico" sizes="48x48" />
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/site.webmanifest" />
      <meta name="theme-color" content="#4a2bff" />
      {/* vike-react already writes og:title and og:description from `title` and `description`. */}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="RelaySniff" />
      <meta property="og:url" content={SITE_URL + localizedPath(locale, urlPathname)} />
      <meta property="og:locale" content={locale === 'es' ? 'es_ES' : 'en_US'} />
      <meta property="og:image" content={`${SITE_URL}/og${locale === 'es' ? '-es' : ''}.png`} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={`RelaySniff: ${messages[locale].home.heading}`} />
      <meta name="twitter:card" content="summary_large_image" />
    </>
  )
}
