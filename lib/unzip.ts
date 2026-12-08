// Read a ZIP (stored or deflated) with the platform's DecompressionStream, for Notion exports.

// A zip can unpack to gigabytes ("zip bomb"); stop once this much has come out, in total.
export const MAX_UNZIPPED = 200 * 1024 * 1024;

/** Inflate, giving up as soon as the output passes `limit` bytes, so a lying header can't exhaust memory. */
async function inflate(data: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error("Zip is too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Every file in the zip. Zips inside it (Notion splits big exports that way) are opened too. */

export async function readZip(buf: ArrayBuffer, depth = 0, budget = { left: MAX_UNZIPPED }): Promise<{ path: string; data: Uint8Array }[]> {
  const v = new DataView(buf);
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("Not a zip file");
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const out: { path: string; data: Uint8Array }[] = [];
  for (let k = 0; k < count; k++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error("Broken zip directory");
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const unpacked = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const extraLen = v.getUint16(at + 30, true);
    const commentLen = v.getUint16(at + 32, true);
    const local = v.getUint32(at + 42, true);
    const path = dec.decode(new Uint8Array(buf, at + 46, nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    if (path.endsWith("/") || (method !== 0 && method !== 8)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (unpacked > budget.left || start + size > buf.byteLength) throw new Error("Zip is too large or damaged");
    const raw = new Uint8Array(buf.slice(start, start + size));
    const data = method === 8 ? await inflate(raw, budget.left) : raw;
    budget.left -= data.length;
    if (budget.left < 0) throw new Error("Zip is too large");
    if (/\.zip$/i.test(path) && depth < 2) out.push(...(await readZip(data.slice().buffer, depth + 1, budget)));
    else out.push({ path, data });
  }
  return out;
}
