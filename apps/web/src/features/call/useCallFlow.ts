import { protocol } from "@app/config/constants";
import { current } from "@app/config/deployments";
import { clampCall } from "@app/core/score";
import { useQueryClient } from "@tanstack/react-query";
import type { WalletAccount } from "@wallet-standard/base";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { type Post, postCall, type Room } from "../../lib/api";
import {
  connect,
  disconnect,
  lastWallet,
  type SolanaWallet,
  signMessage,
  useSolanaWallets,
} from "../../lib/wallets";
import { flowReducer, initialFlow, walletBusy } from "./flow";
import { base58, type CallFields, callMessage, claimBytes } from "./message";

// Your Call's side effects around the pure reducer in flow.ts: the wallet, the relayer, the
// chain check and the lock watchdog. It lives on the room page outside the "can call" gate, so a
// call in flight survives the lock instead of unmounting mid-sign (audit C1).

/** A signed call lives this long; the program accepts up to protocol.sigMaxTtlS. */
const EXPIRY_S = 300;
/** No relayer reply in this long: stop waiting and look for the post on chain instead. */
const REPLY_TIMEOUT_MS = 20_000;
const CHECK_EVERY_MS = 3_000;
const CHECK_FOR_S = 30;

export type Draft = { pct: number; claim: string };

export function useCallFlow(room: Room, posts: Post[], now: number) {
  const wallets = useSolanaWallets();
  const [wallet, setWallet] = useState<SolanaWallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [flow, send] = useReducer(flowReducer, initialFlow);
  const [draft, setDraft] = useState<Draft>(() => ({
    pct: Math.round(clampCall(room.marketPriceBps) / 100),
    claim: "",
  }));
  // sentAt: when the relayer got the call (for the chain check). postedAt: when it landed (for
  // the cooldown). A send that failed must not lock the dock for 10 minutes.
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [postedAt, setPostedAt] = useState<number | null>(null);
  const step = useRef(flow.step);
  step.current = flow.step;
  const qc = useQueryClient();

  // Reconnect quietly to the wallet used last time, if it still trusts this site.
  useEffect(() => {
    if (account) return;
    const w = lastWallet(wallets);
    if (!w) return;
    connect(w, true)
      .then((a) => {
        if (!a) return;
        setWallet(w);
        setAccount(a);
      })
      .catch(() => {});
  }, [wallets, account]);

  const me = account?.address ?? null;
  const lastTs = Math.max(postedAt ?? 0, ...posts.filter((p) => me && p.authority === me).map((p) => p.ts));
  const nextAt = lastTs ? lastTs + protocol.minIntervalS : 0;
  const bytes = claimBytes(draft.claim);
  const tooLong = bytes > protocol.claimMaxBytes;

  // Lock watchdog: the client never sends a call the program will refuse.
  useEffect(() => {
    if (now >= room.lockTs) send({ t: "lockPassed" });
  }, [now, room.lockTs]);

  // No answer from the relayer: poll the room for our post for 30 s before calling it unknown.
  const checking = flow.step.k === "checking" ? flow.step.since : null;
  useEffect(() => {
    if (checking === null) return;
    const id = setInterval(
      () => void qc.invalidateQueries({ queryKey: ["room", room.address] }),
      CHECK_EVERY_MS,
    );
    return () => clearInterval(id);
  }, [checking, qc, room.address]);
  useEffect(() => {
    if (checking === null || !me || sentAt === null) return;
    const mine = posts.find((p) => p.authority === me && p.ts >= sentAt - 60);
    if (mine) send({ t: "found", tx: mine.tx });
    else if (now - checking > CHECK_FOR_S) send({ t: "gaveUp" });
  }, [checking, posts, me, sentAt, now]);

  async function signAndSend(w: SolanaWallet, a: WalletAccount) {
    const programId = current.programs.noyna;
    const genesisHash = current.genesisHash;
    if (!programId || !genesisHash) return send({ t: "failed", code: "Unknown" });
    // Fields are built here, at confirm, so a dialog left open never signs an expired call.
    const nowS = Math.floor(Date.now() / 1000);
    const fields: CallFields = {
      genesisHash,
      programId,
      room: room.address,
      pBps: clampCall(draft.pct * 100),
      claim: draft.claim.trim(),
      nonce: Date.now(),
      expiry: nowS + EXPIRY_S,
    };
    let signature: Uint8Array;
    try {
      signature = await signMessage(w, a, await callMessage(fields));
    } catch {
      return send({ t: "rejected" });
    }
    // The lock may have passed while the wallet was open: then the signature is dropped.
    if (step.current.k !== "signing") return;
    send({ t: "signed" });
    setSentAt(nowS);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REPLY_TIMEOUT_MS);
    try {
      const reply = await postCall(
        { ...fields, authority: a.address, signature: base58(signature) },
        abort.signal,
      );
      if ("signature" in reply) {
        send({ t: "sent", tx: reply.signature });
        setPostedAt(nowS);
        setDraft((d) => ({ ...d, claim: "" }));
        void qc.invalidateQueries({ queryKey: ["room", room.address] });
      } else send({ t: "failed", code: reply.code });
    } catch {
      // Timeout, network error or a reply we cannot read: the call may be on chain already.
      send({ t: "noAnswer", now: Math.floor(Date.now() / 1000) });
    } finally {
      clearTimeout(timer);
    }
  }

  async function confirm(chosen?: SolanaWallet) {
    if (step.current.k !== "review" && step.current.k !== "connecting") return;
    if (wallet && account && !chosen) {
      send({ t: "confirm", connected: true });
      step.current = { k: "signing" };
      return signAndSend(wallet, account);
    }
    if (step.current.k === "review") send({ t: "confirm", connected: false });
    // One wallet in the page: connect straight away. Several: the dialog lists them.
    const w = chosen ?? (wallets.length === 1 ? wallets[0] : undefined);
    if (!w) return;
    try {
      const a = await connect(w);
      if (!a) return send({ t: "rejected" });
      setWallet(w);
      setAccount(a);
      // Closed or locked while the wallet was connecting: keep the wallet, sign nothing.
      if (step.current.k !== "connecting") return;
      send({ t: "connected" });
      step.current = { k: "signing" };
      return signAndSend(w, a);
    } catch {
      send({ t: "rejected" });
    }
  }

  const signOut = useCallback(() => {
    if (!wallet || walletBusy(step.current)) return;
    void disconnect(wallet);
    setWallet(null);
    setAccount(null);
  }, [wallet]);

  return {
    flow,
    send,
    draft,
    setDraft,
    wallets,
    wallet,
    me,
    nextAt,
    waiting: nextAt > now,
    bytes,
    tooLong,
    confirm: (w?: SolanaWallet) => void confirm(w),
    signOut,
  };
}

export type CallFlow = ReturnType<typeof useCallFlow>;
