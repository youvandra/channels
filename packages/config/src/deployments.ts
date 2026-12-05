// Written by the deploy script. Any address shown in docs or UI must come from here.
import deployments from "./deployments.json";

export type Cluster = "devnet" | "mainnet-beta";
export type Deployments = { cluster: Cluster; programs: Record<string, string> };

export const current = deployments as Deployments;
