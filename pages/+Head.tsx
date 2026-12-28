import { usePageContext } from 'vike-react/usePageContext'
import { LOCALES, localizedPath } from '../shared/i18n.ts'
import { SITE_URL } from '../shared/site.ts'

// Before first paint, so the chosen theme does not flash.
const applyTheme = `try{const t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}`

export default function Head() {
  const { urlPathname } = usePageContext()
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="light dark" />
      {LOCALES.map((locale) => (
        <link key={locale} rel="alternate" hrefLang={locale} href={SITE_URL + localizedPath(locale, urlPathname)} />
      ))}
      <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><circle cx='4' cy='4' r='3' fill='%234a2bff'/></svg>" />
    </>
  )
}
