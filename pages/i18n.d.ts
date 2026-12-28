import type { Locale } from '../shared/i18n.ts'

declare global {
  namespace Vike {
    interface PageContext {
      locale: Locale
    }
  }
}
