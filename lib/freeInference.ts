import "server-only";
import { AGGREGATE_ONLY_RULES, checkAnswer, checkQuestion } from "./answerGuard";

/**
 * Free-provider fallback for paid dataset questions.
 *
 * Privacy boundary: raw rows NEVER leave Pythia for these providers.
 * Only locally computed aggregates (counts, ranges, averages, medians,
 * and top category counts for non-personal columns) plus the buyer's
 * question are sent. The NEAR AI attested enclave remains the primary
 * path for raw-row inference; this chain only runs when that fails,
 * so a paid question still gets a real LLM answer instead of the
 * template analyst. Every answer still passes the aggregate guard.
 */

type Provider = { name: string; url: string; apiKey: string; model: string };

function providers(): Provider[] {
  const list: Provider[] = [];
  const geminiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (geminiKey) {
    list.push({
      name: "gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL ?? "gemini-4-hydrogen",
    });
  }
  if (process.env.GROQ_API_KEY) {
    list.push({
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL ?? "openai/gpt-oss-120b",
    });
  }
  return list;
}

export function hasFreeProvider() {
  return providers().length > 0;
}

const PERSONAL_COLUMN = /(^|[^a-z])(name|email|phone|address|ssn|passport|dob|birth|patient|customer|username|user_?id|wallet|account)([^a-z]|$)/i;

const round = (n: number) => Math.round(n * 100) / 100;

/** Aggregate-only summary computed locally; contains no raw rows. */
export function buildAggregateSummary(columns: string[], rows: string[][]) {
  const fields = columns.map((column, i) => {
    const cells = rows.map((r) => (r[i] ?? "").trim()).filter(Boolean);
    const numbers = cells.map((c) => Number(c.replace(/[$€£%,\s]/g, ""))).filter(Number.isFinite);
    if (numbers.length >= Math.max(2, cells.length * 0.8)) {
      const sorted = [...numbers].sort((a, b) => a - b);
      const sum = numbers.reduce((a, b) => a + b, 0);
      return {
        column,
        type: "numeric",
        count: numbers.length,
        min: round(sorted[0]),
        max: round(sorted[sorted.length - 1]),
        average: round(sum / numbers.length),
        median: round(sorted[Math.floor(sorted.length / 2)]),
        total: round(sum),
      };
    }
    if (PERSONAL_COLUMN.test(column)) {
      return { column, type: "category", distinctValues: new Set(cells).size, note: "values withheld (personal column)" };
    }
    const counts = new Map<string, number>();
    for (const cell of cells) counts.set(cell, (counts.get(cell) ?? 0) + 1);
    // Only shared category values leave Pythia; a value seen once is a record detail.
    const top = [...counts.entries()].filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([value, count]) => ({ value: value.slice(0, 80), count }));
    return { column, type: "category", distinctValues: counts.size, topValues: top };
  });
  return { rowCount: rows.length, columns, fields };
}

const SYSTEM_PROMPT = `You are Pythia's analyst. Answer the buyer's question using only the aggregate dataset summary in this request. Raw records were deliberately not shared with you.

- Lead with the direct answer. No preamble, no restating the question.
- Be concrete: cite the aggregate figures that support your point.
- If the aggregates cannot answer the question, say in one sentence what is missing instead of inventing detail.
- Keep it tight: maximum 4 short points, finish every point. Plain text, "-" lists allowed, no tables or code blocks.
- Never invent numbers or records not supported by the summary.

${AGGREGATE_ONLY_RULES}`;

export async function answerWithFreeProviders({
  datasetName,
  columns,
  rows,
  question,
}: {
  datasetName: string;
  columns: string[];
  rows: string[][];
  question: string;
}): Promise<{ insight: string; provider: string } | null> {
  if (!checkQuestion(question).allowed) return null;
  const summary = buildAggregateSummary(columns, rows);
  const userPrompt = `Dataset: ${datasetName}\nAggregate summary (no raw rows):\n${JSON.stringify(summary)}\n\nQuestion:\n${question}`;

  const attempts = providers().flatMap((provider) =>
    provider.name === "gemini"
      ? [provider, { ...provider, model: "gemini-3.8-flash" }]
      : [provider],
  );
  for (const provider of attempts) {
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: provider.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
          max_tokens: 4000,
          ...(provider.name === "gemini" ? {} : { temperature: 0.2 }),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        console.warn("[Free Inference] Provider failed:", { provider: provider.name, status: response.status });
        continue;
      }
      const payload = await response.json() as { choices?: { message?: { content?: string | null } }[] };
      const insight = payload.choices?.[0]?.message?.content?.trim() ?? "";
      if (!insight) continue;
      const columnIndex: Record<string, string[]> = {};
      columns.forEach((c, i) => { columnIndex[c] = rows.map((r) => r[i] ?? ""); });
      if (!checkAnswer(insight, { columns, columnIndex, rowCount: rows.length }).allowed) continue;
      console.info("[Free Inference] Answered:", { provider: provider.name, model: provider.model, answerChars: insight.length });
      return { insight, provider: provider.name };
    } catch (error) {
      console.warn("[Free Inference] Provider error:", {
        provider: provider.name,
        message: error instanceof Error ? error.message.slice(0, 160) : "unknown",
      });
    }
  }
  return null;
}
