import type { PageContext } from 'vike/types'
import { DEFAULT_LOCALE, messages } from '../shared/i18n.ts'

export const title = (pageContext: PageContext) => messages[pageContext.locale ?? DEFAULT_LOCALE].title
