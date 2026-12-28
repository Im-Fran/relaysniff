import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { CATEGORIES, type Category } from '../../shared/index.ts'
import { CATEGORY_NAMES, REPO_URL } from '../../shared/site.ts'
import { useI18n } from '../../components/useI18n.ts'
import { Swarm } from '../../components/Swarm.tsx'

type Result = { ip: string; listed: boolean; categories: Category[] }
type Meta = { categories: Record<string, { updated_at: string; ranges: number; stale: boolean }> }
type ErrorKind = 'rateLimited' | 'invalid' | 'unavailable'

export default function Page() {
  const { locale, t } = useI18n()
  const [ip, setIp] = useState('')
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState<ErrorKind>()
  const [busy, setBusy] = useState(false)
  const [meta, setMeta] = useState<Meta>()

  useEffect(() => {
    fetch('/lists/v1/meta.json')
      .then((r) => (r.ok ? r.json() : undefined))
      .then(setMeta, () => {})
  }, [])

  async function check(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    setResult(undefined)
    try {
      const response = await fetch('/api/v1/check', { method: 'POST', body: JSON.stringify({ ip: ip.trim() }) })
      // The firewall rule answers 429 without JSON: the status is enough.
      if (response.ok) setResult(await response.json())
      else setError(response.status === 429 ? 'rateLimited' : response.status === 400 ? 'invalid' : 'unavailable')
    } catch {
      setError('unavailable')
    } finally {
      setBusy(false)
    }
  }

  const date = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short' })

  return (
    <>
      <Swarm idle={t.home.swarm} result={result?.categories} none={t.home.swarmNone} />

      <div className="intro">
        <h1>{t.home.heading}</h1>
        <p className="lead">{t.home.lead}</p>
        <form className="lookup" onSubmit={check}>
          <label htmlFor="ip">{t.home.label}</label>
          <input id="ip" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="185.220.101.1" autoComplete="off" spellCheck={false} required />
          <button disabled={busy}>{busy ? t.home.checking : t.home.check}</button>
        </form>
      </div>

      <div className="result" aria-live="polite">
        {error && <p className="error">{t.errors[error]}</p>}
        {result && (
          <>
            <p>
              <code>{result.ip}</code> {result.listed ? t.home.listed : t.home.unlisted}
            </p>
            <ul className="verdict">
              {CATEGORIES.map((category) => {
                const on = result.categories.includes(category)
                return (
                  <li key={category} className={on ? 'on' : undefined} style={{ '--c': `var(--${category})` } as CSSProperties}>
                    <b>{CATEGORY_NAMES[category]}</b>
                    <strong>{on ? t.home.yes : t.home.no}</strong>
                    {t.categories[category]}
                  </li>
                )
              })}
            </ul>
            <p>
              {t.home.wrong} <a href={`${REPO_URL}/issues/new?template=false-positive.yml&ip=${encodeURIComponent(result.ip)}`}>{t.home.reportFalse}</a> {t.home.or}{' '}
              <a href={`${REPO_URL}/issues/new?template=missing-network.yml`}>{t.home.reportMissing}</a>. {t.home.public}
            </p>
          </>
        )}
      </div>

      <h2>{t.home.downloads}</h2>
      <p>{t.home.downloadsLead}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t.home.list}</th>
            <th scope="col">{t.home.ranges}</th>
            <th scope="col">{t.home.updated}</th>
          </tr>
        </thead>
        <tbody>
          {CATEGORIES.map((category) => {
            const info = meta?.categories[category]
            return (
              <tr key={category}>
                <td>
                  <a href={`/lists/v1/${category}.txt`}>{category}.txt</a>
                </td>
                <td>{info ? info.ranges.toLocaleString(locale) : meta ? '—' : '…'}</td>
                <td>
                  {info ? date(info.updated_at) : meta ? '—' : '…'}
                  {info?.stale && ` (${t.home.failing})`}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
  )
}
