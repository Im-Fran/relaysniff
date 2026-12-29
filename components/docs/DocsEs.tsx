import { CATEGORIES } from '../../shared/index.ts'
import { messages } from '../../shared/i18n.ts'
import { REPO_URL } from '../../shared/site.ts'
import { curl, java, javascript, python, report, response } from './examples.ts'

export function DocsEs() {
  return (
    <>
      <h1>Documentación</h1>
      <p className="lead">Consultar no requiere registro ni clave. La versión 1 de la API es estable.</p>

      <h2>Consultar una IP</h2>
      <p>
        <code>POST /api/v1/check</code> con un cuerpo JSON <code>{'{"ip":"…"}'}</code> de hasta 256 bytes. Es un POST para que la IP no quede en ninguna URL ni registro.
      </p>
      <pre>{curl}</pre>
      <pre>{response}</pre>
      <p>
        Las IP privadas y reservadas responden <code>listed: false</code>. Las IPv4 mapeadas en IPv6 se tratan como IPv4. <code>data_updated_at</code> es la fecha, según la fuente, de la categoría más
        antigua. CORS está abierto.
      </p>
      <h3>Categorías</h3>
      <table>
        <tbody>
          {CATEGORIES.map((category) => (
            <tr key={category}>
              <td>
                <code>{category}</code>
              </td>
              <td>{messages.es.categories[category]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Dentro de v1 solo se añaden campos y categorías: ignora lo que no conozcas. Un cambio incompatible se publicará en otra versión con 6 meses de aviso.</p>

      <h3>Errores</h3>
      <p>
        Vienen como <code>{'{"error":{"code":"…","message":"…"}}'}</code>.
      </p>
      <table>
        <tbody>
          <tr>
            <td><code>400 invalid_ip</code></td>
            <td>El cuerpo no tiene una IPv4 o IPv6 válida.</td>
          </tr>
          <tr>
            <td><code>429 rate_limited</code></td>
            <td>Has superado el límite. Espera lo que indica Retry-After.</td>
          </tr>
          <tr>
            <td><code>503 data_unavailable</code></td>
            <td>El servicio no puede responder ahora.</td>
          </tr>
        </tbody>
      </table>

      <h2>Reportar una IP</h2>
      <p>
        <code>POST /api/v1/reports</code> con un token. Por ahora los tokens se entregan a mano; todavía no hay registro.
      </p>
      <pre>{report}</pre>
      <p>
        <code>category</code> es <code>bot</code> o <code>spam</code>. La dirección debe ser pública; en IPv6 se reporta y se lista el bloque /64. La respuesta es <code>202 {'{"accepted":true}'}</code> y no dice si la dirección está listada. El límite es de 60 reportes por minuto por cuenta.
      </p>
      <h3>Cuándo se lista una dirección</h3>
      <p>
        Cuando, en 24 horas, la reportan al menos 5 usuarios desde redes distintas y el total llega a 10, contando las redes anónimas. El reporte anónimo aún no está abierto, así que por ahora hacen falta 10 usuarios. Sale cuando dejan de llegar reportes. La lista se rehace cada 5 minutos y también está en <a href="/lists/v1/bot.txt">bot.txt</a> y <a href="/lists/v1/spam.txt">spam.txt</a>. Son señales de la comunidad, no pruebas.
      </p>
      <h3>Errores al reportar</h3>
      <table>
        <tbody>
          <tr>
            <td><code>400 invalid_ip</code></td>
            <td>No es una IPv4 o IPv6 pública.</td>
          </tr>
          <tr>
            <td><code>400 invalid_category</code></td>
            <td>La categoría no es <code>bot</code> ni <code>spam</code>.</td>
          </tr>
          <tr>
            <td><code>401 invalid_token</code></td>
            <td>Token ausente, desconocido o revocado.</td>
          </tr>
          <tr>
            <td><code>429 rate_limited</code></td>
            <td>Has superado el límite. Espera lo que indica Retry-After.</td>
          </tr>
          <tr>
            <td><code>503 reports_unavailable</code></td>
            <td>Ahora no se pueden recibir reportes.</td>
          </tr>
        </tbody>
      </table>

      <h2>Límites</h2>
      <p>
        120 consultas por minuto y 30 cada 10 segundos por IP de origen (en IPv6, por bloque /64). El corte de 10 segundos lo aplica el firewall y responde 429 sin JSON. El servicio
        es gratuito y no tiene garantía de disponibilidad: trata cualquier respuesta distinta de 200 como «no lo sé».
      </p>

      <h2>Ejemplos</h2>
      <h3>JavaScript</h3>
      <pre>{javascript}</pre>
      <h3>Java (por ejemplo, en un plugin de Minecraft)</h3>
      <pre>{java}</pre>
      <h3>Comprobar en tu equipo (Python)</h3>
      <p>
        Las listas son texto con un CIDR por línea, v4 y v6; las líneas con <code>#</code> son comentarios. Descárgalas como mucho una vez por hora; responden con ETag.
        La fecha de cada una está en <a href="/lists/v1/meta.json">meta.json</a>.
      </p>
      <pre>{python}</pre>

      <h2>Qué no detecta</h2>
      <ul>
        <li>«No listada» no significa «limpia»: significa que ninguna fuente la conoce.</li>
        <li>No detecta proxies residenciales, VPN propias en redes no catalogadas ni abuso detrás de CGNAT.</li>
        <li>«hosting» incluye redes de contenido y nube (por ejemplo, Cloudflare WARP) y no implica mala intención.</li>
        <li>La cobertura de «vpn» y «proxy» es baja. No bloquees a nadie solo por este resultado.</li>
      </ul>

      <h2>Privacidad</h2>
      <p>
        La IP que consultas solo está en memoria mientras se responde: no se guarda y no hay registros de la aplicación. Las direcciones que reportas se guardan hasta 7 días, con un hash con clave de la red desde la que reportas. Cloudflare, que aloja el servicio, procesa el tráfico y ve la IP
        desde la que llamas. Si no quieres enviar direcciones de tus usuarios, usa las listas.
      </p>

      <h2>Fuentes y licencia</h2>
      <p>
        <a href="https://github.com/openasn/openasn">OpenASN</a> (hosting y VPN, con datos de <a href="https://www.routeviews.org/">RouteViews</a> y X4BNet),{' '}
        <a href="https://metrics.torproject.org/">Tor Project</a> (Tor) y <a href="https://github.com/monosans/proxy-list">monosans/proxy-list</a> (proxies). Las listas se publican bajo{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/deed.es">CC BY 4.0</a>; si las redistribuyes, incluye <a href="/lists/v1/NOTICE.txt">NOTICE.txt</a>. El{' '}
        <a href={REPO_URL}>código</a> es MIT.
      </p>

      <h2>Reportar errores</h2>
      <p>
        Abre un reporte de <a href={`${REPO_URL}/issues/new?template=false-positive.yml`}>falso positivo</a> o de{' '}
        <a href={`${REPO_URL}/issues/new?template=missing-network.yml`}>red que falta</a>. Son públicos en GitHub: no incluyas datos personales.
      </p>
    </>
  )
}
