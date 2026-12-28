import type { PageContext } from 'vike/types'
import { DEFAULT_LOCALE, messages } from '../lib/i18n.ts'

export const title = (pageContext: PageContext) => messages[pageContext.locale ?? DEFAULT_LOCALE].title
