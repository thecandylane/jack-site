// The shape agent-obf's feedback must have (agent-obf src/feedback.js builds it). Anything else is refused.
const SURFACES = ['cli', 'extension', 'word', 'gateway', 'mcp', 'web'];
const KINDS = ['bug', 'missed', 'wrong', 'idea', 'other'];
const str = (v, max) => typeof v === 'string' && v.length <= max;

/** { surface, version, kind, message, diag (JSON text or null), contact (or null) } or { error }. */
export function checkFeedback(b) {
  if (!b || typeof b !== 'object' || b.v !== 1) return { error: 'unknown report version' };
  if (!SURFACES.includes(b.surface)) return { error: 'unknown surface' };
  if (!KINDS.includes(b.kind)) return { error: 'unknown kind' };
  if (!str(b.version, 20) || !b.version) return { error: 'bad version' };
  if (!str(b.message, 4000) || !b.message.trim()) return { error: 'bad message' };
  if (b.contact != null && !str(b.contact, 200)) return { error: 'bad contact' };
  let diag = null;
  if (b.diag != null) {
    const entries = typeof b.diag === 'object' && !Array.isArray(b.diag) ? Object.entries(b.diag) : null;
    if (!entries || entries.length > 30 || !entries.every(([k, v]) => k.length <= 40 && (typeof v === 'number' || typeof v === 'boolean' || str(v, 120)))) return { error: 'bad diagnostics' };
    diag = JSON.stringify(b.diag);
  }
  return { surface: b.surface, version: b.version, kind: b.kind, message: b.message, diag, contact: b.contact ?? null };
}
