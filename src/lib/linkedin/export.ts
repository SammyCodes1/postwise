import { unzipSync } from "fflate";

// Parse the user's own LinkedIn data export (Settings → Data privacy → Get a
// copy of your data). We only read Profile.csv (Headline, Summary) and
// Shares.csv (past post text). No scraping: the user downloads and uploads it.

export const MAX_EXPORT_BYTES = 5 * 1024 * 1024; // keep under the server-action body limit
const MAX_ENTRY_BYTES = 20 * 1024 * 1024; // zip-bomb guard per extracted CSV
export const MAX_IMPORTED_POSTS = 20;

export type ExportFile = { name: string; bytes: Uint8Array };
export type ParsedExport = {
  headline: string | null;
  about: string | null;
  posts: string[];
  found: string[]; // which CSVs we actually read
};

/** RFC 4180 CSV parser: quoted fields, "" escapes, CR/LF and newlines inside quotes, BOM. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

/** Rows as objects keyed by header; the header is the first row containing `mustHave` (exports sometimes start with notes). */
export function csvRecords(text: string, mustHave: string): Record<string, string>[] {
  const rows = parseCsv(text);
  const norm = (h: string) => h.trim().toLowerCase();
  const hi = rows.findIndex((r) => r.some((h) => norm(h) === norm(mustHave)));
  if (hi < 0) return [];
  const header = rows[hi].map(norm);
  return rows.slice(hi + 1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

export function parseProfileCsv(text: string): { headline: string | null; about: string | null } {
  const rec = csvRecords(text, "Headline")[0];
  if (!rec) return { headline: null, about: null };
  return { headline: rec["headline"] || null, about: rec["summary"] || null };
}

export function parseSharesCsv(text: string, max = MAX_IMPORTED_POSTS): string[] {
  const recs = csvRecords(text, "ShareCommentary");
  return recs
    .map((r) => ({ date: r["date"] ?? "", text: (r["sharecommentary"] ?? "").replace(/\r/g, "").trim() }))
    .filter((r) => r.text.length >= 20)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) // newest first ("YYYY-MM-DD HH:MM:SS")
    .slice(0, max)
    .map((r) => r.text.slice(0, 3000));
}

const base = (name: string) => name.split(/[\\/]/).pop()!.toLowerCase();
const isZip = (f: ExportFile) => f.name.toLowerCase().endsWith(".zip") || (f.bytes[0] === 0x50 && f.bytes[1] === 0x4b && f.bytes[2] === 0x03 && f.bytes[3] === 0x04);
const WANTED = new Set(["profile.csv", "shares.csv"]);

/** Accept the export .zip and/or the individual CSVs. */
export function parseLinkedInExport(files: ExportFile[]): ParsedExport {
  const csvs = new Map<string, string>();
  const dec = new TextDecoder("utf-8");
  for (const f of files) {
    if (f.bytes.byteLength > MAX_EXPORT_BYTES) throw new Error(`${f.name} is larger than 5 MB. Upload just Profile.csv and Shares.csv instead.`);
    if (isZip(f)) {
      let entries: Record<string, Uint8Array>;
      try {
        entries = unzipSync(f.bytes, { filter: (e) => WANTED.has(base(e.name)) && e.originalSize <= MAX_ENTRY_BYTES });
      } catch {
        throw new Error(`${f.name} isn't a readable .zip file.`);
      }
      for (const [name, bytes] of Object.entries(entries)) if (!csvs.has(base(name))) csvs.set(base(name), dec.decode(bytes));
    } else if (WANTED.has(base(f.name))) {
      csvs.set(base(f.name), dec.decode(f.bytes));
    }
  }
  const out: ParsedExport = { headline: null, about: null, posts: [], found: [] };
  const profile = csvs.get("profile.csv");
  if (profile) {
    Object.assign(out, parseProfileCsv(profile));
    out.found.push("Profile.csv");
  }
  const shares = csvs.get("shares.csv");
  if (shares) {
    out.posts = parseSharesCsv(shares);
    out.found.push("Shares.csv");
  }
  if (out.found.length === 0) throw new Error("Couldn't find Profile.csv or Shares.csv. Upload the LinkedIn export .zip or those CSV files.");
  return out;
}
