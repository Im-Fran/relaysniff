import type { Locale } from '../lib/i18n.ts'

declare global {
  namespace Vike {
    interface PageContext {
      locale: Locale
    }
  }
}
