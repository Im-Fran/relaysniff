import type { ReactNode } from 'react'
import { usePageContext } from 'vike-react/usePageContext'
import { localizedPath } from '../shared/i18n.ts'
import { REPO_URL } from '../shared/site.ts'
import { useI18n } from '../components/useI18n.ts'
import { Mark } from '../components/Mark.tsx'
import '@fontsource-variable/sora'
import './style.css'

function toggleTheme() {
  const root = document.documentElement
  const dark = (root.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark'
  root.dataset.theme = dark ? 'light' : 'dark'
  try {
    localStorage.setItem('theme', root.dataset.theme)
  } catch {
    // Without storage, the theme lasts as long as the page.
  }
}

export default function Layout({ children }: { children: ReactNode }) {
  const { locale, t, href } = useI18n()
  const { urlPathname } = usePageContext()
  const other = locale === 'en' ? 'es' : 'en'

  return (
    <>
      <header>
        <a className="brand" href={href('/')}>
          <Mark />
          <span>Relay<b>Sniff</b></span>
        </a>
        <nav aria-label={t.nav.main}>
          <a href={href('/docs')}>{t.nav.docs}</a>
          <a href={href('/brand')}>{t.nav.brand}</a>
          <a href={REPO_URL}>{t.nav.code}</a>
          <a href={localizedPath(other, urlPathname)} lang={other} hrefLang={other}>{t.nav.language}</a>
          <button type="button" className="theme" onClick={toggleTheme}>
            {/* CSS shows only the opposite of the current theme, without needing JavaScript to paint. */}
            <span className="to-dark">{t.nav.dark}</span>
            <span className="to-light">{t.nav.light}</span>
          </button>
        </nav>
      </header>
      <main>{children}</main>
      <footer>
        <p>
          {t.footer.licensed} <a href="/lists/v1/NOTICE.txt">{t.footer.license}</a>. {t.footer.privacy}
        </p>
      </footer>
    </>
  )
}
