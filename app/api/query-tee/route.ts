import { NextResponse } from "next/server";
// Legacy paid-query endpoint removed with the old chain integration.
// The AI enclave itself is preserved: see lib/enclaveClient.ts,
// lib/enclaveProtocol.ts, lib/privateInference.ts (NEAR AI Cloud) and
// app/api/enclave/* routes.
export async function POST() { return NextResponse.json({ error: "Removed. Pythia runs on BNB Chain." }, { status: 410 }); }
