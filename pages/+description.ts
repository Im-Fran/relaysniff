import type { PageContext } from 'vike/types'
import { DEFAULT_LOCALE, messages } from '../lib/i18n.ts'

export const description = (pageContext: PageContext) => messages[pageContext.locale ?? DEFAULT_LOCALE].description
