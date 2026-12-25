import { NextRequest, NextResponse } from "next/server";
import { verifyMessage } from "ethers";
// Published datasets (demo store). File contents stay server-side; only
// metadata is listed. Buyers pay per question for an enclave insight.
export type Published = { id: string; name: string; category: string; description: string; records: string; price: string; owner: string; columns: string[]; rows: string[][] };
const store: Published[] = (globalThis as unknown as { __pythiaDatasets?: Published[] }).__pythiaDatasets ??= [];

export async function GET() {
  return NextResponse.json({ datasets: store.map(({ columns, rows, ...meta }) => ({ ...meta, sampleQuestions: [] })) });
}
export async function POST(req: NextRequest) {
  let body: Partial<Published>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  if (!body.name?.trim() || !body.description?.trim() || !body.price || !body.columns?.length || !body.rows?.length)
    return NextResponse.json({ error: "Name, description, price and a data file with rows are required." }, { status: 400 });
  const dataset: Published = {
    id: `user-${Date.now()}`, name: body.name.slice(0, 80), category: (body.category || "Research").slice(0, 40),
    description: body.description.slice(0, 300), records: `${body.rows.length.toLocaleString()} rows`,
    price: String(body.price), owner: body.owner ?? "", columns: body.columns.slice(0, 20), rows: body.rows.slice(0, 500),
  };
  store.unshift(dataset);
  return NextResponse.json({ ok: true, id: dataset.id });
}
export function findPublished(id: string) { return store.find((d) => d.id === id); }

export async function DELETE(req: NextRequest) {
  let body: { id?: string; signature?: string; timestamp?: number };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const idx = store.findIndex((d) => d.id === body.id);
  if (idx < 0) return NextResponse.json({ error: "Dataset not found. It may already be unpublished." }, { status: 404 });
  const dataset = store[idx];
  if (!dataset.owner) return NextResponse.json({ error: "This dataset has no owner wallet recorded." }, { status: 400 });
  if (!body.signature || !body.timestamp || Math.abs(Date.now() - body.timestamp) > 5 * 60_000)
    return NextResponse.json({ error: "Sign the unpublish request again." }, { status: 400 });
  let signer = "";
  try { signer = verifyMessage(`Unpublish Pythia dataset ${dataset.id} at ${body.timestamp}`, body.signature); } catch { /* invalid */ }
  if (signer.toLowerCase() !== dataset.owner.toLowerCase())
    return NextResponse.json({ error: "Only the owner wallet can unpublish this dataset." }, { status: 403 });
  store.splice(idx, 1);
  dataset.rows = []; dataset.columns = [];
  return NextResponse.json({ ok: true, deleted: dataset.id });
}
