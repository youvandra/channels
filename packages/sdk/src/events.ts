// Program events from a transaction (docs/spec/events.md). Every event is emitted with emit_cpi,
// so it is an inner instruction the program runs on itself: [event tag][discriminator][borsh].
// Only inner instructions run by our program count; nobody else can write them.
import { BorshCoder, type IdlEvents, utils } from "@coral-xyz/anchor";
import type { Noyna } from "./idl/noyna";
import idl from "./idl/noyna.json";

/** Anchor's EVENT_IX_TAG, little endian. */
const EVENT_TAG = Buffer.from("e445a52e51cb9a1d", "hex");
const coder = new BorshCoder(idl as Noyna);

type Events = IdlEvents<Noyna>;
export type NoynaEvent = {
  [K in keyof Events]: { name: K; data: Events[K] };
}[keyof Events];

/** An event with where it sits: `ix` counts events in the transaction, in order. */
export type LocatedEvent = NoynaEvent & {
  signature: string;
  slot: number;
  blockTime: number | null;
  ix: number;
};

/** The parts of a `getTransaction` (encoding "json") result this reads. */
export type EventTx = {
  slot: number;
  blockTime?: number | null;
  transaction: {
    signatures: string[];
    /** Legacy messages carry accountKeys; v0 messages carry staticAccountKeys. */
    message: { accountKeys?: unknown[]; staticAccountKeys?: unknown[] } | object;
  };
  meta: {
    err: unknown;
    loadedAddresses?: { writable: unknown[]; readonly: unknown[] } | null;
    innerInstructions?: { index: number; instructions: { programIdIndex: number; data: string }[] }[] | null;
  } | null;
};

const camel = (s: string) =>
  s.replace(/^[A-Z]/, (c) => c.toLowerCase()).replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** BorshCoder reads the JSON IDL (PascalCase events, snake_case fields); the TS types are camelCase. */
function normalize(name: string, data: Record<string, unknown>): NoynaEvent {
  return {
    name: camel(name),
    data: Object.fromEntries(Object.entries(data).map(([k, v]) => [camel(k), v])),
  } as NoynaEvent;
}

function staticKeys(m: object): unknown[] {
  const msg = m as { accountKeys?: unknown[]; staticAccountKeys?: unknown[] };
  return msg.staticAccountKeys ?? msg.accountKeys ?? [];
}

const key = (k: unknown) => (typeof k === "string" ? k : (k as { toBase58(): string }).toBase58());

export function eventsIn(tx: EventTx | null, programId: string): LocatedEvent[] {
  if (!tx?.meta || tx.meta.err) return [];
  const keys = [
    ...staticKeys(tx.transaction.message).map(key),
    ...(tx.meta.loadedAddresses?.writable ?? []).map(key),
    ...(tx.meta.loadedAddresses?.readonly ?? []).map(key),
  ];
  const signature = tx.transaction.signatures[0] ?? "";
  const out: LocatedEvent[] = [];
  const groups = [...(tx.meta.innerInstructions ?? [])].sort((a, b) => a.index - b.index);
  for (const group of groups) {
    for (const inner of group.instructions) {
      if (keys[inner.programIdIndex] !== programId) continue;
      const data = Buffer.from(utils.bytes.bs58.decode(inner.data));
      if (data.length < 16 || !data.subarray(0, 8).equals(EVENT_TAG)) continue;
      const decoded = coder.events.decode(data.subarray(8).toString("base64"));
      if (!decoded) continue;
      out.push({
        ...normalize(decoded.name, decoded.data as Record<string, unknown>),
        signature,
        slot: tx.slot,
        blockTime: tx.blockTime ?? null,
        ix: out.length,
      });
    }
  }
  return out;
}
