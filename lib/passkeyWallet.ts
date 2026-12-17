// Passkey wallet: registering a passkey creates an EVM wallet automatically.
// The wallet key is encrypted with a key derived from the passkey (WebAuthn
// PRF extension) and only decrypted after a passkey assertion. Every
// transaction asks for a fresh passkey confirmation before signing.
import { ethers } from "ethers";

const STORE_KEY = "pythia:passkey-wallet:v1";
const PRF_SALT = new TextEncoder().encode("pythia-passkey-wallet-v1");

type Stored = { credentialId: string; address: string; iv: string; ciphertext: string };

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function hasPasskeyWallet(): boolean {
  return typeof window !== "undefined" && !!window.localStorage.getItem(STORE_KEY);
}
export function passkeyAddress(): string | null {
  try { return (JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null") as Stored | null)?.address ?? null; }
  catch { return null; }
}
export function removePasskeyWallet() { window.localStorage.removeItem(STORE_KEY); }

async function aesKey(prfOutput: ArrayBuffer): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", prfOutput, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: PRF_SALT, info: new TextEncoder().encode("wallet-key") },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

function prfFrom(results: unknown): ArrayBuffer {
  const prf = (results as { prf?: { results?: { first?: ArrayBuffer } } })?.prf;
  if (!prf?.results?.first) throw new Error("This device/browser does not support passkey PRF, which Pythia needs to secure your wallet. Try Chrome/Android or Safari 18+, or use a browser EVM wallet.");
  return prf.results.first;
}

/** Register a passkey and auto-create the wallet behind it. */
export async function createPasskeyWallet(): Promise<{ address: string; signer: ethers.Wallet }> {
  if (!window.PublicKeyCredential) throw new Error("Passkeys are not supported in this browser.");
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "Pythia", id: window.location.hostname },
      user: { id: userId, name: "pythia-user", displayName: "Pythia user" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
      extensions: { prf: { eval: { first: PRF_SALT } } } as AuthenticationExtensionsClientInputs,
    },
  }) as PublicKeyCredential | null;
  if (!credential) throw new Error("Passkey creation was cancelled.");
  const prf = prfFrom(credential.getClientExtensionResults());
  const wallet = ethers.Wallet.createRandom();
  const key = await aesKey(prf);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(wallet.privateKey));
  const stored: Stored = { credentialId: b64(credential.rawId), address: wallet.address, iv: b64(iv), ciphertext: b64(ciphertext) };
  window.localStorage.setItem(STORE_KEY, JSON.stringify(stored));
  return { address: wallet.address, signer: wallet };
}

/** Ask for passkey confirmation and unlock the wallet signer. Call before every transaction. */
export async function unlockWithPasskey(): Promise<ethers.Wallet> {
  const raw = window.localStorage.getItem(STORE_KEY);
  if (!raw) throw new Error("No passkey wallet on this device yet.");
  const stored = JSON.parse(raw) as Stored;
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rpId: window.location.hostname,
      allowCredentials: [{ type: "public-key", id: unb64(stored.credentialId) }],
      userVerification: "required",
      extensions: { prf: { eval: { first: PRF_SALT } } } as AuthenticationExtensionsClientInputs,
    },
  }) as PublicKeyCredential | null;
  if (!assertion) throw new Error("Passkey confirmation was cancelled.");
  const key = await aesKey(prfFrom(assertion.getClientExtensionResults()));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(stored.iv) }, key, unb64(stored.ciphertext));
  return new ethers.Wallet(new TextDecoder().decode(plain));
}
