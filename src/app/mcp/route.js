import { getCloudflareContext } from '@opennextjs/cloudflare';
import { answer } from '@/lib/music/mcp';

// schliewesystems.com/mcp: a visitor's own AI builds pedalboards for /music here (src/lib/music/mcp.js). It keeps nothing,
// needs no account and calls no model.
export const dynamic = 'force-dynamic';

const MAX_BODY = 40_000;
const json = (body, status) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const refuse = (status, message, code = -32600) => json({ jsonrpc: '2.0', id: null, error: { code, message } }, status);

export async function POST(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== `https://${request.headers.get('host')}`) return refuse(403, 'This origin may not call the server.'); // the protocol asks for this; AI apps send no origin
  let env = {};
  try { env = getCloudflareContext().env; } catch {} // next start has no bindings
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (env.MCP_PER_IP && !(await env.MCP_PER_IP.limit({ key: ip })).success) return refuse(429, 'Too many requests. Try again in a minute.');

  if (Number(request.headers.get('content-length')) > MAX_BODY) return refuse(413, 'The request is too large.');
  const text = await request.text();
  if (text.length > MAX_BODY) return refuse(413, 'The request is too large.');
  let message;
  try { message = JSON.parse(text); } catch { return refuse(400, 'That is not JSON.', -32700); }
  const { status, body } = await answer(message, (name) => request.headers.get(name));
  return body ? json(body, status) : new Response(null, { status });
}

// Older clients try to open a stream first; 405 tells them that there is none.
export const GET = () => new Response('This address is for AI apps (MCP). The pedalboard itself is at https://schliewesystems.com/music\n', { status: 405, headers: { allow: 'POST', 'content-type': 'text/plain; charset=utf-8' } });
export const DELETE = () => new Response(null, { status: 405, headers: { allow: 'POST' } });
