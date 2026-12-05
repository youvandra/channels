// Program-derived addresses, seeds as in docs/spec/program.md.
import { PublicKey } from "@solana/web3.js";

const enc = new TextEncoder();

function pda(programId: PublicKey, seeds: Uint8Array[]): PublicKey {
  return PublicKey.findProgramAddressSync(seeds, programId)[0];
}

export function configPda(programId: PublicKey): PublicKey {
  return pda(programId, [enc.encode("config")]);
}

export function roomPda(programId: PublicKey, worldMarket: PublicKey): PublicKey {
  return pda(programId, [enc.encode("room"), worldMarket.toBytes()]);
}

export function forecasterPda(programId: PublicKey, authority: PublicKey): PublicKey {
  return pda(programId, [enc.encode("fc"), authority.toBytes()]);
}

export function forecasterRoomPda(programId: PublicKey, room: PublicKey, forecaster: PublicKey): PublicKey {
  return pda(programId, [enc.encode("fr"), room.toBytes(), forecaster.toBytes()]);
}
