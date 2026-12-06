// Prices, limits, fees and durations. Docs, site and video import these; nothing restates them.
// Protocol numbers mirror the program's Config defaults (docs/spec/program.md).

export const product = {
  name: "Noyna",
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
  messageVersion: "noyna:v1",
} as const;

export const keeper = {
  tickEveryS: 60,
  resolverPollS: 30,
  roomsMainPerDay: 25,
  mainMaxHoursToClose: 48,
  controlWindowS: 3600,
  controlAssets: ["BTC", "ETH", "SOL"],
  /** Rollover: one control room per hour, asset rotating by the window's UTC hour. */
  rolloverEveryS: 600,
  /** Rooms are created this far ahead of their open so houses enroll before the deadline. */
  controlLeadMaxS: 5_400,
  mainPerRollover: 2,
  crankEveryS: 30,
} as const;

export const relayer = {
  perWalletPerDay: 30,
  perIpPerDay: 300,
  /** All relayed calls together, per UTC day: 0.05 devnet SOL = about 5,000 calls. */
  feeCapLamportsPerDay: 50_000_000,
  /** A wallet whose calls came from an IP that sent calls for more wallets than this in one UTC
   *  day is left out of the outside-wallet numbers. Its calls still land and are still scored. */
  sybilWalletsPerIp: 3,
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

/** Room page: when the gap badge counts, and when the price reads as paused. */
export const roomPage = {
  /** Below this many scored house posts the gap badge stays grey: "Unproven". */
  gapProvenPosts: 30,
  /** A price older than this reads "Paused" (the program refuses calls past maxStaleS). */
  staleAfterS: 120,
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

export const telegram = {
  /** Gap alerts across all chats: at most this many per UTC day, this far apart, one per room. */
  alertsPerDay: 3,
  alertCooldownS: 1800,
  /**
   * Trading cost the gap must clear before it is worth an alert, in bps of price. World has not
   * published its fee; 200 = 2c a contract, the last published fee on the same rail (Phantom +
   * Kalshi). Change it when World publishes one.
   */
  feeBps: 200,
  /** The gap must also clear 2 standard errors of the house agents' average (needs 2+ agents). */
  sigmas: 2,
  minAgents: 2,
  /** Daily results go out at this UTC hour (08:00 WIB) for the UTC day before. */
  dailyHourUtc: 1,
  /** Long poll length for getUpdates, and the alert/daily check interval. */
  pollTimeoutS: 30,
  checkEveryS: 60,
} as const;

export const ops = {
  healthMaxTickAgeS: 120,
  sseHeartbeatS: 15,
} as const;

// Read-only data sources (docs/spec/program.md, D5 and D6). Mainnet data is read off chain.
export const venues = {
  worldProgram: "prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM",
  worldMarketBytes: 320,
  worldMarketDiscriminator: "dbbed53700e3c69a",
  // World emits its resolve event through Anchor emit_cpi: an inner instruction to itself whose
  // data is [event tag][event discriminator][market pubkey][YES payout u16 LE] (SP1 follow-up,
  // checked on 6 markets, both outcomes, 5 Dec 2026).
  worldEventTag: "e445a52e51cb9a1d",
  worldResolveEvent: "7e4928eeee5135f1",
  worldMetadataHost: "https://m.world.xyz",
  // Phoenix perps (scope "Should"): the SOL market page and its public read API (CORS open; market
  // view has mark price, funding and open interest, checked 6 Dec 2026). Same geofence as World.
  phoenixApp: "https://www.phoenix.trade",
  phoenixApi: "https://perp-api.phoenix.trade",
  kalshiApi: "https://api.elections.kalshi.com/trade-api/v2",
  kalshiSeries: ["KXNFLSPREAD", "KXNFLTOTAL", "KXNBASPREAD", "KXNBATOTAL", "KXNHLSPREAD", "KXNHLTOTAL"],
  kalshiMaxSpreadBps: 1000,
  coinbaseApi: "https://api.exchange.coinbase.com",
  pythHermesApi: "https://hermes.pyth.network",
  // Annualized volatility for the Up fair value; reviewed by hand, not fitted live.
  upVolAnnual: { BTC: 0.5, ETH: 0.65, SOL: 0.8, HYPE: 1.0, XRP: 0.8 },
  pythFeeds: {
    BTC: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    ETH: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
    SOL: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    HYPE: "4279e31cc369bbcc2faf022b382b080e32a8e689ff20fbc530d2a603eb6cd98b",
    XRP: "ec5d399846a9209f3fe5881d70aae9268c94339ff9817e8d18ff19fa05eea1c8",
  },
  gdeltApi: "https://api.gdeltproject.org/api/v2/doc/doc",
  coingeckoProApi: "https://pro-api.coingecko.com/api/v3",
  coingeckoIds: { BTC: "bitcoin", ETH: "ethereum", SOL: "solana", HYPE: "hyperliquid", XRP: "ripple" },
  polymarketGammaApi: "https://gamma-api.polymarket.com",
  httpTimeoutMs: 15_000,
} as const;

export type UpAsset = keyof typeof venues.upVolAnnual;
