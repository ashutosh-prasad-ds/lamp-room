// The book: entries are only ever added. Each one carries the SHA-256 of the one before,
// so a later edit to any entry shows up when the book is checked.

export const FIRST_LINK = "0".repeat(64);

/** JSON with sorted keys, so the same entry always gives the same hash. */
export function canonical(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function sha256(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const body = ({ no, at, type, data, previous }) => canonical({ no, at, type, data, previous });

export async function makeEntry(entries, type, data, at) {
  const last = entries[entries.length - 1];
  const entry = { no: entries.length + 1, at, type, data, previous: last ? last.hash : FIRST_LINK };
  entry.hash = await sha256(body(entry));
  return entry;
}

/** Return the number of the first entry that does not fit the chain, or null. */
export async function firstBrokenEntry(entries) {
  let previous = FIRST_LINK;
  for (const [index, entry] of entries.entries()) {
    if (entry.no !== index + 1 || entry.previous !== previous || entry.hash !== await sha256(body(entry))) {
      return index + 1;
    }
    previous = entry.hash;
  }
  return null;
}
