import { usePageContext } from 'vike-react/usePageContext'
import { useI18n } from '../../components/useI18n.ts'

export default function Page() {
  const { is404 } = usePageContext()
  const { t, href } = useI18n()
  return (
    <>
      <h1>{is404 ? t.notFound.missing : t.notFound.failed}</h1>
      <p>
        {t.notFound.back} <a href={href('/')}>{t.notFound.checker}</a> {t.notFound.read} <a href={href('/docs')}>{t.notFound.docs}</a>.
      </p>
    </>
  )
}
