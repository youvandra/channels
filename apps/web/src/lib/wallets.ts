// Solana wallets through the Wallet Standard: Phantom, Solflare and any other wallet that
// registers in this page (browser extension or the wallet app's own browser on a phone). Only
// two features are used: connect and signMessage. Your Call never sends a transaction.
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { useEffect, useState } from "react";

type ConnectFeature = {
  "standard:connect": {
    connect(input?: { silent?: boolean }): Promise<{ accounts: readonly WalletAccount[] }>;
  };
};
type DisconnectFeature = { "standard:disconnect": { disconnect(): Promise<void> } };
type SignMessageFeature = {
  "solana:signMessage": {
    signMessage(
      ...inputs: { account: WalletAccount; message: Uint8Array }[]
    ): Promise<readonly { signedMessage: Uint8Array; signature: Uint8Array }[]>;
  };
};

/** A wallet that can connect and sign a Solana message. */
export type SolanaWallet = Wallet & { features: ConnectFeature & SignMessageFeature };

function canSign(w: Wallet): w is SolanaWallet {
  return (
    w.chains.some((c) => c.startsWith("solana:")) &&
    "standard:connect" in w.features &&
    "solana:signMessage" in w.features
  );
}

/** Wallets in this page that can sign, kept current as wallets register. */
export function useSolanaWallets(): SolanaWallet[] {
  const [list, setList] = useState<SolanaWallet[]>(() => getWallets().get().filter(canSign));
  useEffect(() => {
    const api = getWallets();
    const update = () => setList(api.get().filter(canSign));
    update();
    const offs = [api.on("register", update), api.on("unregister", update)];
    return () => {
      for (const off of offs) off();
    };
  }, []);
  return list;
}

const LAST = "noyna.wallet";

/** First Solana account of the wallet; `silent` reconnects only if the wallet already trusts us. */
export async function connect(w: SolanaWallet, silent = false): Promise<WalletAccount | null> {
  const { accounts } = await w.features["standard:connect"].connect(silent ? { silent: true } : undefined);
  const account = accounts.find((a) => a.chains.some((c) => c.startsWith("solana:"))) ?? accounts[0] ?? null;
  if (account) localStorage.setItem(LAST, w.name);
  return account;
}

export async function disconnect(w: SolanaWallet): Promise<void> {
  localStorage.removeItem(LAST);
  const f = (w.features as Partial<DisconnectFeature>)["standard:disconnect"];
  await f?.disconnect().catch(() => {});
}

/** The wallet used last time on this device, if it is in this page now. */
export function lastWallet(list: SolanaWallet[]): SolanaWallet | null {
  const name = localStorage.getItem(LAST);
  return list.find((w) => w.name === name) ?? null;
}

export async function signMessage(
  w: SolanaWallet,
  account: WalletAccount,
  text: string,
): Promise<Uint8Array> {
  const [out] = await w.features["solana:signMessage"].signMessage({
    account,
    message: new TextEncoder().encode(text),
  });
  if (!out) throw new Error("The wallet returned no signature.");
  return out.signature;
}

/**
 * Opens `url` inside the wallet app's browser (SP4): our room on a phone with no wallet in this
 * browser, or the World market so it trades from the user's own wallet. `ref` names our site.
 */
export function openInWallet(app: "phantom" | "solflare", url: string, site = new URL(url).origin): string {
  const u = encodeURIComponent(url);
  const ref = encodeURIComponent(site);
  return app === "phantom"
    ? `https://phantom.app/ul/browse/${u}?ref=${ref}`
    : `https://solflare.com/ul/v1/browse/${u}?ref=${ref}`;
}
