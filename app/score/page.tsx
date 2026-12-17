"use client";

import { useState } from "react";
import { ethers } from "ethers";

const CONTRACT = "0xCa56268d6784a992cBCFAdC201291bEd5038a862";
const BSC_TESTNET = {
  chainId: "0x61",
  chainName: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: ["https://bsc-testnet-dataseed.bnbchain.org"],
  blockExplorerUrls: ["https://testnet.bscscan.com"],
};
const ABI = [
  "function listVault(bytes32,bytes32,bytes32,bytes32,bytes,uint256) returns (uint256)",
  "function buyScore(uint256) payable returns (bytes32)",
  "function scores(uint256,address) view returns (bytes32)",
  "function vaults(uint256) view returns (address,bytes32,bytes32,bytes32,bytes32,uint256,bool)",
  "function nextVaultId() view returns (uint256)",
  "event VaultListed(uint256 indexed vaultId, address indexed owner, uint256 priceWei)",
];

type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

export default function ScorePage() {
  const [account, setAccount] = useState("");
  const [status, setStatus] = useState("Connect a wallet on BNB Smart Chain testnet to begin.");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ income: "500000", debt: "100000", repayment: "800", tenure: "24", price: "0.001" });
  const [vaultId, setVaultId] = useState("0");
  const [score, setScore] = useState<string | null>(null);

  const eth = () => (window as unknown as { ethereum?: Eth }).ethereum;

  async function connect() {
    const e = eth();
    if (!e) { setStatus("No wallet found. Install MetaMask or open in a wallet browser."); return; }
    try {
      await e.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BSC_TESTNET.chainId }] });
    } catch {
      await e.request({ method: "wallet_addEthereumChain", params: [BSC_TESTNET] });
    }
    const accounts = (await e.request({ method: "eth_requestAccounts" })) as string[];
    setAccount(accounts[0]);
    setStatus("Wallet connected. Your financial features will be encrypted in this browser before anything goes onchain.");
  }

  async function signerAndSdk() {
    const e = eth()!;
    const provider = new ethers.BrowserProvider(e as never);
    const signer = await provider.getSigner();
    const [{ ZamaSDK }, { createConfig }, { bscTestnet }, { web }] = await Promise.all([
      import("@zama-fhe/sdk"),
      import("@zama-fhe/sdk/ethers"),
      import("@zama-fhe/sdk/chains"),
      import("@zama-fhe/sdk/web"),
    ]);
    const config = createConfig({
      chains: [bscTestnet],
      ethereum: e as never,
      relayers: { [bscTestnet.id]: web() },
    });
    return { signer, sdk: new ZamaSDK(config), contract: new ethers.Contract(CONTRACT, ABI, signer) };
  }

  async function listVault() {
    setBusy(true); setScore(null);
    try {
      const { signer, sdk, contract } = await signerAndSdk();
      const user = await signer.getAddress();
      setStatus("Encrypting your features with Zama FHE…");
      const { encryptedValues, inputProof } = await sdk.encrypt({
        values: [
          { value: BigInt(form.income), type: "euint64" },
          { value: BigInt(form.debt), type: "euint64" },
          { value: BigInt(form.repayment), type: "euint64" },
          { value: BigInt(form.tenure), type: "euint64" },
        ],
        contractAddress: CONTRACT as `0x${string}`,
        userAddress: user as `0x${string}`,
      });
      setStatus("Encrypted. Confirm the listing transaction…");
      const tx = await contract.listVault(
        encryptedValues[0], encryptedValues[1], encryptedValues[2], encryptedValues[3],
        inputProof, ethers.parseEther(form.price));
      const receipt = await tx.wait();
      setStatus(`Vault listed on BSC testnet. Tx ${receipt.hash.slice(0, 18)}… Only ciphertexts are onchain.`);
    } catch (err) {
      setStatus(`Listing failed: ${err instanceof Error ? err.message.slice(0, 220) : "unknown error"}`);
    } finally { setBusy(false); }
  }

  async function buyAndDecrypt() {
    setBusy(true); setScore(null);
    try {
      const { signer, sdk, contract } = await signerAndSdk();
      const user = await signer.getAddress();
      const v = await contract.vaults(BigInt(vaultId));
      const price = v[5] as bigint;
      setStatus(`Paying ${ethers.formatEther(price)} tBNB — the model runs on encrypted data…`);
      const tx = await contract.buyScore(BigInt(vaultId), { value: price });
      await tx.wait();
      const handle = (await contract.scores(BigInt(vaultId), user)) as string;
      setStatus("Score computed on ciphertexts. Decrypting with your wallet signature…");
      const values = await sdk.decryption.decryptValues([
        { encryptedValue: handle as `0x${string}`, contractAddress: CONTRACT as `0x${string}` },
      ]);
      setScore(String(values[handle as `0x${string}`]));
      setStatus("Done. You received the answer. The raw financial data was never revealed — not to you, not onchain.");
    } catch (err) {
      setStatus(`Purchase failed: ${err instanceof Error ? err.message.slice(0, 220) : "unknown error"}`);
    } finally { setBusy(false); }
  }

  const field = (label: string, key: keyof typeof form, hint: string) => (
    <label style={{ display: "block", marginBottom: 12 }}>
      <span style={{ fontSize: 13, color: "#b9a8d9" }}>{label} <span style={{ color: "#7d6fa8" }}>· {hint}</span></span>
      <input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        inputMode="decimal"
        style={{ width: "100%", marginTop: 4, padding: "12px 14px", borderRadius: 12, border: "1px solid #3a2d5e", background: "#17102b", color: "#f3efff", fontSize: 16 }} />
    </label>
  );

  return (
    <main style={{ minHeight: "100vh", background: "radial-gradient(1200px 600px at 50% -10%, #2b1a52 0%, #0d0819 55%)", color: "#f3efff", fontFamily: "Georgia, 'Times New Roman', serif", padding: "32px 16px 64px" }}>
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <p style={{ letterSpacing: 4, fontSize: 12, color: "#c9a86a", textAlign: "center", margin: 0 }}>ΠΥΘΙΑ · THE ORACLE</p>
        <h1 style={{ textAlign: "center", fontSize: 44, margin: "10px 0 6px", fontWeight: 500 }}>Pythia Score</h1>
        <p style={{ textAlign: "center", color: "#b9a8d9", fontSize: 17, lineHeight: 1.5, margin: "0 0 8px" }}>
          Pay for the answer. Never hand over the dataset.<br />
          Confidential ML on encrypted financial data — Zama FHE on BNB Chain.
        </p>
        <p style={{ textAlign: "center", fontSize: 13, color: "#7d6fa8" }}>
          Contract <a href={`https://testnet.bscscan.com/address/${CONTRACT}`} style={{ color: "#c9a86a" }}>{CONTRACT.slice(0, 10)}…{CONTRACT.slice(-6)}</a> · BSC testnet
        </p>

        {!account ? (
          <button onClick={connect} style={{ display: "block", margin: "28px auto", padding: "16px 34px", borderRadius: 999, border: "none", background: "linear-gradient(135deg,#c9a86a,#a67c3d)", color: "#17102b", fontSize: 17, fontWeight: 700, cursor: "pointer" }}>
            Connect wallet
          </button>
        ) : (
          <p style={{ textAlign: "center", color: "#8fe3b0", fontSize: 14 }}>Connected {account.slice(0, 8)}…{account.slice(-6)}</p>
        )}

        <section style={{ background: "rgba(23,16,43,.75)", border: "1px solid #3a2d5e", borderRadius: 20, padding: 22, marginTop: 20 }}>
          <h2 style={{ marginTop: 0, fontSize: 22, fontWeight: 500 }}>1 · List your encrypted vault</h2>
          {field("Monthly income", "income", "scaled units")}
          {field("Total debt", "debt", "scaled units")}
          {field("Repayment history", "repayment", "0–1000")}
          {field("History length", "tenure", "months")}
          {field("Price per score", "price", "tBNB")}
          <button disabled={!account || busy} onClick={listVault}
            style={{ width: "100%", padding: 15, borderRadius: 999, border: "none", background: account && !busy ? "linear-gradient(135deg,#7b5cd6,#54349e)" : "#33265a", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>
            {busy ? "Working…" : "Encrypt & list vault"}
          </button>
        </section>

        <section style={{ background: "rgba(23,16,43,.75)", border: "1px solid #3a2d5e", borderRadius: 20, padding: 22, marginTop: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: 22, fontWeight: 500 }}>2 · Ask the oracle</h2>
          <label style={{ display: "block", marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: "#b9a8d9" }}>Vault ID</span>
            <input value={vaultId} onChange={(e) => setVaultId(e.target.value)} inputMode="numeric"
              style={{ width: "100%", marginTop: 4, padding: "12px 14px", borderRadius: 12, border: "1px solid #3a2d5e", background: "#17102b", color: "#f3efff", fontSize: 16 }} />
          </label>
          <button disabled={!account || busy} onClick={buyAndDecrypt}
            style={{ width: "100%", padding: 15, borderRadius: 999, border: "none", background: account && !busy ? "linear-gradient(135deg,#c9a86a,#a67c3d)" : "#33265a", color: "#17102b", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>
            {busy ? "Working…" : "Pay & reveal my score"}
          </button>
          {score !== null && (
            <div style={{ textAlign: "center", marginTop: 20 }}>
              <div style={{ fontSize: 13, letterSpacing: 3, color: "#c9a86a" }}>THE ORACLE SPEAKS</div>
              <div style={{ fontSize: 72, lineHeight: 1.1 }}>{score}</div>
              <div style={{ color: "#b9a8d9", fontSize: 14 }}>computed on encrypted data · decrypted only by you</div>
            </div>
          )}
        </section>

        <p style={{ color: "#b9a8d9", fontSize: 14, lineHeight: 1.6, marginTop: 18, textAlign: "center" }}>{status}</p>
        <p style={{ color: "#7d6fa8", fontSize: 12, textAlign: "center" }}>
          Need tBNB? <a href="https://testnet.bnbchain.org/faucet-smart" style={{ color: "#c9a86a" }}>BNB testnet faucet</a>
        </p>
      </div>
    </main>
  );
}
