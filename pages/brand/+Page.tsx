import { useI18n } from '../../components/useI18n.ts'

// Previews keep a fixed background: each file is drawn for one, whatever the theme of the site.
const LIGHT = '#ffffff'
const DARK = '#0c0c14'
const COLORS = [
  ['accent', '#4a2bff', '#9d8bff'],
  ['ink', '#0d0d14', '#f1f1f8'],
  ['background', LIGHT, DARK],
] as const

function Asset({ label, file, bg = LIGHT, formats = ['svg', 'png'] }: { label: string; file: string; bg?: string; formats?: string[] }) {
  return (
    <figure>
      <div className="tile" style={{ background: bg }}>
        <img src={`/brand/${file}.${formats[0]}`} alt={label} loading="lazy" />
      </div>
      <figcaption>
        <span>{label}</span>
        <span>
          {formats.map((format) => (
            <a key={format} href={`/brand/${file}.${format}`} download aria-label={`${label}, ${format.toUpperCase()}`}>
              {' '}
              {format.toUpperCase()}
            </a>
          ))}
        </span>
      </figcaption>
    </figure>
  )
}

export default function Page() {
  const { t } = useI18n()
  const b = t.brand

  return (
    <>
      <h1>{b.heading}</h1>
      <p className="lead">{b.lead}</p>

      <h2>{b.nameTitle}</h2>
      <p>{b.name}</p>

      <h2>{b.logoTitle}</h2>
      <p>{b.logo}</p>
      <div className="assets">
        <Asset label={`${b.horizontal}, ${b.onLight}`} file="logo-horizontal" />
        <Asset label={`${b.horizontal}, ${b.onDark}`} file="logo-horizontal-dark" bg={DARK} />
        <Asset label={`${b.stacked}, ${b.onLight}`} file="logo-stacked" />
        <Asset label={`${b.stacked}, ${b.onDark}`} file="logo-stacked-dark" bg={DARK} />
        <Asset label={`${b.mark}, ${b.onLight}`} file="mark" />
        <Asset label={`${b.mark}, ${b.onDark}`} file="mark-dark" bg={DARK} />
        <Asset label={`${b.mono}, ${b.onLight}`} file="mark-mono-black" />
        <Asset label={`${b.mono}, ${b.onDark}`} file="mark-mono-white" bg={DARK} />
      </div>

      <h2>{b.iconTitle}</h2>
      <div className="assets">
        <Asset label={b.icon} file="icon" formats={['svg']} />
        <Asset label={`${b.icon} 1024 px`} file="icon-1024" formats={['png']} />
        <Asset label={b.avatar} file="avatar-500" formats={['png']} />
        <Asset label={b.social} file="github-social-preview" formats={['png']} />
      </div>

      <h2>{b.colorsTitle}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">{b.use}</th>
            <th scope="col">{b.light}</th>
            <th scope="col">{b.dark}</th>
          </tr>
        </thead>
        <tbody>
          {COLORS.map(([name, ...values]) => (
            <tr key={name}>
              <td>{b[name]}</td>
              {values.map((value) => (
                <td key={value}>
                  <span className="chip" style={{ background: value }} />
                  <code>{value}</code>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{b.typeTitle}</h2>
      <p>{b.type}</p>

      <h2>{b.rulesTitle}</h2>
      <ul>
        {b.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </>
  )
}
