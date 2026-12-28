import type { PageContext } from 'vike/types'
import { DEFAULT_LOCALE } from '../lib/i18n.ts'

export const lang = (pageContext: PageContext) => pageContext.locale ?? DEFAULT_LOCALE
