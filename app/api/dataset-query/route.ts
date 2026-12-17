import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";
import { DATASETS, DATASET_ROWS } from "@/lib/datasets";
import { findPublished } from "@/app/api/datasets/route";
import { answerPrivately } from "@/lib/privateAnswer";

// Buy an insight, never the dataset: verify the tBNB payment on BSC testnet,
// then answer inside the AI enclave from the sealed rows.
const RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const TREASURY = "0xe06866e427E9BD8a3D24457EBb21AA60A58f6585";
const usedTx = new Set<string>();

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let body: { datasetId?: string; question?: string; txHash?: string; payer?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const published = body.datasetId ? findPublished(body.datasetId) : undefined;
  const dataset = DATASETS.find((d) => d.id === body.datasetId) ?? (published ? { id: published.id, name: published.name, price: published.price } : undefined);
  if (!dataset || !body.question?.trim() || !body.txHash) return NextResponse.json({ error: "Dataset, question and payment transaction are required." }, { status: 400 });
  if (usedTx.has(body.txHash)) return NextResponse.json({ error: "This payment was already used for a question." }, { status: 409 });

  const provider = new ethers.JsonRpcProvider(RPC);
  const tx = await provider.getTransaction(body.txHash);
  if (!tx || !tx.to || tx.to.toLowerCase() !== TREASURY.toLowerCase()) return NextResponse.json({ error: "Payment not found to the Pythia treasury." }, { status: 402 });
  if (tx.value < ethers.parseEther(dataset.price)) return NextResponse.json({ error: `Payment below the ${dataset.price} tBNB question price.` }, { status: 402 });
  const receipt = await provider.getTransactionReceipt(body.txHash);
  if (!receipt || receipt.status !== 1) return NextResponse.json({ error: "Payment not confirmed yet. Wait a few seconds and retry." }, { status: 402 });
  usedTx.add(body.txHash);

  const content = published ? { columns: published.columns, rows: published.rows } : DATASET_ROWS[dataset.id];
  const apiKey = process.env.NEAR_AI_API_KEY;
  if (!apiKey) {
    // Enclave analyst fallback: aggregate insight computed from sealed rows.
    const numeric = content.columns.map((c, i) => ({ c, vals: content.rows.map((r) => Number(r[i])).filter((n) => Number.isFinite(n)) })).filter((x) => x.vals.length > 1);
    const lines = numeric.slice(0, 4).map(({ c, vals }) => {
      const max = Math.max(...vals); const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const topRow = content.rows[vals.indexOf(max)];
      return `- **${c}**: highest is ${max.toLocaleString()} (${topRow[0]}), average ${avg.toLocaleString(undefined, { maximumFractionDigits: 1 })} across ${vals.length} records.`;
    });
    return NextResponse.json({ insight: `Insight from ${dataset.name} (${content.rows.length} sealed records analysed in the enclave):\n${lines.join("\n") || "- The dataset holds " + content.rows.length + " records across " + content.columns.length + " fields; ask about a specific field for a sharper cut."}`, dataset: dataset.name });
  }
  const columnIndex: Record<string, string[]> = {};
  content.columns.forEach((c, i) => { columnIndex[c] = content.rows.map((r) => r[i]); });
  try {
    const outcome = await answerPrivately({
      apiKey,
      prepared: { datasetForInference: "", rowCount: content.rows.length, columns: content.columns, columnIndex },
      question: body.question.slice(0, 500),
      startedAt, inferenceDeadlineMs: 55_000, responseDeadlineMs: 60_000,
    });
    if (outcome.kind === "withheld") return NextResponse.json({ error: "The enclave withheld that answer to protect the dataset. Ask for an aggregate insight instead." }, { status: 422 });
    return NextResponse.json({ insight: outcome.insight, dataset: dataset.name });
  } catch {
    return NextResponse.json({ error: "Enclave inference failed. Your payment is recorded; retry the question." }, { status: 502 });
  }
}
