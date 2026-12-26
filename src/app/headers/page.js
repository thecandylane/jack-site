import { pageMeta } from '@/lib/site';
import { SECURITY_HEADERS, PATH_HEADERS, CSP_DIRECTIVES, HSTS_NOTE } from '@/lib/security-headers';

export const dynamic = 'force-static';

export const metadata = pageMeta({
  title: 'Security headers',
  description: 'The security headers this site sends, and what each one stops.',
  path: '/headers',
});

// Strength is colour-coded with the phosphor tokens, never a hard-coded colour.
const STRENGTH_COLOR = { strong: 'var(--accent)', weak: 'var(--fg)', info: 'var(--muted)' };

export default function Headers() {
  const weak = CSP_DIRECTIVES.find((d) => d.strength === 'weak');
  const csp = CSP_DIRECTIVES.map(({ directive, value }) => `${directive} ${value}`).join('; ');
  return (
    <main className="wrap you prose">
      <p className="back">$ cat /etc/security-headers</p>
      <h1 className="you-h">Security headers</h1>
      <p className="lede">
        These are the headers this site sends on every response. The page reads them from the same file the site does, so the
        two always match. The raw data is at <a href="/api/headers">/api/headers</a>.
      </p>

      <h2>Content-Security-Policy</h2>
      <p>
        Here is the header in full, then one row per directive. <strong>Strong</strong> ones block a whole kind of attack,{' '}
        <strong>info</strong> ones limit where files come from, and <strong>weak</strong> ones are a compromise.
      </p>
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%' }}><code>{`Content-Security-Policy: ${csp}`}</code></pre>
      <p>
        <strong>One directive is weak: <code>{weak.directive}</code>.</strong> {weak.note}
      </p>
      <table style={{ tableLayout: 'fixed', width: '100%' }}>
        <colgroup>
          <col style={{ width: '7.5rem' }} />
          <col style={{ width: '26%' }} />
          <col />
          <col style={{ width: '6.5rem' }} />
        </colgroup>
        <thead>
          <tr><th>Directive</th><th>Value</th><th>What it stops</th><th>Strength</th></tr>
        </thead>
        <tbody>
          {CSP_DIRECTIVES.map((d) => (
            <tr key={d.directive}>
              <td style={{ overflowWrap: 'anywhere' }}><code>{d.directive}</code></td>
              <td style={{ overflowWrap: 'anywhere' }}><code>{d.value}</code></td>
              <td>{d.note}</td>
              <td style={{ whiteSpace: 'nowrap' }}><span style={{ color: STRENGTH_COLOR[d.strength] }}>{d.strength}</span></td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>The other headers</h2>
      <p>
        Six more headers go out on every response. Two pages have an exception, listed below the table.
      </p>
      <table style={{ tableLayout: 'fixed', width: '100%' }}>
        <colgroup>
          <col style={{ width: '18%' }} />
          <col style={{ width: '24%' }} />
          <col />
        </colgroup>
        <thead>
          <tr><th>Header</th><th>Value</th><th>What it stops</th></tr>
        </thead>
        <tbody>
          {SECURITY_HEADERS.map((h) => (
            <tr key={h.key}>
              <td><code>{h.key}</code></td>
              <td><code>{h.value}</code></td>
              <td>{h.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {PATH_HEADERS.map((h) => (
        <p key={h.source}>
          <strong><a href={h.source}>{h.source}</a> is an exception</strong>. It sends <code>{`${h.key}: ${h.value}`}</code>. {h.note}
        </p>
      ))}
      <p>{HSTS_NOTE}</p>
    </main>
  );
}
