// Sending keeper transactions to devnet.
import { NoynaClient } from "@app/sdk";
import { Wallet } from "@coral-xyz/anchor";
import {
  type Keypair,
  sendAndConfirmTransaction,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { devnet, programId } from "./env";

export function clientFor(signer: Keypair): NoynaClient {
  return new NoynaClient(devnet(), programId(), new Wallet(signer));
}

export function send(client: NoynaClient, ixs: TransactionInstruction[], signer: Keypair): Promise<string> {
  return sendAndConfirmTransaction(
    client.program.provider.connection,
    new Transaction().add(...ixs),
    [signer],
    {
      commitment: "confirmed",
    },
  );
}
