import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Durable published-dataset store.
 *
 * When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, datasets persist in
 * Supabase (table: pythia_datasets) with file rows AES-256-GCM encrypted
 * before saving, so the database alone cannot read them. The encryption key
 * is derived from the service key, which never leaves the server.
 * Without those env vars it falls back to server memory (demo mode).
 * Unpublish deletes the record entirely in both modes.
 */

export type Published = {
  id: string; name: string; category: string; description: string;
  records: string; price: string; owner: string;
  columns: string[]; rows: string[][];
};

const memory: Published[] =
  (globalThis as unknown as { __pythiaDatasets?: Published[] }).__pythiaDatasets ??= [];

const supabaseUrl = () => process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
export const durableEnabled = () => Boolean(supabaseUrl() && serviceKey());

function headers() {
  const key = serviceKey()!;
  return key.startsWith("sb_")
    ? { apikey: key, "Content-Type": "application/json" }
    : { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

function encryptionKey() {
  return Buffer.from(hkdfSync("sha256", serviceKey()!, "pythia-datasets", "rows-v1", 32));
}

function encryptRows(columns: string[], rows: string[][]) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify({ columns, rows }), "utf8"), cipher.final()]);
  return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}

function decryptRows(payload: { iv: string; tag: string; data: string }) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  const text = Buffer.concat([decipher.update(Buffer.from(payload.data, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(text) as { columns: string[]; rows: string[][] };
}

type Row = {
  id: string; name: string; category: string; description: string;
  records: string; price: string; owner: string;
  encrypted_rows: { iv: string; tag: string; data: string };
};

async function rest(path: string, init?: RequestInit) {
  const res = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init, headers: { ...headers(), ...(init?.headers ?? {}) }, cache: "no-store",
  });
  if (!res.ok) { const detail = (await res.text()).slice(0, 200); console.warn("[Dataset Store] failed", res.status, detail); throw new Error(`Dataset store failed (${res.status}): ${detail}`); }
  return res;
}

export async function listPublished(): Promise<Omit<Published, "columns" | "rows">[]> {
  if (!durableEnabled()) return memory.map(({ columns: _c, rows: _r, ...meta }) => meta);
  const res = await rest("pythia_datasets?select=id,name,category,description,records,price,owner&order=created_at.desc");
  return (await res.json()) as Omit<Published, "columns" | "rows">[];
}

export async function findPublished(id: string): Promise<Published | undefined> {
  if (!durableEnabled()) return memory.find((d) => d.id === id);
  const res = await rest(`pythia_datasets?id=eq.${encodeURIComponent(id)}&select=*`);
  const rows = (await res.json()) as Row[];
  if (!rows.length) return undefined;
  const { encrypted_rows, ...meta } = rows[0];
  return { ...meta, ...decryptRows(encrypted_rows) };
}

export async function savePublished(dataset: Published) {
  if (!durableEnabled()) { memory.unshift(dataset); return; }
  const { columns, rows, ...meta } = dataset;
  await rest("pythia_datasets", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ...meta, encrypted_rows: encryptRows(columns, rows) }),
  });
}

export async function deletePublished(id: string) {
  if (!durableEnabled()) {
    const idx = memory.findIndex((d) => d.id === id);
    if (idx >= 0) { memory[idx].rows = []; memory[idx].columns = []; memory.splice(idx, 1); }
    return;
  }
  await rest(`pythia_datasets?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}
