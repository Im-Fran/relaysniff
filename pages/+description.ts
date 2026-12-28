import type { PageContext } from 'vike/types'
import { DEFAULT_LOCALE, messages } from '../shared/i18n.ts'

export const description = (pageContext: PageContext) => messages[pageContext.locale ?? DEFAULT_LOCALE].description
