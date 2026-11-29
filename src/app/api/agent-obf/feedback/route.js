import { getCloudflareContext } from '@opennextjs/cloudflare';
import { checkFeedback } from '@/lib/agent-obf-feedback';

// agent-obf's feedback: notes people choose to send from the CLI, the browser extension and the Word add-in. The
// note was scrubbed on their machine before it left. Stored in D1 (FEEDBACK_DB, schema db/agent-obf-feedback.sql)
// with the country Cloudflare saw, and no IP address or user agent. Read it with
//   npx wrangler d1 execute agent-obf-feedback --remote --command "SELECT * FROM feedback ORDER BY id DESC LIMIT 50"
export const dynamic = 'force-dynamic';

// extension pages (chrome-extension://, moz-extension://) and the Word pane post from their own origins
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (status, body) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });

function env() {
  try { return getCloudflareContext().env; } catch { return {}; } // next start / next dev without bindings
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request) {
  const e = env();
  if (!e.FEEDBACK_DB) return json(503, { error: 'feedback is not set up yet' });
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (e.FEEDBACK_PER_IP && !(await e.FEEDBACK_PER_IP.limit({ key: ip })).success) return json(429, { error: 'too many reports; try again in a minute' });
  const raw = await request.text();
  if (raw.length > 16_384) return json(413, { error: 'too large' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'not JSON' }); }
  const r = checkFeedback(body);
  if (r.error) return json(400, { error: r.error });
  let country = null;
  try { country = getCloudflareContext().cf?.country ?? null; } catch {}
  await e.FEEDBACK_DB.prepare('INSERT INTO feedback (at, surface, version, kind, message, diag, contact, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), r.surface, r.version, r.kind, r.message, r.diag, r.contact, country).run();
  return json(200, { ok: true });
}
