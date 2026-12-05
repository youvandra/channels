// Typed client for the channels program: instruction builders and account readers.
import { AnchorProvider, BN, type IdlAccounts, Program, type Wallet } from "@coral-xyz/anchor";
import {
  type Connection,
  Ed25519Program,
  Keypair,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  type TransactionInstruction,
} from "@solana/web3.js";
import type { Channels } from "./idl/channels";
import idl from "./idl/channels.json";
import { type CallMessage, callMessageBytes } from "./message";
import { configPda, forecasterPda, forecasterRoomPda, roomPda } from "./pda";

export type ConfigAccount = IdlAccounts<Channels>["config"];
export type RoomAccount = IdlAccounts<Channels>["room"];
export type ForecasterAccount = IdlAccounts<Channels>["forecaster"];
export type ForecasterRoomAccount = IdlAccounts<Channels>["forecasterRoom"];

export const RoomStatus = { Open: 0, Closed: 1, Resolved: 2, Void: 3 } as const;
export const ForecasterKind = { House: 0, User: 1 } as const;
export const RoomKind = { Control: 0, Main: 1 } as const;
export const PriceSource = { KalshiMid: 0, PythFair: 1 } as const;

export type CreateRoomArgs = {
  worldMarket: PublicKey;
  kind: number;
  priceSource: number;
  openTs: number;
  closeTs: number;
  mainnetSlot: bigint;
  firstM: number;
  sourceRef: string;
};

export type SignedCall = {
  authority: PublicKey;
  pBps: number;
  claim: string;
  nonce: bigint;
  expiry: number;
};

const bn = (v: number | bigint) => new BN(v.toString());

/** Read-only wallet for clients that only build instructions or read accounts. */
function readOnlyWallet(): Wallet {
  const payer = Keypair.generate();
  return {
    payer,
    publicKey: payer.publicKey,
    signTransaction: () => Promise.reject(new Error("read-only client")),
    signAllTransactions: () => Promise.reject(new Error("read-only client")),
  };
}

export class ChannelsClient {
  readonly program: Program<Channels>;
  readonly programId: PublicKey;
  readonly config: PublicKey;

  constructor(connection: Connection, programId: PublicKey, wallet: Wallet = readOnlyWallet()) {
    const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
    this.program = new Program<Channels>({ ...(idl as Channels), address: programId.toBase58() }, provider);
    this.programId = programId;
    this.config = configPda(programId);
  }

  room(worldMarket: PublicKey): PublicKey {
    return roomPda(this.programId, worldMarket);
  }

  forecaster(authority: PublicKey): PublicKey {
    return forecasterPda(this.programId, authority);
  }

  forecasterRoom(room: PublicKey, authority: PublicKey): PublicKey {
    return forecasterRoomPda(this.programId, room, this.forecaster(authority));
  }

  // ---- reads ----

  fetchConfig(): Promise<ConfigAccount> {
    return this.program.account.config.fetch(this.config);
  }

  fetchRoom(room: PublicKey): Promise<RoomAccount> {
    return this.program.account.room.fetch(room);
  }

  fetchForecaster(authority: PublicKey): Promise<ForecasterAccount | null> {
    return this.program.account.forecaster.fetchNullable(this.forecaster(authority));
  }

  fetchForecasterRoom(room: PublicKey, authority: PublicKey): Promise<ForecasterRoomAccount | null> {
    return this.program.account.forecasterRoom.fetchNullable(this.forecasterRoom(room, authority));
  }

  /** Every room of this program, with its address. */
  async listRooms(): Promise<{ publicKey: PublicKey; account: RoomAccount }[]> {
    return this.program.account.room.all();
  }

  /** Every call opened in `room` (ForecasterRoom.room is the first field, after the discriminator). */
  async listForecasterRooms(
    room: PublicKey,
  ): Promise<{ publicKey: PublicKey; account: ForecasterRoomAccount }[]> {
    return this.program.account.forecasterRoom.all([{ memcmp: { offset: 8, bytes: room.toBase58() } }]);
  }

  // ---- admin ----

  initialize(a: {
    authority: PublicKey;
    programData: PublicKey;
    admin: PublicKey;
    keeper: PublicKey;
    resolver: PublicKey;
    relayer: PublicKey;
    genesisHash: Uint8Array;
  }): Promise<TransactionInstruction> {
    return this.program.methods
      .initialize(a.admin, a.keeper, a.resolver, a.relayer, Array.from(a.genesisHash))
      .accountsPartial({
        config: this.config,
        authority: a.authority,
        program: this.programId,
        programData: a.programData,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  setPause(admin: PublicKey, posts: boolean, rooms: boolean): Promise<TransactionInstruction> {
    return this.program.methods
      .setPause(posts, rooms)
      .accountsPartial({ config: this.config, admin })
      .instruction();
  }

  registerHouse(admin: PublicKey, authority: PublicKey, name: string): Promise<TransactionInstruction> {
    return this.program.methods
      .registerHouse(authority, name)
      .accountsPartial({
        config: this.config,
        forecaster: this.forecaster(authority),
        admin,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  // ---- keeper and resolver ----

  createRoom(keeper: PublicKey, a: CreateRoomArgs): Promise<TransactionInstruction> {
    return this.program.methods
      .createRoom({
        worldMarket: a.worldMarket,
        kind: a.kind,
        priceSource: a.priceSource,
        openTs: bn(a.openTs),
        closeTs: bn(a.closeTs),
        mainnetSlot: bn(a.mainnetSlot),
        firstM: a.firstM,
        sourceRef: a.sourceRef,
      })
      .accountsPartial({
        config: this.config,
        room: this.room(a.worldMarket),
        keeper,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  updatePrice(
    keeper: PublicKey,
    room: PublicKey,
    mBps: number,
    sourceHash: Uint8Array,
  ): Promise<TransactionInstruction> {
    return this.program.methods
      .updatePrice(mBps, Array.from(sourceHash))
      .accountsPartial({ config: this.config, room, keeper })
      .instruction();
  }

  finalizeRoom(room: PublicKey): Promise<TransactionInstruction> {
    return this.program.methods.finalizeRoom().accountsPartial({ room }).instruction();
  }

  resolve(
    resolver: PublicKey,
    room: PublicKey,
    outcomeBps: number,
    mainnetSlot: bigint,
    snapshotHash: Uint8Array,
  ): Promise<TransactionInstruction> {
    return this.program.methods
      .resolve(outcomeBps, bn(mainnetSlot), Array.from(snapshotHash))
      .accountsPartial({ config: this.config, room, resolver })
      .instruction();
  }

  voidRoom(admin: PublicKey, room: PublicKey, reason: 1 | 2): Promise<TransactionInstruction> {
    return this.program.methods
      .voidRoom(reason)
      .accountsPartial({ config: this.config, room, admin })
      .instruction();
  }

  // ---- forecasters ----

  enroll(authority: PublicKey, room: PublicKey): Promise<TransactionInstruction> {
    return this.program.methods
      .enroll()
      .accountsPartial({
        config: this.config,
        room,
        forecaster: this.forecaster(authority),
        forecasterRoom: this.forecasterRoom(room, authority),
        authority,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  post(authority: PublicKey, room: PublicKey, pBps: number, claim: string): Promise<TransactionInstruction> {
    return this.program.methods
      .post(pBps, claim)
      .accountsPartial({
        config: this.config,
        room,
        forecaster: this.forecaster(authority),
        forecasterRoom: this.forecasterRoom(room, authority),
        authority,
      })
      .instruction();
  }

  /** The Ed25519 verify and `post_signed`, in the order the program requires. */
  async postSigned(
    relayer: PublicKey,
    room: PublicKey,
    call: SignedCall,
    signature: Uint8Array,
  ): Promise<TransactionInstruction[]> {
    const verify = Ed25519Program.createInstructionWithPublicKey({
      publicKey: call.authority.toBytes(),
      message: this.messageFor(room, call, await this.genesisHash()),
      signature,
    });
    const post = await this.program.methods
      .postSigned({
        authority: call.authority,
        pBps: call.pBps,
        claim: call.claim,
        nonce: bn(call.nonce),
        expiry: bn(call.expiry),
      })
      .accountsPartial({
        config: this.config,
        relayer,
        room,
        forecaster: this.forecaster(call.authority),
        forecasterRoom: this.forecasterRoom(room, call.authority),
        instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    return [verify, post];
  }

  /** Bytes the wallet signs for `call` in `room`. */
  messageFor(room: PublicKey, call: SignedCall, genesisHash: string): Uint8Array {
    const m: CallMessage = {
      genesisHash,
      programId: this.programId,
      room,
      pBps: call.pBps,
      claim: call.claim,
      nonce: call.nonce,
      expiry: call.expiry,
    };
    return callMessageBytes(m);
  }

  /** Genesis hash stored in Config (base58), the one signed messages must carry. */
  async genesisHash(): Promise<string> {
    const c = await this.fetchConfig();
    return new PublicKey(Uint8Array.from(c.genesisHash)).toBase58();
  }

  // ---- crank (anyone) ----

  score(room: PublicKey, authority: PublicKey): Promise<TransactionInstruction> {
    return this.program.methods
      .score()
      .accountsPartial({
        room,
        forecaster: this.forecaster(authority),
        forecasterRoom: this.forecasterRoom(room, authority),
      })
      .instruction();
  }

  closeForecasterRoom(
    room: PublicKey,
    authority: PublicKey,
    payer: PublicKey,
  ): Promise<TransactionInstruction> {
    return this.program.methods
      .closeForecasterRoom()
      .accountsPartial({ room, forecasterRoom: this.forecasterRoom(room, authority), payer })
      .instruction();
  }

  /** `score` addressed by account keys, as a crank reading ForecasterRoom accounts has them. */
  scoreAt(
    room: PublicKey,
    forecaster: PublicKey,
    forecasterRoom: PublicKey,
  ): Promise<TransactionInstruction> {
    return this.program.methods.score().accountsPartial({ room, forecaster, forecasterRoom }).instruction();
  }

  /** `close_forecaster_room` addressed by account keys. */
  closeForecasterRoomAt(
    room: PublicKey,
    forecasterRoom: PublicKey,
    payer: PublicKey,
  ): Promise<TransactionInstruction> {
    return this.program.methods
      .closeForecasterRoom()
      .accountsPartial({ room, forecasterRoom, payer })
      .instruction();
  }

  closeRoom(room: PublicKey, payer: PublicKey): Promise<TransactionInstruction> {
    return this.program.methods.closeRoom().accountsPartial({ room, payer }).instruction();
  }
}

export function nameOf(f: ForecasterAccount): string {
  const bytes = Uint8Array.from(f.name);
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end === -1 ? bytes : bytes.subarray(0, end));
}
