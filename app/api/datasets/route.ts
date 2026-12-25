import { NextRequest, NextResponse } from "next/server";
import { verifyMessage } from "ethers";
import {
  deletePublished, durableEnabled, findPublished, listPublished, savePublished,
  type Published,
} from "@/lib/datasetStore";

// Published datasets. File rows stay server-side (encrypted at rest when
// durable storage is configured); only metadata is listed. Buyers pay per
// question for an enclave insight. Owners can unpublish, which deletes the
// listing and its rows entirely.

export async function GET() {
  try {
    const datasets = await listPublished();
    return NextResponse.json({ datasets: datasets.map((meta) => ({ ...meta, sampleQuestions: [] })), durable: durableEnabled() });
  } catch {
    return NextResponse.json({ datasets: [], durable: durableEnabled() });
  }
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
  try {
    await savePublished(dataset);
  } catch (err) {
    return NextResponse.json({ error: "Could not save the dataset. Try again.", detail: err instanceof Error ? err.message : "unknown" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: dataset.id, durable: durableEnabled() });
}

export async function DELETE(req: NextRequest) {
  let body: { id?: string; signature?: string; timestamp?: number };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  if (!body.id) return NextResponse.json({ error: "Dataset id required." }, { status: 400 });
  const dataset = await findPublished(body.id).catch(() => undefined);
  if (!dataset) return NextResponse.json({ error: "Dataset not found. It may already be unpublished." }, { status: 404 });
  if (!dataset.owner) return NextResponse.json({ error: "This dataset has no owner wallet recorded." }, { status: 400 });
  if (!body.signature || !body.timestamp || Math.abs(Date.now() - body.timestamp) > 5 * 60_000)
    return NextResponse.json({ error: "Sign the unpublish request again." }, { status: 400 });
  let signer = "";
  try { signer = verifyMessage(`Unpublish Pythia dataset ${dataset.id} at ${body.timestamp}`, body.signature); } catch { /* invalid */ }
  if (signer.toLowerCase() !== dataset.owner.toLowerCase())
    return NextResponse.json({ error: "Only the owner wallet can unpublish this dataset." }, { status: 403 });
  await deletePublished(dataset.id);
  return NextResponse.json({ ok: true, deleted: dataset.id });
}
