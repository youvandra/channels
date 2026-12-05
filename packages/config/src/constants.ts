// Prices, limits, fees and durations. Docs, site and video import these; nothing restates them.
// Protocol numbers mirror the program's Config defaults (docs/spec/program.md).

export const product = {
  name: "Channels",
  tagline: "Every call, scored.",
} as const;

export const protocol = {
  minIntervalS: 600,
  maxStaleS: 60,
  tickMinS: 5,
  qMinBps: 200,
  qMaxBps: 9800,
  mMinBps: 1,
  mMaxBps: 9999,
  lockMinS: 900,
  lockFracBps: 1000,
  enrollFracBps: 1000,
  voidAfterS: 21_600,
  maxWindowS: 604_800,
  sigMaxTtlS: 600,
  claimMaxBytes: 140,
  messageVersion: "channels:v1",
} as const;

export const keeper = {
  tickEveryS: 60,
  resolverPollS: 30,
  roomsMainPerDay: 25,
  mainMaxHoursToClose: 48,
  controlWindowS: 3600,
  controlAssets: ["BTC", "ETH", "SOL"],
} as const;

export const relayer = {
  perWalletPerDay: 30,
  perIpPerDay: 300,
} as const;

export const llm = {
  callsPerDay: 600,
  callsPerHour: 60,
  concurrency: 1,
  timeoutMs: 45_000,
  triggerMaxAgeS: 900,
  skipIfLockWithinS: 120,
  shares: { NewsHound: 240, CrossMarket: 150, ChainFlow: 120, Quant: 90 },
} as const;

export const scoreboard = {
  pointsPerUnit: 100,
  minRoomsToRankUser: 20,
  minWindowsForLabel: 20,
  eValueTarget: 20,
} as const;

export const geofence = {
  noTradeLinks: ["US", "CA", "GB", "ID", "CU", "IR", "KP", "SY", "RU", "BY"],
} as const;

export const ops = {
  healthMaxTickAgeS: 120,
  sseHeartbeatS: 15,
} as const;
