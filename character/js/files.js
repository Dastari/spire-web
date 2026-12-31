// Everything that is not a program comes through here, so that a page that
// cannot fetch (one file opened from a disk) can hand the bytes over itself.
export const files = { load: async (name) => { const r = await fetch(name); if (!r.ok) throw new Error(name + " is missing"); return r.arrayBuffer(); } };
export const text = async (name) => new TextDecoder().decode(await files.load(name));
export const unpack = async (name) => new Response(new Blob([await files.load(name)]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
