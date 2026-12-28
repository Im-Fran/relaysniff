import { usePageContext } from 'vike-react/usePageContext'
import { DEFAULT_LOCALE, localizedPath, messages } from '../shared/i18n.ts'

export function useI18n() {
  const pageContext = usePageContext()
  const locale = pageContext.locale ?? DEFAULT_LOCALE
  return { locale, t: messages[locale], href: (path: string) => localizedPath(locale, path) }
}
