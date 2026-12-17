import { NextRequest, NextResponse } from "next/server";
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
