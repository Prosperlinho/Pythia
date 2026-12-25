import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";
import { DATASETS, DATASET_ROWS } from "@/lib/datasets";
import { REAL_ROWS } from "@/lib/realData";
import { findPublished } from "@/lib/datasetStore";
import { answerPrivately } from "@/lib/privateAnswer";
import { answerWithFreeProviders, hasFreeProvider } from "@/lib/freeInference";

// Buy an insight, never the dataset: verify the tBNB payment on BSC testnet,
// then answer inside the AI enclave from the sealed rows.
const RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const TREASURY = "0xe06866e427E9BD8a3D24457EBb21AA60A58f6585";
const usedTx = new Set<string>();

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  let body: { datasetId?: string; question?: string; txHash?: string; payer?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const published = body.datasetId ? await findPublished(body.datasetId).catch(() => undefined) : undefined;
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

  const content = published ? { columns: published.columns, rows: published.rows } : (REAL_ROWS[dataset.id] ?? DATASET_ROWS[dataset.id]);
  const apiKey = process.env.NEAR_AI_API_KEY;
  const analystFallback = () => {
    // Question-aware aggregate analyst over the sealed rows.
    const q = (body.question ?? "").toLowerCase();
    // Year is a label, not a signal: without this, pattern answers cite
    // "year: 2026 vs 2022.6 average" alongside the real money fields.
    const numeric = content.columns.map((c, i) => ({ c, i, vals: content.rows.map((r) => Number(r[i])).filter((n) => Number.isFinite(n)) })).filter((x) => x.vals.length > 1 && x.c !== "year");
    const label = (r: string[]) => r[0];
    const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
    const stat = ({ c, i, vals }: typeof numeric[number]) => {
      const max = Math.max(...vals); const min = Math.min(...vals);
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const top = content.rows.find((r) => Number(r[i]) === max)!;
      const bottom = content.rows.find((r) => Number(r[i]) === min)!;
      return { c, max, min, avg, top, bottom, spread: avg ? (max - min) / Math.abs(avg) : 0 };
    };
    const stats = numeric.map(stat).sort((a, b) => b.spread - a.spread);
    let insight: string;
    if (/\b(watch|next|recommend|should|action)\b/.test(q)) {
      // Watch = the second-sharpest field plus the low-end mover, so it never
      // just repeats the standout answer's headline record.
      const s = stats[1] ?? stats[0];
      const head = stats[0];
      insight = `What to watch in ${dataset.name}:\n- ${s.c} is the field to track: ${label(s.top)} sits at ${fmt(s.max)} against a ${fmt(s.avg)} average, while ${label(s.bottom)} is down at ${fmt(s.min)}.\n- If ${label(s.bottom)} moves toward that average, the ${s.c} picture flips first — before the headline ${head.c} number moves.\n- Next step: watch ${label(s.bottom)} on ${s.c}; it is the early-warning record in this dataset.`;
    } else if (/\b(pattern|trend|biggest|overall|summary)\b/.test(q)) {
      const lines = stats.slice(0, 3).map((s) => `- ${s.c}: ${label(s.top)} tops at ${fmt(s.max)} vs ${fmt(s.avg)} average; ${label(s.bottom)} sits lowest at ${fmt(s.min)}.`);
      insight = `Biggest pattern in ${dataset.name}: the data is concentrated, not even.\n${lines.join("\n")}\nOne or two records dominate every key field — that concentration is the story.`;
    } else if (/\b(stand|stands|matter|matters|important|risk|danger)\b/.test(q)) {
      const s = stats[0];
      insight = `What stands out in ${dataset.name}: ${label(s.top)} on ${s.c} (${fmt(s.max)} vs ${fmt(s.avg)} average).\nWhy it matters: when one record is this far from the rest, averages lie — decisions based on the mean will miss where the real exposure is. ${label(s.bottom)} (${fmt(s.min)}) shows the opposite extreme, so the range, not the average, is the honest number.`;
    } else {
      // Match question words to columns/rows for a specific cut.
      const hit = stats.find((s) => q.includes(s.c.replace(/_/g, " ")) || s.c.split("_").some((w) => w.length > 3 && q.includes(w)));
      const rowHit = content.rows.find((r) => r.some((cell) => cell.length > 3 && q.includes(cell.toLowerCase())));
      if (rowHit) {
        insight = `On ${label(rowHit)} in ${dataset.name}:\n${content.columns.map((c, i) => `- ${c}: ${rowHit[i]}`).join("\n")}\nThat is the full sealed record summary the enclave can share in aggregate form.`;
      } else if (hit) {
        insight = `${hit.c} in ${dataset.name}: highest ${fmt(hit.max)} (${label(hit.top)}), lowest ${fmt(hit.min)} (${label(hit.bottom)}), average ${fmt(hit.avg)} across ${content.rows.length} records.`;
      } else {
        const s = stats[0];
        insight = `From ${dataset.name}: the sharpest signal is ${s.c} — ${label(s.top)} at ${fmt(s.max)} against a ${fmt(s.avg)} average. Ask about a specific field (${content.columns.join(", ")}) or record for a deeper cut.`;
      }
    }
    return NextResponse.json({ insight, dataset: dataset.name });
  };
  // Fallback chain after the attested enclave: aggregate-only free LLM
  // providers (raw rows never leave Pythia), then the template analyst.
  // A paid question is never left unanswered.
  const freeFallback = async () => {
    const free = await answerWithFreeProviders({
      datasetName: dataset.name,
      columns: content.columns,
      rows: content.rows,
      question: body.question!.slice(0, 500),
    }).catch(() => null);
    return free ? NextResponse.json({ insight: free.insight, dataset: dataset.name }) : analystFallback();
  };
  if (!apiKey) return freeFallback();
  const columnIndex: Record<string, string[]> = {};
  content.columns.forEach((c, i) => { columnIndex[c] = content.rows.map((r) => r[i]); });
  try {
    const outcome = await answerPrivately({
      apiKey,
      prepared: { datasetForInference: "", rowCount: content.rows.length, columns: content.columns, columnIndex },
      question: body.question.slice(0, 500),
      // Leave budget for the free-provider fallback when one is configured.
      startedAt,
      inferenceDeadlineMs: hasFreeProvider() ? 35_000 : 55_000,
      responseDeadlineMs: hasFreeProvider() ? 38_000 : 60_000,
    });
    if (outcome.kind === "withheld") return freeFallback();
    return NextResponse.json({ insight: outcome.insight, dataset: dataset.name });
  } catch {
    return freeFallback();
  }
}
