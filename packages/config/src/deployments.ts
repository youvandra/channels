// Written by scripts/setup-devnet.ts. Any address shown in docs or UI must come from here.
import deployments from "./deployments.json";

export type Cluster = "devnet" | "mainnet-beta";

export type Deployments = {
  cluster: Cluster;
  genesisHash?: string;
  programs: Record<string, string>;
  config?: string;
  keys?: { upgradeAuthority: string; admin: string; keeper: string; resolver: string; relayer: string };
  houses?: Record<string, string>;
  /** sha256 of docs/spec/scoring.md written on chain in a memo before any real room. */
  prereg?: { programId: string; scoringSha256: string; signature: string };
  /** sha256 of docs/spec/agents.md (prompts and rules) written on chain before the agents post. */
  preregAgents?: { programId: string; agentsSha256: string; signature: string };
  /** Test room and wallet from setup; left out of every public number. */
  smoke?: {
    programId: string;
    worldMarket: string;
    room: string;
    wallet: string;
    createRoom: string;
    postSigned: string;
  };
  /** Fresh wallets our own checks signed with (scripts/relay-check.ts); left out of outside numbers. */
  testWallets?: string[];
};

export const current = deployments as Deployments;
