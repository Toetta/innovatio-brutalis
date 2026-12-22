// File checks are shared by the form and the Pages function. Never unpack or execute a model.
export const maxModels = 5;
export const maxModelBytes = 10_000_000;
export const modelTypes = ".step,.stp,.stl,.3mf";

export function checkFiles(files) {
  if (!files.length) return "missing";
  if (files.length > maxModels) return "limit";
  let total = 0;
  const names = new Set();
  for (const file of files) {
    if (!file || typeof file.name !== "string" || typeof file.slice !== "function" ||
        !file.size || !/^.+\.(step|stp|stl|3mf)$/i.test(file.name) ||
        /[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(file.name)) return "format";
    const name = file.name.toLowerCase().normalize("NFC");
    if (names.has(name)) return "duplicate";
    names.add(name);
    total += file.size;
  }
  return total > maxModelBytes ? "limit" : "";
}

// Inspect the ZIP directory rather than decompressing untrusted 3MF entries.
async function has3mfModel(file) {
  const offset = Math.max(0, file.size - 65557);
  const bytes = new Uint8Array(await file.slice(offset).arrayBuffer());
  const view = new DataView(bytes.buffer);
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i,true) !== 0x06054b50 || i+22+view.getUint16(i+20,true) !== bytes.length) continue;
    const length = view.getUint32(i+12,true);
    const start = view.getUint32(i+16,true);
    if (!length || length > 1024*1024 || start+length !== offset+i) return false;
    const dir = new DataView(await file.slice(start,start+length).arrayBuffer());
    let model = false, types = false;
    const decoder = new TextDecoder();
    for (let p = 0; p < length;) {
      if (p+46 > length || dir.getUint32(p,true) !== 0x02014b50 || (dir.getUint16(p+8,true) & 1)) return false;
      const n = dir.getUint16(p+28,true);
      const next = p+46+n+dir.getUint16(p+30,true)+dir.getUint16(p+32,true);
      if (next > length) return false;
      const name = decoder.decode(new Uint8Array(dir.buffer,p+46,n));
      if (/^3d\/.+\.model$/i.test(name) && dir.getUint32(p+24,true)>0) model = true;
      if (name === "[Content_Types].xml") types = true;
      p = next;
    }
    return model && types;
  }
  return false;
}

export async function hasModelHeader(file) {
  const head = await file.slice(0,8192).arrayBuffer();
  const view = new DataView(head);
  const type = file.name.split(".").pop().toLowerCase();
  if (type === "3mf") return view.byteLength >= 4 && view.getUint32(0,true) === 0x04034b50 && has3mfModel(file);
  const text = new TextDecoder().decode(head);
  if (type === "stl") {
    if (file.size > 84 && 84 + 50 * view.getUint32(80,true) === file.size) return true;
    return /^\s*solid\b/i.test(text) && /\bfacet\s+normal\b/i.test(text) && /\bvertex\s/i.test(text);
  }
  return /^\s*ISO-10303-21\s*;/i.test(text) && /\bHEADER\s*;/i.test(text);
}
