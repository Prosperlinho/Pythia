"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ethers } from "ethers";
import { DATASETS, type DatasetMeta } from "@/lib/datasets";
import { createPasskeyWallet, hasPasskeyWallet, passkeyAddress, removePasskeyWallet, unlockWithPasskey } from "@/lib/passkeyWallet";

const RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const TREASURY = "0xe06866e427E9BD8a3D24457EBb21AA60A58f6585";
type Tab = "explorer" | "query" | "publish";
type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

const inputCls = "w-full rounded-xl border border-slate-700 bg-[#0B1120] px-3.5 py-3 text-sm text-slate-50 outline-none focus:border-cyan-400";
const labelCls = "mb-1 block text-[13px] text-slate-300";

export default function MarketplacePage() {
  const [tab, setTab] = useState<Tab>("explorer");
  const [account, setAccount] = useState(() => (typeof window !== "undefined" ? passkeyAddress() ?? "" : ""));
  const [mode, setMode] = useState<"none" | "external" | "passkey">(() => (typeof window !== "undefined" && passkeyAddress() ? "passkey" : "none"));
  const [balance, setBalance] = useState<string | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [panel, setPanel] = useState<"receive" | "send" | null>(null);
  const [sendTo, setSendTo] = useState("");
  const [sendAmt, setSendAmt] = useState("");
  const [status, setStatus] = useState("");
  const [activity, setActivity] = useState<{ label: string; hash: string; time: string }[]>([]);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const recordTx = (label: string, hash: string) => setActivity((a) => {
    const next = [{ label, hash, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }, ...a.filter((x) => x.hash !== hash)].slice(0, 8);
    try { localStorage.setItem("pythia:activity:v1", JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  const [busy, setBusy] = useState(false);
  const [datasets, setDatasets] = useState<DatasetMeta[]>(DATASETS);
  const [selected, setSelected] = useState<DatasetMeta>(DATASETS[0]);
  const [question, setQuestion] = useState("");
  const [insight, setInsight] = useState<string | null>(null);
  const [pub, setPub] = useState({ name: "", category: "Research", description: "", price: "0.002" });
  const [fileInfo, setFileInfo] = useState<{ name: string; columns: string[]; rows: string[][] } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const eth = () => (window as unknown as { ethereum?: Eth }).ethereum;
  const provider = () => new ethers.JsonRpcProvider(RPC);

  const loadBalance = useCallback(async (addr: string) => {
    try { setBalance(Number(ethers.formatEther(await provider().getBalance(addr))).toFixed(4)); }
    catch { setBalance(null); }
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pythia:activity:v1") || "[]") as { label: string; hash: string; time: string }[];
      if (Array.isArray(saved)) setActivity(saved.filter((a) => a && typeof a.hash === "string" && typeof a.label === "string").slice(0, 8));
    } catch { /* ignore corrupt local activity */ }
    if (hasPasskeyWallet()) {
      const addr = passkeyAddress();
      if (addr) { setAccount(addr); setMode("passkey"); }
    }
    fetch("/api/datasets").then((r) => r.json()).then((d) => {
      if (d.datasets?.length) setDatasets([...d.datasets, ...DATASETS]);
    }).catch(() => {});
  }, []);
  useEffect(() => { if (account) void loadBalance(account); }, [account, loadBalance]);
  // Record incoming tBNB: watch balance, then scan recent blocks for the transfer.
  useEffect(() => {
    if (!account) return;
    let last: bigint | null = null;
    let stopped = false;
    const tick = async () => {
      try {
        const bal = await provider().getBalance(account);
        if (last !== null && bal > last) {
          const diff = ethers.formatEther(bal - last);
          let hash = "";
          const latest = await provider().getBlockNumber();
          for (let b = latest; b > Math.max(0, latest - 30) && !hash; b--) {
            const block = await provider().getBlock(b, true);
            const tx = block?.prefetchedTransactions?.find((x) => x.to?.toLowerCase() === account.toLowerCase() && x.value > 0n);
            if (tx) hash = tx.hash;
          }
          if (!stopped) {
            recordTx(`Received ${Number(diff).toFixed(4)} tBNB`, hash || `incoming-${Date.now()}`);
            setStatus(`Received ${Number(diff).toFixed(4)} tBNB.`);
          }
        }
        last = bal;
        if (!stopped) setBalance(Number(ethers.formatEther(bal)).toFixed(4));
      } catch { /* RPC hiccup, next tick retries */ }
    };
    void tick();
    const id = setInterval(() => void tick(), 12000);
    return () => { stopped = true; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  useEffect(() => {
    if (!walletOpen) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setWalletOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [walletOpen]);

  async function signer() {
    if (mode === "passkey") return (await unlockWithPasskey()).connect(provider());
    return new ethers.BrowserProvider(eth() as never).getSigner();
  }

  async function enterWithPasskey() {
    setBusy(true);
    try {
      if (hasPasskeyWallet()) {
        const s = await unlockWithPasskey();
        setAccount(s.address); setMode("passkey"); setStatus("Welcome back. Wallet unlocked with your passkey.");
      } else {
        const { address } = await createPasskeyWallet();
        setAccount(address); setMode("passkey");
        setStatus("Passkey created and wallet auto-created. Claim free tBNB from Wallet → Receive.");
      }
    } catch (err) { setStatus(err instanceof Error ? err.message : "Passkey failed"); }
    finally { setBusy(false); }
  }

  async function connectExternal() {
    const e = eth();
    if (!e) { setStatus("No browser wallet found. Enter with a passkey instead."); return; }
    try {
      await e.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] });
    } catch {
      await e.request({ method: "wallet_addEthereumChain", params: [{ chainId: "0x61", chainName: "BNB Smart Chain Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: [RPC], blockExplorerUrls: ["https://testnet.bscscan.com"] }] });
    }
    const accounts = (await e.request({ method: "eth_requestAccounts" })) as string[];
    setAccount(accounts[0]); setMode("external"); setStatus("Wallet connected on BNB Chain testnet.");
  }

  function disconnect() {
    if (mode === "passkey") removePasskeyWallet();
    setAccount(""); setMode("none"); setBalance(null); setWalletOpen(false); setStatus("Disconnected.");
  }

  async function claimFaucet() {
    setBusy(true);
    try {
      const res = await fetch("/api/faucet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: account }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Claim failed");
      setStatus(`Sent ${data.amount} tBNB to your wallet.`);
      void loadBalance(account);
    } catch (err) { setStatus(err instanceof Error ? err.message : "Claim failed"); }
    finally { setBusy(false); }
  }

  async function send() {
    if (!ethers.isAddress(sendTo) || !(Number(sendAmt) > 0)) { setStatus("Enter a valid address and amount."); return; }
    setBusy(true);
    try {
      const s = await signer();
      const tx = await s.sendTransaction({ to: sendTo, value: ethers.parseEther(sendAmt) });
      recordTx(`Sent ${sendAmt} tBNB`, tx.hash);
      await tx.wait();
      setStatus(`Sent ${sendAmt} tBNB.`);
      setSendTo(""); setSendAmt(""); void loadBalance(account);
    } catch (err) { setStatus(err instanceof Error ? err.message.slice(0, 200) : "Send failed"); }
    finally { setBusy(false); }
  }

  async function ask() {
    if (!question.trim()) { setStatus("Type a question for this dataset first."); return; }
    setBusy(true); setInsight(null);
    try {
      const s = await signer();
      setStatus(`Paying ${selected.price} tBNB for one insight…`);
      if (balance !== null && Number(balance) < Number(selected.price)) throw new Error(`Insufficient tBNB: balance is ${balance}, question costs ${selected.price} plus gas. Claim free tBNB from Wallet → Receive.`);
      const tx = await s.sendTransaction({ to: TREASURY, value: ethers.parseEther(selected.price) });
      recordTx(`Paid ${selected.price} tBNB · ${selected.name}`, tx.hash);
      await tx.wait();
      setStatus("Paid. The enclave is reading the sealed dataset…");
      const res = await fetch("/api/dataset-query", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ datasetId: selected.id, question, txHash: tx.hash, payer: account }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Query failed");
      setInsight(data.insight);
      setStatus("Insight delivered. The raw dataset stayed sealed.");
      void loadBalance(account);
    } catch (err) { const m = err instanceof Error ? err.message : ""; setStatus(/insufficient/i.test(m) ? "Insufficient tBNB for this question plus gas. Claim free tBNB from Wallet → Receive, then ask again." : m.slice(0, 240) || "Query failed"); }
    finally { setBusy(false); }
  }

  async function onFile(file: File) {
    const text = await file.text();
    let columns: string[] = []; let rows: string[][] = [];
    if (file.name.endsWith(".json")) {
      const parsed = JSON.parse(text) as Record<string, unknown>[];
      columns = Object.keys(parsed[0] ?? {});
      rows = parsed.map((r) => columns.map((c) => String(r[c] ?? "")));
    } else {
      const lines = text.trim().split(/\r?\n/);
      columns = lines[0].split(/[,\t;]/).map((c) => c.trim());
      rows = lines.slice(1).filter(Boolean).map((l) => l.split(/[,\t;]/).map((c) => c.trim()));
    }
    setFileInfo({ name: file.name, columns, rows });
    if (!pub.name) setPub({ ...pub, name: file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ") });
    setStatus(`Loaded ${rows.length} rows, ${columns.length} columns. The file stays sealed — buyers only get insights.`);
  }

  async function unpublish(d: DatasetMeta) {
    if (!window.confirm(`Unpublish "${d.name}"? The listing and its file rows will be deleted from Pythia.`)) return;
    setBusy(true);
    try {
      const timestamp = Date.now();
      const s = await signer();
      const signature = await s.signMessage(`Unpublish Pythia dataset ${d.id} at ${timestamp}`);
      const res = await fetch("/api/datasets", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id, signature, timestamp }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unpublish failed");
      setDatasets((list) => list.filter((x) => x.id !== d.id));
      if (selected.id === d.id) setSelected(DATASETS[0]);
      setStatus("Unpublished. The listing and file rows were deleted from Pythia.");
    } catch (err) { setStatus(err instanceof Error ? err.message.slice(0, 200) : "Unpublish failed"); }
    finally { setBusy(false); }
  }

  async function publish() {
    if (!fileInfo) { setStatus("Upload your data file first (CSV, TSV or JSON)."); return; }
    if (!pub.name.trim() || !pub.description.trim() || !(Number(pub.price) > 0)) { setStatus("Add a name, description and price."); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/datasets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...pub, owner: account, columns: fileInfo.columns, rows: fileInfo.rows }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Publish failed");
      const list = await (await fetch("/api/datasets")).json();
      if (list.datasets?.length) setDatasets([...list.datasets, ...DATASETS]);
      setStatus("Dataset published. Buyers can now pay per question; your file stays sealed.");
      setTab("explorer");
    } catch (err) { setStatus(err instanceof Error ? err.message : "Publish failed"); }
    finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#0B1120]/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Pythia home">
            <img src="/logo-mark.svg" alt="" width={32} height={32} className="size-8 object-contain" />
            <span className="font-semibold">Pythia</span>
          </Link>
          <nav className="order-3 flex w-full gap-1 rounded-full border border-slate-800 bg-slate-900 p-1 sm:order-2 sm:ml-4 sm:w-auto" aria-label="Marketplace">
            {([["explorer", "Vault Explorer"], ["query", "Query"], ["publish", "Publish"]] as [Tab, string][]).map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)}
                className={`flex-1 rounded-full px-5 py-2 text-sm font-semibold sm:flex-none ${tab === id ? "bg-cyan-400 text-slate-950" : "text-slate-300"}`}>{label}</button>
            ))}
          </nav>
          <div className="relative order-2 ml-auto sm:order-3" ref={menuRef}>
            {account ? (
              <button onClick={() => setWalletOpen(!walletOpen)} className="rounded-full border border-slate-700 px-4 py-2 text-sm font-semibold hover:border-cyan-400">
                Wallet ▾
              </button>
            ) : (
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => void enterWithPasskey()} className="rounded-full bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Enter with passkey</button>
                <button onClick={() => void connectExternal()} className="rounded-full border border-slate-700 px-4 py-2 text-sm font-semibold">Connect wallet</button>
              </div>
            )}
            {account && walletOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 max-h-[75vh] w-[min(92vw,340px)] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
                <p className="text-xs text-slate-400">{mode === "passkey" ? "Passkey wallet" : "Browser wallet"} · BNB Chain testnet</p>
                <p className="mt-1 break-all text-xs text-slate-300">{account}</p>
                <p className="mt-3 text-2xl font-semibold">{balance ?? "…"} <span className="text-sm text-slate-400">tBNB</span></p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button onClick={() => setPanel(panel === "receive" ? null : "receive")} className="rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950">Receive</button>
                  <button onClick={() => setPanel(panel === "send" ? null : "send")} className="rounded-xl border border-slate-700 py-2.5 text-sm font-semibold">Send</button>
                </div>
                {panel === "receive" && (
                  <div className="mt-3 text-xs leading-5 text-slate-300">
                    <p>Your address:</p>
                    <button className="mt-1 w-full break-all rounded-lg bg-[#0B1120] p-2 text-left" onClick={() => { void navigator.clipboard.writeText(account); setStatus("Address copied."); }}>{account} ⧉</button>
                    <button disabled={busy} onClick={() => void claimFaucet()} className="mt-2 w-full rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50">{busy ? "Sending…" : "Get free 0.005 tBNB"}</button>
                    <a href="https://testnet.bnbchain.org/faucet-smart" target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-cyan-300">BNB testnet faucet →</a>
                  </div>
                )}
                {panel === "send" && (
                  <div className="mt-3">
                    <label className="block"><span className={labelCls}>Recipient address</span>
                      <input className={inputCls} value={sendTo} onChange={(e) => setSendTo(e.target.value)} placeholder="0x…" /></label>
                    <label className="mt-2 block"><span className={labelCls}>Amount (tBNB)</span>
                      <input className={inputCls} value={sendAmt} inputMode="decimal" onChange={(e) => setSendAmt(e.target.value)} placeholder="0.001" /></label>
                    <button disabled={busy} onClick={() => void send()} className="mt-3 w-full rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50">{busy ? "Confirm with passkey…" : "Send / Withdraw"}</button>
                  </div>
                )}
                {activity.length > 0 && (
                  <div className="mt-3 border-t border-slate-800 pt-3">
                    <p className="text-xs font-semibold text-slate-400">Recent activity</p>
                    {activity.map((a) => (
                      <a key={a.hash} href={`https://testnet.bscscan.com/tx/${a.hash}`} target="_blank" rel="noreferrer"
                        className="mt-2 flex items-center gap-3 rounded-xl bg-[#0B1120] p-3 hover:bg-slate-800">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cyan-400/15 text-cyan-300">{a.label.startsWith("Received") ? "↓" : "↑"}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-100">{a.label}</span>
                          <span className="block text-xs text-slate-400">{a.time} · {a.hash.slice(0, 10)}…{a.hash.slice(-6)}</span>
                        </span>
                        <span className="text-xs font-semibold text-cyan-300">BscScan ↗</span>
                      </a>
                    ))}
                  </div>
                )}
                <div className="sticky bottom-0 -mx-4 -mb-4 mt-3 border-t border-slate-800 bg-slate-900 px-4 py-3"><button onClick={disconnect} className="w-full rounded-xl border border-slate-700 py-2.5 text-sm font-semibold text-slate-300">Disconnect</button></div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">

        {tab === "explorer" && (
          <section className="mx-auto mt-8 max-w-xl">
            <button onClick={() => setExplorerOpen(!explorerOpen)}
              className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-900 px-5 py-4 text-left font-semibold">
              <span>Vault Explorer · {datasets.length} datasets</span>
              <span className="text-cyan-300">{explorerOpen ? "▾" : "▸"}</span>
            </button>
            {explorerOpen && (
              <div className="mt-2 max-h-[55vh] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-2">
                {datasets.map((d) => (
                  <button key={d.id} onClick={() => { setSelected(d); setInsight(null); setTab("query"); }}
                    className="block w-full rounded-xl px-4 py-3 text-left hover:bg-slate-800">
                    <span className="block text-xs font-semibold tracking-widest text-cyan-300">{d.category.toUpperCase()} · {d.records}</span>
                    <span className="mt-0.5 block font-semibold">{d.name}</span>
                    <span className="mt-0.5 block text-sm leading-5 text-slate-300">{d.description}</span>
                    <span className="mt-1 block text-sm">{d.price} tBNB <span className="text-slate-400">per question · tap to query →</span></span>
                  </button>
                ))}
              </div>
            )}
            <p className="mt-3 text-center text-xs text-slate-400">Tap a dataset to open its query board. No long scrolling.</p>
          </section>
        )}

        {tab === "query" && (
          <section className="mx-auto mt-8 max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <label className="block"><span className={labelCls}>Dataset</span>
              <select className={inputCls} value={selected.id} onChange={(e) => { const d = datasets.find((x) => x.id === e.target.value); if (d) { setSelected(d); setInsight(null); } }}>
                {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.price} tBNB/question</option>)}
              </select></label>
            <p className="mt-3 text-sm leading-6 text-slate-300">{selected.description}</p>
            <p className="mt-1 text-xs text-slate-400">{selected.category} · {selected.records} · sealed in the enclave</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {["What is the biggest pattern in this data?", "What stands out most, and why does it matter?", "What should a researcher watch or do next based on this?"].map((q) => (
                <button key={q} onClick={() => setQuestion(q)} className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300">{q}</button>
              ))}
            </div>
            <textarea className={`${inputCls} mt-3 min-h-24`} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask anything this dataset can answer…" />
            <button disabled={!account || busy} onClick={() => void ask()}
              className="mt-3 w-full rounded-full bg-cyan-400 py-3.5 font-semibold text-slate-950 disabled:opacity-40">
              {busy ? "Working…" : account ? `Pay ${selected.price} tBNB & ask` : "Enter with passkey first"}
            </button>
            {insight && <div className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-800 bg-[#0B1120] p-4 text-sm leading-6">{insight}</div>}
          </section>
        )}

        {tab === "publish" && (
          <section className="mx-auto mt-8 max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-lg font-semibold">Publish a dataset</h2>
            <p className="mt-1 text-sm text-slate-300">Upload your data file, set a price per question. Buyers get AI insights from the enclave — your file is never handed over.</p>
            <label className="mt-4 block cursor-pointer rounded-2xl border border-dashed border-slate-600 p-6 text-center hover:border-cyan-400">
              <span className="font-semibold">{fileInfo ? fileInfo.name : "Upload data file"}</span>
              <span className="mt-1 block text-xs text-slate-400">{fileInfo ? `${fileInfo.rows.length} rows · ${fileInfo.columns.length} columns` : "CSV, TSV or JSON"}</span>
              <input type="file" accept=".csv,.tsv,.json,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
            </label>
            <div className="mt-4">
              <label className="mb-3 block"><span className={labelCls}>Dataset name</span>
                <input className={inputCls} value={pub.name} onChange={(e) => setPub({ ...pub, name: e.target.value })} placeholder="e.g. Smart Contract Audit Findings" /></label>
              <label className="mb-3 block"><span className={labelCls}>Category</span>
                <input className={inputCls} value={pub.category} onChange={(e) => setPub({ ...pub, category: e.target.value })} placeholder="Security Research" /></label>
              <label className="mb-3 block"><span className={labelCls}>Description · what buyers can learn</span>
                <textarea className={`${inputCls} min-h-20`} value={pub.description} onChange={(e) => setPub({ ...pub, description: e.target.value })} placeholder="What is in this dataset, and what questions can it answer?" /></label>
              <label className="mb-3 block"><span className={labelCls}>Price per question (tBNB)</span>
                <input className={inputCls} value={pub.price} inputMode="decimal" onChange={(e) => setPub({ ...pub, price: e.target.value })} /></label>
            </div>
            <button disabled={!account || busy} onClick={() => void publish()}
              className="mt-2 w-full rounded-full bg-cyan-400 py-3.5 font-semibold text-slate-950 disabled:opacity-40">
              {busy ? "Publishing…" : account ? "Publish dataset" : "Enter with passkey first"}
            </button>
            {account && datasets.some((d) => d.owner?.toLowerCase() === account.toLowerCase()) && (
              <div className="mt-6 border-t border-slate-800 pt-4">
                <h3 className="font-semibold">Your published datasets</h3>
                <p className="mt-1 text-xs text-slate-400">Unpublishing deletes the listing and its file rows from Pythia entirely.</p>
                {datasets.filter((d) => d.owner?.toLowerCase() === account.toLowerCase()).map((d) => (
                  <div key={d.id} className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B1120] px-4 py-3">
                    <span className="min-w-0"><span className="block truncate font-semibold">{d.name}</span><span className="text-xs text-slate-400">{d.records} · {d.price} tBNB/question</span></span>
                    <button disabled={busy} onClick={() => void unpublish(d)} className="shrink-0 rounded-full border border-red-400/60 px-4 py-2 text-sm font-semibold text-red-300 disabled:opacity-40">Unpublish</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {status && <p className="mx-auto mt-6 max-w-xl text-center text-sm leading-6 text-slate-300">{status}</p>}
      </main>
    </div>
  );
}
