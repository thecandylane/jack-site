/** A 16-bit WAV file from [left, right] pieces of samples, as an ArrayBuffer. */
export function wav(pieces, rate) {
  const frames = pieces.reduce((n, [l]) => n + l.length, 0), out = new DataView(new ArrayBuffer(44 + frames * 4));
  const word = (at, s) => { for (let i = 0; i < 4; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); out.setUint32(4, 36 + frames * 4, true); word(8, 'WAVE'); word(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, rate, true);
  out.setUint32(28, rate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); word(36, 'data'); out.setUint32(40, frames * 4, true);
  let at = 44;
  for (const [l, r] of pieces) for (let i = 0; i < l.length; i++) for (const x of [l[i], r[i]]) { out.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true); at += 2; }
  return out.buffer;
}
