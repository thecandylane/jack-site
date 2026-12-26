// The pedalboard tools for a visitor's own AI, as an MCP server without state (src/app/mcp/route.js serves it). It answers
// the 2026-07-28 protocol, where each request stands alone, and the older ones that begin with `initialize`.
// Spec: modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
// The AI picks the pedals and settings; this only checks them and makes the link and the Pure Data file.
import { MODULES } from './modules.js';
import { chainOf, packPatch, readPatch, sourceOf, tidy } from './patch.js';
import { pdFolder, toPd } from './pd.js';
import { STARTERS } from './starters.js';

const PAGE = 'https://schliewesystems.com/music';
const MODERN = ['2026-07-28'], LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const META = 'io.modelcontextprotocol/', INFO = { name: 'schliewesystems-pedalboard', title: 'Pedalboard', version: '1.0.0' };
const INSTRUCTIONS = 'Builds guitar pedalboards that play in the browser at schliewesystems.com/music. Call list_pedals once for the pedals and their ranges, '
  + 'then make_pedalboard, and give the person the link it returns. They press play, plug in a guitar if they have one, and can change everything by hand. '
  + 'Call pure_data_file only when they want the board on a Raspberry Pi or in Pure Data.';
const MAX_PEDALS = 16, DAY = 86_400_000;

const RIFFS = MODULES.guitar.choices.riff;
const PEDALS = Object.entries(MODULES).filter(([type, m]) => m.pedal && !m.code && type !== 'tuner'); // code is left out: a link must not bring a program along
const settingsOf = (spec) => ({
  ...Object.fromEntries(Object.entries(spec.choices ?? {}).map(([k, list]) => [k, { one_of: list, default: list[0] }])),
  ...Object.fromEntries(Object.entries(spec.knobs).map(([k, s]) => [k, { label: s.label, min: s.min, max: s.max, default: s.def, ...(s.unit && (s.unit === '%' ? { note: '1 is 100%' } : { unit: s.unit })) }])),
});
/** A board of this page in the form make_pedalboard takes, so the AI sees boards that sound right. */
const asExample = ({ name, about, make }) => {
  const patch = make(), at = (id) => patch.modules.find((m) => m.id === id);
  return { name, about, riff: at('guitar1').choices.riff, pedals: chainOf(patch).ids.map((id) => { const m = at(id); return { type: m.type, on: m.on, settings: { ...m.choices, ...m.knobs } }; }) };
};
const catalog = () => ({
  order: 'Pedals run from the guitar to the output in the order you give them.',
  pedals: PEDALS.map(([type, spec]) => ({ type, name: spec.name, does: spec.does, settings: settingsOf(spec) })),
  riffs: RIFFS,
  examples: STARTERS.filter((s) => sourceOf(s.make())).map(asExample),
});

/** The board for what the AI sent, or an error that lists all that is wrong with it, so it can repair it in one go. */
export function boardFrom(args) {
  const wrong = [], isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), types = PEDALS.map(([t]) => t), count = {};
  const { name = 'My pedalboard', riff = 'blues', bpm = 100, pedals } = isObj(args) ? args : {}, tempo = MODULES.guitar.knobs.bpm;
  if (typeof name !== 'string' || name.length > 60) wrong.push('name must be text of up to 60 characters.');
  if (!RIFFS.includes(riff)) wrong.push(`riff must be one of ${RIFFS.join(', ')}.`);
  if (!(typeof bpm === 'number' && bpm >= tempo.min && bpm <= tempo.max)) wrong.push(`bpm must be a number from ${tempo.min} to ${tempo.max}.`);
  if (!Array.isArray(pedals) || !pedals.length || pedals.length > MAX_PEDALS) throw new Error([...wrong, `pedals must be a list of 1 to ${MAX_PEDALS} pedals.`].join('\n'));
  const modules = [{ id: 'guitar1', type: 'guitar', choices: { riff }, knobs: { bpm } }];
  pedals.forEach((p, i) => {
    const here = `Pedal ${i + 1}`;
    if (!isObj(p) || !types.includes(p.type)) { wrong.push(`${here}: type must be one of ${types.join(', ')}.`); return; }
    const spec = MODULES[p.type], m = { id: `${p.type}${(count[p.type] = (count[p.type] ?? 0) + 1)}`, type: p.type, on: p.on ?? true, knobs: {}, choices: {} };
    if (typeof m.on !== 'boolean') wrong.push(`${here} (${p.type}): on must be true or false.`);
    if (p.settings !== undefined && !isObj(p.settings)) { wrong.push(`${here} (${p.type}): settings must be an object.`); return; }
    for (const [key, v] of Object.entries(p.settings ?? {})) {
      const knob = Object.hasOwn(spec.knobs, key) && spec.knobs[key], choice = Object.hasOwn(spec.choices ?? {}, key) && spec.choices[key];
      if (choice) { if (choice.includes(v)) m.choices[key] = v; else wrong.push(`${here} (${p.type}): ${key} must be one of ${choice.join(', ')}.`); }
      else if (knob) { if (typeof v === 'number' && v >= knob.min && v <= knob.max) m.knobs[key] = v; else wrong.push(`${here} (${p.type}): ${key} must be a number from ${knob.min} to ${knob.max}.`); }
      else wrong.push(`${here} (${p.type}): there is no setting ${JSON.stringify(key.slice(0, 40))}. It has ${Object.keys(settingsOf(spec)).join(', ')}.`);
    }
    modules.push(m);
  });
  if (wrong.length) throw new Error(wrong.join('\n'));
  modules.push({ id: 'out1', type: 'out' });
  return tidy(readPatch({ v: 1, name, modules, cables: modules.slice(1).map((m, i) => [modules[i].id, 'out', m.id, 'in']) }));
}

const BOARD = {
  type: 'object', additionalProperties: false, required: ['pedals'],
  properties: {
    name: { type: 'string', maxLength: 60, description: 'A short name for the board.' },
    riff: { type: 'string', enum: RIFFS, description: 'What the built-in guitar plays when nobody has plugged in a guitar. Default blues.' },
    bpm: { type: 'number', minimum: MODULES.guitar.knobs.bpm.min, maximum: MODULES.guitar.knobs.bpm.max, description: 'Tempo of the riff. Default 100.' },
    pedals: { type: 'array', minItems: 1, maxItems: MAX_PEDALS, description: 'The pedals in order, from the guitar to the output.', items: {
      type: 'object', additionalProperties: false, required: ['type'],
      properties: {
        type: { type: 'string', enum: PEDALS.map(([t]) => t) },
        on: { type: 'boolean', description: 'false puts the pedal on the board switched off. Default true.' },
        settings: { type: 'object', additionalProperties: { type: ['number', 'string'] }, description: 'Settings by the names list_pedals gives. What you leave out keeps its default.' },
      },
    } },
  },
};
const HINTS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = {
  list_pedals: {
    title: 'List the pedals', description: 'Every pedal with its settings, their ranges and defaults, and a few boards that sound right. Call it once before make_pedalboard.',
    inputSchema: { type: 'object', additionalProperties: false }, run: async () => ({ text: JSON.stringify(catalog()) }),
  },
  make_pedalboard: {
    title: 'Make a pedalboard', description: 'Checks a pedalboard and returns a link that opens it, ready to play and to change by hand. Nothing is stored: the board is in the link.',
    inputSchema: BOARD, run: async (args) => {
      const patch = boardFrom(args), link = `${PAGE}#p=${await packPatch(patch)}`;
      const row = chainOf(patch).ids.map((id) => { const m = patch.modules.find((x) => x.id === id); return `${MODULES[m.type].name}${m.on ? '' : ' (off)'}`; });
      return { text: `${patch.name || 'The board'}: guitar > ${row.join(' > ')} > output\n${link}\nGive the person the whole link, unchanged. They press play to hear it, or plug in a guitar.` };
    },
  },
  pure_data_file: {
    title: 'Pure Data file', description: 'The same board as a Pure Data patch (main.pd), for a Raspberry Pi with a Pisound and Patchbox OS or any computer with Pure Data. Takes the same input as make_pedalboard.',
    inputSchema: BOARD, run: async (args) => {
      const patch = boardFrom(args), { text, missing } = toPd(patch);
      return { text: [`Save the text below as main.pd. On Patchbox OS it goes in /usr/local/puredata-patches/${pdFolder(patch.name)}/main.pd. It has not been tried on a real Pi yet.`,
        ...(missing.length ? [`These do not carry over fully:\n${missing.map((m) => `- ${m}`).join('\n')}`] : [])].join('\n'), file: text };
    },
  },
};
const LIST = Object.entries(TOOLS).map(([name, { title, description, inputSchema }]) => ({ name, title, description, inputSchema, annotations: { title, ...HINTS } }));

async function call(params) {
  const tool = typeof params?.name === 'string' && Object.hasOwn(TOOLS, params.name) && TOOLS[params.name];
  if (!tool) return null;
  try {
    const { text, file } = await tool.run(params.arguments ?? {});
    return { content: [text, file].filter(Boolean).map((t) => ({ type: 'text', text: t })), isError: false };
  } catch (e) { return { content: [{ type: 'text', text: e.message }], isError: true }; } // the AI reads this and tries again
}

/** The name in a header, which a client may send in base64 when it is not plain ASCII. */
const plain = (v) => { const b = /^=\?base64\?(.*)\?=$/.exec(v ?? ''); if (!b) return v; try { return new TextDecoder().decode(Uint8Array.from(atob(b[1]), (c) => c.charCodeAt(0))); } catch { return null; } };

/** Answers one message. `header(name)` reads a request header. @returns {{ status: number, body?: object }} */
export async function answer(message, header) {
  const id = message?.id, error = (status, code, text, data) => ({ status, body: { jsonrpc: '2.0', ...(id !== undefined && { id }), error: { code, message: text, ...(data && { data }) } } });
  if (message === null || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one JSON-RPC request at a time.' } } };
  if (id === undefined) return { status: 202 };
  if (typeof id !== 'string' && !Number.isInteger(id)) return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'The id must be text or a whole number.' } } };

  const { method, params } = message, meta = params?._meta, asked = meta?.[`${META}protocolVersion`], version = header('mcp-protocol-version');
  const modern = asked !== undefined || MODERN.includes(version);
  if (modern) {
    if (typeof asked !== 'string' || meta[`${META}clientCapabilities`] === null || typeof meta[`${META}clientCapabilities`] !== 'object') return error(400, -32602, 'The request needs protocolVersion and clientCapabilities in _meta.');
    if (version !== asked) return error(400, -32020, 'Header mismatch: MCP-Protocol-Version does not match _meta.');
    if (!MODERN.includes(asked)) return error(400, -32022, 'Unsupported protocol version', { supported: [...MODERN, ...LEGACY], requested: asked });
    if (header('mcp-method') !== method) return error(400, -32020, 'Header mismatch: Mcp-Method does not match the method.');
    if (method === 'tools/call' && plain(header('mcp-name')) !== params.name) return error(400, -32020, 'Header mismatch: Mcp-Name does not match the tool.');
  } else if (version && !LEGACY.includes(version) && method !== 'initialize') return error(400, -32600, `Unsupported protocol version. This server speaks ${[...MODERN, ...LEGACY].join(', ')}.`);

  const ok = (result, cached) => ({ status: 200, body: { jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', ...result, ...(cached && { ttlMs: DAY, cacheScope: 'public' }), _meta: { [`${META}serverInfo`]: INFO } } : result } });
  if (modern && method === 'server/discover') return ok({ supportedVersions: [...MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: INSTRUCTIONS }, true);
  if (!modern && method === 'initialize') return ok({ protocolVersion: LEGACY.includes(params?.protocolVersion) ? params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: INFO, instructions: INSTRUCTIONS });
  if (!modern && method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: LIST }, true);
  if (method === 'tools/call') { const result = await call(params); return result ? ok(result) : error(modern ? 400 : 200, -32602, 'There is no such tool.'); }
  return error(modern ? 404 : 200, -32601, 'Method not found');
}
