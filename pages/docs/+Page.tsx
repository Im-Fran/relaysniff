import { useI18n } from '../useI18n.ts'
import { DocsEn } from './DocsEn.tsx'
import { DocsEs } from './DocsEs.tsx'

export default function Page() {
  return useI18n().locale === 'es' ? <DocsEs /> : <DocsEn />
}
