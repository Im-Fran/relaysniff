import { modifyUrl } from 'vike/modifyUrl'
import type { PageContext } from 'vike/types'
import { splitLocale } from '../shared/i18n.ts'

export function onBeforeRoute(pageContext: PageContext) {
  const { locale, pathname } = splitLocale(pageContext.urlParsed.pathname)
  return { pageContext: { locale, urlLogical: modifyUrl(pageContext.urlParsed.href, { pathname }) } }
}
