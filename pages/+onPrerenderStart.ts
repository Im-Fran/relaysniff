import type { PrerenderContext } from 'vike/types'
import { LOCALES, localizedPath } from '../shared/i18n.ts'

// Every page is generated once per language.
export async function onPrerenderStart(prerenderContext: PrerenderContext) {
  const pageContexts = prerenderContext.pageContexts.flatMap((pageContext) =>
    // There is a single static 404 (404.html), in English
    (pageContext.is404 ? (['en'] as const) : LOCALES).map((locale) => ({
      ...pageContext,
      urlOriginal: pageContext.is404 ? pageContext.urlOriginal : localizedPath(locale, pageContext.urlOriginal),
      locale,
    })),
  )
  return { prerenderContext: { pageContexts } }
}
