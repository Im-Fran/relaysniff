import { useI18n } from '../../components/useI18n.ts'
import { DocsEn } from '../../components/docs/DocsEn.tsx'
import { DocsEs } from '../../components/docs/DocsEs.tsx'

export default function Page() {
  return useI18n().locale === 'es' ? <DocsEs /> : <DocsEn />
}
