"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ethers } from "ethers";
import { DATASETS } from "@/lib/datasets";
import { createPasskeyWallet, hasPasskeyWallet, passkeyAddress, removePasskeyWallet, unlockWithPasskey } from "@/lib/passkeyWallet";

const CONTRACT = "0xCa56268d6784a992cBCFAdC201291bEd5038a862";
const RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const ABI = [
  "function listVault(bytes32,bytes32,bytes32,bytes32,bytes,uint256) returns (uint256)",
  "function buyScore(uint256) payable returns (bytes32)",
  "function scores(uint256,address) view returns (bytes32)",
  "function vaults(uint256) view returns (address,bytes32,bytes32,bytes32,bytes32,uint256,bool)",
  "function nextVaultId() view returns (uint256)",
];
type Tab = "datasets" | "explorer" | "query" | "publish";
const SEEDED_NAMES: Record<number, { name: string; blurb: string }> = {
  0: { name: "Strong Borrower Profile", blurb: "Steady income, low debt, reliable repayments" },
  1: { name: "Premium Credit Profile", blurb: "High income, long history, near-perfect repayments" },
  2: { name: "Stretched Borrower Profile", blurb: "Debt heavier than income, patchy repayments" },
  3: { name: "Low-Debt Earner Profile", blurb: "Solid income with almost no outstanding debt" },
  4: { name: "New Credit History Profile", blurb: "Short history, small income, building trust" },
  5: { name: "High-Income Profile", blurb: "Top earner with large but serviced debt" },
  6: { name: "High-Risk Profile", blurb: "Low income, heavy debt, weak repayments" },
  7: { name: "Balanced Borrower Profile", blurb: "Mid income, managed debt, consistent repayments" },
  8: { name: "Everyday Earner Profile", blurb: "Typical salary profile with moderate debt" },
};
function vaultName(id: number): { name: string; blurb: string } {
  try {
    const saved = JSON.parse(window.localStorage.getItem("pythia:vault-names") ?? "{}") as Record<string, string>;
    if (saved[id]) return { name: saved[id], blurb: "Encrypted financial profile" };
  } catch { /* fall through */ }
  return SEEDED_NAMES[id] ?? { name: `Credit Profile #${id}`, blurb: "Encrypted financial profile" };
}
type Vault = { id: number; owner: string; price: string; active: boolean };
type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

export default function ScorePage() {
  const [tab, setTab] = useState<Tab>("datasets");
  const [account, setAccount] = useState("");
  const [mode, setMode] = useState<"none" | "external" | "passkey">("none");
  const [balance, setBalance] = useState<string | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [panel, setPanel] = useState<"fund" | "withdraw" | null>(null);
  const [sendTo, setSendTo] = useState("");
  const [sendAmt, setSendAmt] = useState("");
  const [status, setStatus] = useState("Explore encrypted score vaults, or connect a wallet to publish and query.");
  const [busy, setBusy] = useState(false);
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [datasetName, setDatasetName] = useState("My Credit Profile");
  const [form, setForm] = useState({ income: "500000", debt: "100000", repayment: "800", tenure: "24", price: "0.001" });
  const [vaultId, setVaultId] = useState("0");
  const [score, setScore] = useState<string | null>(null);
  const [selectedDataset, setSelectedDataset] = useState(DATASETS[0]);
  const [question, setQuestion] = useState("");
  const [insight, setInsight] = useState<string | null>(null);

  async function askDataset() {
    if (!question.trim()) { setStatus("Type a question for this dataset first."); return; }
    setBusy(true); setInsight(null);
    try {
      const { signer } = await signerAndSdk();
      setStatus(`Paying ${selectedDataset.price} tBNB for one insight…`);
      const tx = await signer.sendTransaction({ to: "0xe06866e427E9BD8a3D24457EBb21AA60A58f6585", value: ethers.parseEther(selectedDataset.price) });
      await tx.wait();
      setStatus("Paid. The enclave is reading the sealed dataset…");
      const res = await fetch("/api/dataset-query", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ datasetId: selectedDataset.id, question, txHash: tx.hash, payer: account }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Query failed");
      setInsight(data.insight);
      setStatus("Insight delivered. The raw dataset stayed sealed.");
      void loadBalance(account);
    } catch (err) { setStatus(err instanceof Error ? err.message.slice(0, 240) : "Query failed"); }
    finally { setBusy(false); }
  }
  const menuRef = useRef<HTMLDivElement>(null);

  const eth = () => (window as unknown as { ethereum?: Eth }).ethereum;
  const readProvider = () => new ethers.JsonRpcProvider(RPC);

  const loadVaults = useCallback(async () => {
    try {
      const c = new ethers.Contract(CONTRACT, ABI, readProvider());
      const next = Number(await c.nextVaultId());
      const rows: Vault[] = [];
      for (let i = 0; i < next; i++) {
        const v = await c.vaults(i);
        rows.push({ id: i, owner: v[0], price: ethers.formatEther(v[5]), active: v[6] });
      }
      setVaults(rows);
    } catch { /* explorer stays empty until RPC responds */ }
  }, []);

  const loadBalance = useCallback(async (addr: string) => {
    try { setBalance(ethers.formatEther(await readProvider().getBalance(addr))); }
    catch { setBalance(null); }
  }, []);

  useEffect(() => { void loadVaults(); }, [loadVaults]);
  useEffect(() => { if (account) void loadBalance(account); }, [account, loadBalance]);
  useEffect(() => {
    if (hasPasskeyWallet()) {
      const addr = passkeyAddress();
      if (addr) { setAccount(addr); setMode("passkey"); setStatus("Passkey wallet restored. Confirm with your passkey to sign transactions."); }
    }
  }, []);
  useEffect(() => {
    if (!walletOpen) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setWalletOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [walletOpen]);

  async function connectExternal() {
    const e = eth();
    if (!e) { setStatus("No external wallet found. Use a passkey instead — no install needed."); return; }
    try {
      await e.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] });
    } catch {
      await e.request({ method: "wallet_addEthereumChain", params: [{ chainId: "0x61", chainName: "BNB Smart Chain Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: [RPC], blockExplorerUrls: ["https://testnet.bscscan.com"] }] });
    }
    const accounts = (await e.request({ method: "eth_requestAccounts" })) as string[];
    setAccount(accounts[0]); setMode("external");
    setStatus("External wallet connected on BSC testnet.");
  }

  async function enterWithPasskey() {
    setBusy(true);
    try {
      if (hasPasskeyWallet()) {
        const signer = await unlockWithPasskey();
        setAccount(signer.address); setMode("passkey");
        setStatus("Welcome back. Your passkey wallet is unlocked.");
      } else {
        const { address } = await createPasskeyWallet();
        setAccount(address); setMode("passkey");
        setStatus("Passkey created and wallet auto-created behind it. Fund it from the faucet, then publish or query. Every transaction will ask for your passkey.");
      }
    } catch (err) { setStatus(err instanceof Error ? err.message : "Passkey failed"); }
    finally { setBusy(false); }
  }

  function disconnect() {
    if (mode === "passkey") removePasskeyWallet();
    setAccount(""); setMode("none"); setBalance(null); setWalletOpen(false);
    setStatus("Wallet disconnected.");
  }

  async function signerAndSdk() {
    let signer: ethers.Signer;
    let ethereumArg: unknown;
    if (mode === "passkey") {
      // Every transaction is signed only after a fresh passkey confirmation.
      signer = (await unlockWithPasskey()).connect(readProvider());
      ethereumArg = undefined;
    } else {
      const provider = new ethers.BrowserProvider(eth() as never);
      signer = await provider.getSigner();
      ethereumArg = eth();
    }
    const [{ ZamaSDK }, { createConfig }, { bscTestnet }, { web }] = await Promise.all([
      import("@zama-fhe/sdk"), import("@zama-fhe/sdk/ethers"),
      import("@zama-fhe/sdk/chains"), import("@zama-fhe/sdk/web"),
    ]);
    const config = createConfig({
      chains: [bscTestnet],
      ...(mode === "passkey" ? { signer } : { ethereum: ethereumArg as never }),
      relayers: { [bscTestnet.id]: web() },
    } as never);
    return { signer, sdk: new ZamaSDK(config), contract: new ethers.Contract(CONTRACT, ABI, signer) };
  }

  async function claimFaucet() {
    setBusy(true);
    try {
      const res = await fetch("/api/faucet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: account }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Claim failed");
      setStatus(`Sent ${data.amount} tBNB to your wallet. You're ready to publish and query.`);
      void loadBalance(account);
    } catch (err) { setStatus(err instanceof Error ? err.message : "Claim failed"); }
    finally { setBusy(false); }
  }

  async function withdraw() {
    if (!ethers.isAddress(sendTo) || !(Number(sendAmt) > 0)) { setStatus("Enter a valid address and amount to withdraw."); return; }
    setBusy(true);
    try {
      const { signer } = await signerAndSdk();
      const tx = await signer.sendTransaction({ to: sendTo, value: ethers.parseEther(sendAmt) });
      await tx.wait();
      setStatus(`Withdrew ${sendAmt} tBNB to ${sendTo.slice(0, 10)}…`);
      setSendAmt(""); void loadBalance(account);
    } catch (err) { setStatus(`Withdraw failed: ${err instanceof Error ? err.message.slice(0, 180) : "unknown"}`); }
    finally { setBusy(false); }
  }

  async function publish() {
    setBusy(true); setScore(null);
    try {
      const { signer, sdk, contract } = await signerAndSdk();
      const user = await signer.getAddress();
      setStatus("Encrypting your features with Zama FHE…");
      const { encryptedValues, inputProof } = await sdk.encrypt({
        values: [
          { value: BigInt(form.income), type: "euint64" }, { value: BigInt(form.debt), type: "euint64" },
          { value: BigInt(form.repayment), type: "euint64" }, { value: BigInt(form.tenure), type: "euint64" },
        ],
        contractAddress: CONTRACT as `0x${string}`, userAddress: user as `0x${string}`,
      });
      setStatus("Encrypted. Confirm the publish transaction…");
      const tx = await contract.listVault(encryptedValues[0], encryptedValues[1], encryptedValues[2], encryptedValues[3], inputProof, ethers.parseEther(form.price));
      await tx.wait();
      try {
        const next = Number(await contract.nextVaultId());
        const saved = JSON.parse(window.localStorage.getItem("pythia:vault-names") ?? "{}") as Record<string, string>;
        saved[next - 1] = datasetName.trim() || `Credit Profile #${next - 1}`;
        window.localStorage.setItem("pythia:vault-names", JSON.stringify(saved));
      } catch { /* name is cosmetic */ }
      setStatus("Vault published. Only ciphertexts are onchain.");
      void loadVaults(); void loadBalance(account); setTab("explorer");
    } catch (err) { setStatus(`Publish failed: ${err instanceof Error ? err.message.slice(0, 220) : "unknown"}`); }
    finally { setBusy(false); }
  }

  async function query() {
    setBusy(true); setScore(null);
    try {
      const { signer, sdk, contract } = await signerAndSdk();
      const user = await signer.getAddress();
      const v = await contract.vaults(BigInt(vaultId));
      setStatus(`Paying ${ethers.formatEther(v[5])} tBNB — the model runs on encrypted data…`);
      const tx = await contract.buyScore(BigInt(vaultId), { value: v[5] });
      await tx.wait();
      const handle = (await contract.scores(BigInt(vaultId), user)) as string;
      setStatus("Score computed on ciphertexts. Decrypting for you only…");
      const values = await sdk.decryption.decryptValues([{ encryptedValue: handle as `0x${string}`, contractAddress: CONTRACT as `0x${string}` }]);
      setScore(String(values[handle as `0x${string}`]));
      setStatus("Done. You got the answer; the raw data was never revealed.");
      void loadBalance(account);
    } catch (err) { setStatus(`Query failed: ${err instanceof Error ? err.message.slice(0, 220) : "unknown"}`); }
    finally { setBusy(false); }
  }

  const inputCls = "w-full rounded-xl border border-[#4a0e14] bg-black px-3.5 py-3 text-base text-[#f5ecec] outline-none focus:border-[#8e1b2f]";
  const labelCls = "mb-1 block text-[13px] text-[#c9a9a9]";
  const field = (label: string, key: keyof typeof form, hint: string) => (
    <label className="mb-3 block">
      <span className={labelCls}>{label} <span className="text-[#8a6d6d]">· {hint}</span></span>
      <input className={inputCls} value={form[key]} inputMode="decimal" onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );
  const TABS: { id: Tab; label: string }[] = [
    { id: "datasets", label: "Datasets" }, { id: "explorer", label: "Score Vaults" }, { id: "query", label: "Query" }, { id: "publish", label: "Publish" },
  ];

  return (
    <div className="relative min-h-screen overflow-x-clip bg-black text-[#f5ecec]">
      <header className="sticky top-0 z-40 border-b border-[#4a0e14]/60 bg-black/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Pythia home">
            <Image src="/logo-mark.png" alt="" width={32} height={32} className="size-8 object-contain" priority />
            <span className="text-sm font-semibold text-white">Pythia</span>
          </Link>
          <nav className="order-3 w-full sm:order-2 sm:ml-6 sm:w-auto" aria-label="Score">
            <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl border border-[#4a0e14] bg-[#120608] p-1 sm:flex">
              {TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${tab === t.id ? "bg-[#6e1423] text-white" : "text-[#c9a9a9] hover:bg-white/5 hover:text-white"}`}>
                  {t.label}
                </button>
              ))}
            </div>
          </nav>
          <div className="relative order-2 ml-auto sm:order-3" ref={menuRef}>
            {account ? (
              <button onClick={() => setWalletOpen(!walletOpen)}
                className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#8e1b2f]/50 bg-[#6e1423]/20 px-3.5 text-xs font-semibold text-[#f5ecec]">
                {mode === "passkey" ? "Passkey" : "Wallet"} {account.slice(0, 6)}…{account.slice(-4)}
                <span className="text-[#c9a9a9]">{balance ? `${Number(balance).toFixed(4)} tBNB` : ""}</span> ▾
              </button>
            ) : (
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => void enterWithPasskey()} className="inline-flex min-h-9 items-center rounded-lg bg-[#6e1423] px-3.5 text-xs font-semibold text-white hover:bg-[#8e1b2f] disabled:opacity-50">Enter with passkey</button>
                <button onClick={() => void connectExternal()} className="inline-flex min-h-9 items-center rounded-lg border border-[#8e1b2f]/50 px-3.5 text-xs font-semibold text-[#f5ecec] hover:bg-[#6e1423]/20">Connect wallet</button>
              </div>
            )}
            {account && walletOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-2xl border border-[#4a0e14] bg-[#0d0507] p-4 shadow-2xl">
                <p className="text-xs text-[#8a6d6d]">{mode === "passkey" ? "Passkey wallet · signed by your passkey" : "External wallet"} · BSC testnet</p>
                <p className="mt-1 break-all text-sm font-semibold">{account}</p>
                <p className="mt-2 text-2xl font-semibold">{balance ? `${Number(balance).toFixed(5)} tBNB` : "Loading…"}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button onClick={() => setPanel(panel === "fund" ? null : "fund")} className="rounded-lg bg-[#6e1423] py-2.5 text-xs font-semibold text-white">Fund</button>
                  <button onClick={() => setPanel(panel === "withdraw" ? null : "withdraw")} className="rounded-lg border border-[#8e1b2f]/60 py-2.5 text-xs font-semibold">Withdraw</button>
                </div>
                {panel === "fund" && (
                  <div className="mt-3 text-xs leading-5 text-[#c9a9a9]">
                    <p>Copy your address and claim free tBNB:</p>
                    <button onClick={() => void navigator.clipboard.writeText(account)} className="mt-1 w-full break-all rounded-lg bg-black px-3 py-2 text-left text-[#f5ecec]">{account} ⧉</button>
                    <button disabled={busy} onClick={() => void claimFaucet()} className="mt-2 w-full rounded-lg bg-[#6e1423] py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Sending tBNB…" : "Get free 0.005 tBNB from Pythia"}</button>
                    <a href="https://testnet.bnbchain.org/faucet-smart" target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-[#e0657a]">Or use the BNB testnet faucet →</a>
                  </div>
                )}
                {panel === "withdraw" && (
                  <div className="mt-3 space-y-2">
                    <input className={inputCls} placeholder="Destination address 0x…" value={sendTo} onChange={(e) => setSendTo(e.target.value)} />
                    <input className={inputCls} placeholder="Amount tBNB" inputMode="decimal" value={sendAmt} onChange={(e) => setSendAmt(e.target.value)} />
                    <button disabled={busy} onClick={() => void withdraw()} className="w-full rounded-lg bg-[#6e1423] py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Sending…" : "Withdraw"}</button>
                  </div>
                )}
                <button onClick={disconnect} className="mt-3 w-full rounded-lg border border-white/10 py-2.5 text-xs font-semibold text-[#c9a9a9]">Disconnect</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
        <h1 className="text-center font-serif text-4xl">Private Datasets, Sold as Answers</h1>
        <p className="mx-auto mt-2 max-w-xl text-center text-[15px] leading-6 text-[#c9a9a9]">
          Owners sell access to private datasets without handing them over. Pay per question, get an AI insight from the enclave — the raw data never leaves the vault. Credit scores are computed the same way, on encrypted financial data.
        </p>
        <p className="mt-2 text-center text-xs text-[#8a6d6d]">
          <a className="underline" href={`https://testnet.bscscan.com/address/${CONTRACT}`} target="_blank" rel="noreferrer">Contract on BscScan</a>
        </p>

        {tab === "datasets" && (
          <section className="mt-8">
            <div className="grid gap-3 sm:grid-cols-2">
              {DATASETS.map((d) => (
                <button key={d.id} onClick={() => { setSelectedDataset(d); setInsight(null); }}
                  className={`rounded-2xl border p-5 text-left ${selectedDataset.id === d.id ? "border-[#e0657a] bg-[#160a0d]" : "border-[#4a0e14] bg-[#0d0507]"}`}>
                  <p className="text-xs font-semibold tracking-widest text-[#e0657a]">{d.category.toUpperCase()} · {d.records}</p>
                  <p className="mt-1 font-semibold">{d.name}</p>
                  <p className="mt-1 text-sm leading-6 text-[#c9a9a9]">{d.description}</p>
                  <p className="mt-2 text-sm">{d.price} tBNB <span className="text-[#8a6d6d]">per question</span></p>
                </button>
              ))}
            </div>
            <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-[#4a0e14] bg-[#0d0507] p-5">
              <h2 className="text-lg font-semibold">Ask {selectedDataset.name}</h2>
              <p className="mt-1 text-sm text-[#c9a9a9]">You buy the insight, never the dataset. The answer is generated inside the AI enclave.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedDataset.sampleQuestions.map((q) => (
                  <button key={q} onClick={() => setQuestion(q)} className="rounded-full border border-[#4a0e14] px-3 py-1.5 text-xs text-[#c9a9a9]">{q}</button>
                ))}
              </div>
              <textarea className={`${inputCls} mt-3 min-h-24`} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask anything this dataset can answer…" />
              <button disabled={!account || busy} onClick={() => void askDataset()}
                className="mt-3 w-full rounded-full bg-[#6e1423] py-3.5 font-semibold text-white disabled:opacity-40">
                {busy ? "Working…" : account ? `Pay ${selectedDataset.price} tBNB & ask` : "Enter with passkey first"}
              </button>
              {insight && <div className="mt-4 whitespace-pre-wrap rounded-xl border border-[#4a0e14]/70 bg-black p-4 text-sm leading-6">{insight}</div>}
            </div>
          </section>
        )}

        {tab === "explorer" && (
          <section className="mt-8 rounded-2xl border border-[#4a0e14] bg-[#0d0507] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Vault Explorer</h2>
              <button onClick={() => void loadVaults()} className="text-xs font-semibold text-[#e0657a]">Refresh</button>
            </div>
            {vaults.length === 0 ? (
              <p className="mt-4 text-sm text-[#c9a9a9]">No score vaults yet. Publish the first one — features stay encrypted, buyers pay per score.</p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {vaults.map((v) => (
                  <div key={v.id} className="rounded-xl border border-[#4a0e14]/70 bg-black p-4">
                    <p className="font-semibold">{vaultName(v.id).name} {v.active ? <span className="text-xs text-emerald-400">· active</span> : <span className="text-xs text-[#8a6d6d]">· inactive</span>}</p>
                    <p className="mt-0.5 text-xs text-[#c9a9a9]">{vaultName(v.id).blurb} · Vault #{v.id}</p>
                    <p className="mt-1 break-all text-xs text-[#8a6d6d]">Owner {v.owner}</p>
                    <p className="mt-2 text-sm">{v.price} tBNB <span className="text-[#8a6d6d]">per score</span></p>
                    <button onClick={() => { setVaultId(String(v.id)); setTab("query"); }} className="mt-3 w-full rounded-lg bg-[#6e1423] py-2.5 text-xs font-semibold text-white">Query this vault</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "query" && (
          <section className="mx-auto mt-8 max-w-xl rounded-2xl border border-[#4a0e14] bg-[#0d0507] p-5">
            <h2 className="text-lg font-semibold">Query a score</h2>
            <p className="mt-1 text-sm text-[#c9a9a9]">The model runs on encrypted features. Only you can decrypt the result.</p>
            <label className="mt-4 block"><span className={labelCls}>Vault ID</span>
              <input className={inputCls} value={vaultId} inputMode="numeric" onChange={(e) => setVaultId(e.target.value)} /></label>
            <button disabled={!account || busy} onClick={() => void query()}
              className="mt-4 w-full rounded-full bg-[#6e1423] py-3.5 font-semibold text-white disabled:opacity-40">
              {busy ? "Working…" : account ? "Pay & reveal my score" : "Connect a wallet first"}
            </button>
            {score !== null && (
              <div className="mt-6 text-center">
                <p className="text-xs tracking-[0.3em] text-[#e0657a]">THE ORACLE SPEAKS</p>
                <p className="font-serif text-7xl leading-tight">{score}</p>
                <p className="text-sm text-[#c9a9a9]">computed on encrypted data · decrypted only by you</p>
              </div>
            )}
          </section>
        )}

        {tab === "publish" && (
          <section className="mx-auto mt-8 max-w-xl rounded-2xl border border-[#4a0e14] bg-[#0d0507] p-5">
            <h2 className="text-lg font-semibold">Publish an encrypted vault</h2>
            <p className="mt-1 text-sm text-[#c9a9a9]">Features are encrypted in your browser with Zama FHE. Buyers pay for scores; raw data never leaves ciphertext.</p>
            <div className="mt-4">
              <label className="mb-3 block"><span className={labelCls}>Dataset name <span className="text-[#8a6d6d]">· shown in Vault Explorer</span></span>
                <input className={inputCls} value={datasetName} onChange={(e) => setDatasetName(e.target.value)} placeholder="e.g. Trader Credit Profile" /></label>
              {field("Monthly income", "income", "scaled units")}
              {field("Total debt", "debt", "scaled units")}
              {field("Repayment history", "repayment", "0–1000")}
              {field("History length", "tenure", "months")}
              {field("Price per score", "price", "tBNB")}
            </div>
            <button disabled={!account || busy} onClick={() => void publish()}
              className="mt-2 w-full rounded-full bg-[#6e1423] py-3.5 font-semibold text-white disabled:opacity-40">
              {busy ? "Working…" : account ? "Encrypt & publish vault" : "Connect a wallet first"}
            </button>
          </section>
        )}

        <p className="mx-auto mt-6 max-w-xl text-center text-sm leading-6 text-[#c9a9a9]">{status}</p>
      </main>
    </div>
  );
}
