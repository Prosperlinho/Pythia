import { NextRequest, NextResponse } from "next/server";
import { ethers } from "ethers";

// Pythia tBNB faucet: drips a small amount of BSC testnet BNB so judges and
// users can publish/query without leaving the app. Treasury key lives only in
// the FAUCET_PRIVATE_KEY env var (testnet throwaway wallet, never mainnet).
const RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const DRIP = ethers.parseEther("0.005");
const MAX_RECIPIENT_BALANCE = ethers.parseEther("0.002");
const DAY_MS = 24 * 60 * 60 * 1000;

// Best-effort in-memory rate limit (per serverless instance).
const claims = new Map<string, number>();

export async function POST(req: NextRequest) {
  const key = process.env.FAUCET_PRIVATE_KEY;
  if (!key) return NextResponse.json({ error: "Faucet not configured yet." }, { status: 503 });

  let address = "";
  try { address = (await req.json())?.address ?? ""; } catch { /* handled below */ }
  if (!ethers.isAddress(address)) return NextResponse.json({ error: "Invalid address." }, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const now = Date.now();
  for (const id of [`addr:${address.toLowerCase()}`, `ip:${ip}`]) {
    const last = claims.get(id);
    if (last && now - last < DAY_MS) {
      return NextResponse.json({ error: "Already claimed today. Come back tomorrow, or use the BNB faucet." }, { status: 429 });
    }
  }

  const provider = new ethers.JsonRpcProvider(RPC);
  const recipientBalance = await provider.getBalance(address);
  if (recipientBalance >= MAX_RECIPIENT_BALANCE) {
    return NextResponse.json({ error: "This wallet already has enough tBNB to publish and query." }, { status: 400 });
  }

  const treasury = new ethers.Wallet(key, provider);
  const treasuryBalance = await provider.getBalance(treasury.address);
  if (treasuryBalance < DRIP * 2n) {
    return NextResponse.json({ error: "Faucet pool is low right now. Use the BNB testnet faucet link instead." }, { status: 503 });
  }

  const tx = await treasury.sendTransaction({ to: address, value: DRIP });
  await tx.wait();
  claims.set(`addr:${address.toLowerCase()}`, now);
  claims.set(`ip:${ip}`, now);
  return NextResponse.json({ ok: true, amount: "0.005", txHash: tx.hash });
}
