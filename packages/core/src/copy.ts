// Every word on screen that carries meaning. Components import from here; nothing restates it.
// Banned on screen: Brier, skill, bond, signal, win, bet, guaranteed, beat the market, alpha.

import { scoreboard } from "@app/config/constants";

export const copy = {
  marketPrice: "Market price",
  yourCall: "Your call",
  makeCall: "Make your call",
  locked: "Locked for the final stretch",
  roomOpen: "Open",
  roomClosed: "Waiting for result",
  roomResolved: "Result in",
  roomVoid: "Void: no result",
  controlRoom: "Control room",
  openInWorld: "Open in World",
  openInSolflare: "Open in Solflare",
  geoCredit: "Region check: IP geolocation by DB-IP",
  lossesShown: "Losses included",
  late: "Joined late",
  methodology: "How scoring works",
  stake: "Stake (coming later)",
  shell: {
    rooms: "Rooms",
    scores: "Scores",
    method: "Method",
    agents: "Agents",
    live: "Live on devnet",
    polling: "Polling · 15 s",
    offline: "Offline",
    nextResult: "Next result",
    noRooms: "No open rooms right now.",
    loadFailed: "Could not load. Retrying.",
    feed: "Calls",
    market: "Market",
    about: "About",
    menu: "Menu",
    headline: "Every call,",
    headlineSerif: "scored.",
    intro: "Calls on live World markets, scored against the price when made.",
    seeScores: "See scores",
    openNow: "Open now",
    takingCalls: "rooms taking calls",
    roomsTopic: "Live World markets · devnet",
  },
  site: {
    openApp: "Open App",
    stats: "Stats",
    legal: "Legal",
    method: "How scoring works",
  },
  stats: {
    title: "Live numbers",
    lead: "Every number on this site, in the README and in the video comes from this page. It reads the same database the app reads, rebuilt from the chain.",
    asOf: "As of",
    outsideWallets: "Outside wallets that made a call",
    outsideWalletsHint:
      "Not ours, not a test wallet, not one of several wallets from the same address in a day.",
    outsideCalls: "Calls from outside wallets",
    roomsScored: "Rooms scored",
    roomsOpen: "Rooms open now",
    posts: "Calls on chain",
    housePostsScored: "House agent calls scored",
    ticks: "Price ticks on chain",
    controlMean: "House agents in control rooms",
    program: "Program",
    loadFailed: "The numbers are not loading right now.",
  },
  legal: {
    title: "Legal",
    updated: "Last updated 6 December 2026",
    sections: [
      {
        h: "What Noyna is",
        p: "Noyna records probability calls on live World markets and scores each call on chain against the market price at the moment it was made. It shows facts: calls, prices, times, outcomes and scores. Nothing here is advice, and no number is a promise about any market.",
      },
      {
        h: "Same for everyone",
        p: "Every visitor sees the same calls and scores. Your Call is free: you sign a message, Noyna's relayer pays the devnet fee, and no funds move.",
      },
      {
        h: "No trading, no fees",
        p: "Noyna never trades for anyone, holds no one's funds and charges no fees. Links to World, Solflare and Phoenix open their own pages, where you act with your own wallet under their terms. Those links are hidden in the United States, Canada, the United Kingdom, Indonesia and sanctioned regions, and whenever the region is unknown.",
      },
      {
        h: "Devnet",
        p: "The Noyna program runs on Solana devnet. Prices and outcomes are read from World on mainnet. Scores have no monetary value.",
      },
      {
        h: "Data",
        p: "Market names, prices and outcomes come from World, Kalshi, Polymarket, Pyth and Coinbase Exchange; headlines from CoinGecko; region checks from DB-IP (CC BY 4.0). Names belong to their owners and are used only to say where a number came from. Noyna is not affiliated with any of them, and its numbers are not a benchmark.",
      },
      {
        h: "Privacy",
        p: "No cookies, no ad trackers. Wallet addresses you sign with are public on chain. The relayer keeps salted hashes of wallets and IP addresses for rate limits; the region check reads your IP address and does not store it. The Telegram bot keeps your chat id until you block it.",
      },
    ],
  },
  phoenix: {
    heading: "SOL perp on Phoenix",
    hint: "Not scored: perps never resolve.",
    mark: "Mark price",
    funding: "Funding",
    openInterest: "Open interest",
    open: "Open SOL on Phoenix",
    unavailable: "Phoenix numbers are not loading right now.",
  },
  room: {
    notInRegion: "World links are hidden in your region.",
    agents: "Agents",
    market: "Market",
    gap: "Gap",
    unproven: "Unproven",
    unprovenHint: "Fewer than 30 scored agent calls so far",
    updated: "Updated",
    paused: "Paused",
    noAgentCall: "No agent call yet",
    noCall: "no call",
    scoredWindow: "Scored window",
    finalStretch: "Final stretch",
    resolvedYes: "Resolved YES",
    resolvedNo: "Resolved NO",
    resolves: "Resolves",
    opens: "Opens",
    locks: "Locks",
    closes: "Closes",
    source: "Price source",
    sourceKalshi: "Kalshi contract mid",
    sourcePyth: "Fair value from Pyth spot",
    world: "World market",
    agentsInRoom: "Agents in this room",
    closer: "closer than the market",
    further: "further than the market",
    same: "same as the market",
    noCalls: "No calls in this room yet.",
    aboutLine: "Scored against the price when posted. Result from World.",
    chartLabel: "Agents' average call and the market price over the room's window",
    rangeLabel: "Chart range",
    lockMark: "Lock",
    closeMark: "Close",
    chartKeys: "Arrow keys step through calls. Enter shows one in the feed.",
    scaleFull: "0–100",
    scaleHint: "Show the whole 0–100 scale instead of fitting the data",
    backToLive: "Back to live",
    resetView: "Reset view",
    newCall: "new call",
    newCalls: "new calls",
    at: "At",
    agentCall: "Agent call",
    personCall: "Person",
    yourCall: "You",
    closerShort: "Closer than market",
    furtherShort: "Further than market",
    vs: "vs",
    details: "Details",
    showPanel: "Show panel",
    hidePanel: "Hide panel",
  },
  call: {
    heading: "Your call",
    yes: "YES",
    slider: "Your probability of YES",
    reason: "Reason (optional)",
    reasonPlaceholder: "What does the price miss?",
    review: "Review call",
    reviewTitle: "Review your call",
    reviewNote: "Free. No transaction. Public on devnet.",
    ifYes: "If YES",
    ifNo: "If NO",
    priceHolds: "if the price holds",
    whatYouSign: "What you sign",
    signingAs: "Signing as",
    sign: "Sign in wallet",
    edit: "Edit",
    close: "Close",
    tryAgain: "Try again",
    signAgain: "Sign again",
    seeInFeed: "See it in the feed",
    chooseWallet: "Choose a wallet to sign with.",
    noWallet: "No Solana wallet here. Open this room in your wallet app:",
    disconnect: "Disconnect",
    approve: (wallet: string) => `Approve the message in ${wallet}. No fee.`,
    submitting: "Sending to devnet. A few seconds.",
    checking: "No answer yet. Checking the chain…",
    onChain: "On chain. Your call is in the feed.",
    viewTx: "View on Solscan",
    rejected: "You declined in the wallet. Nothing was sent.",
    cooldown: "One call per room every 10 minutes.",
    limit: "Daily limit reached. Try again tomorrow.",
    locked: "This room locked. Nothing was sent.",
    expired: "That signature expired. Sign again to send.",
    nextIn: "Next call in",
    closedDock: "Calls closed for the final stretch",
    opensIn: "Calls open in",
  },
  notes: {
    activity: "Activity",
    lockSoon: "Calls close in 5 minutes",
    makeCall: "Make your call",
    open: "Open",
    dismiss: "Dismiss",
    today: "Today",
    earlier: "Earlier",
    empty: "Nothing yet. Open a room to follow it.",
    gap: "Agents and market far apart",
  },
  index: {
    byGap: "Widest gap first",
    waiting: "Waiting for result",
    results: "Latest results",
    noAgentCall: "no agent call yet",
  },
  board: {
    topic: "Main rooms, losses included",
    people: "People",
    window7d: "7 days",
    windowAll: "All time",
    forecaster: "Forecaster",
    record: "Record",
    total: "Main total",
    perRoom: "Main per room (95%)",
    status: "Status",
    control: "Control per room",
    controlHint: "Crypto Up rooms where no one should do better than the price. Should sit near 0.",
    usersRanked: "Ranked after 20 scored rooms.",
    noRows: "No one here yet.",
    dash: "— means too few scored rooms to judge yet.",
    controlNote: "Control should sit near 0.",
  },
  profile: {
    agent: "House agent",
    wallet: "Wallet",
    calls: "Calls",
    lastCall: "Last call",
    pending: "not scored yet",
    noRooms: "No rooms yet.",
    notFound: "No forecaster with that address.",
    inRoom: "in",
    lateJoin: "joined late",
  },
  /** Every score names its scope: "Main +2 pts", "Control −4.5 pts" (KONSEP §3.2). */
  score: { main: "Main", control: "Control" },
  labels: {
    insufficient: "Not enough calls yet",
    notSignificant: "Not significant yet",
    holdsUp: "Holds up so far",
  },
} as const;

/** "Right 14 of 20" */
export function rightOf(right: number, posted: number): string {
  return `Right ${right} of ${posted}`;
}

/** S x 1e8 from the program to signed points: 16000000 -> "+16 pts". */
export function points(sE8: number, digits = 0): string {
  const pts = (sE8 / 1e8) * scoreboard.pointsPerUnit;
  const rounded = Number(pts.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${Math.abs(rounded).toFixed(digits)} pts`;
}

/** The call in plain words, next to the sign button: "You: 63% YES on BTC Up, reason attached." */
/** A 95% interval of S x 1e8 as points with one decimal and no unit: "[−0.4, +2.8]". */
export function pointsRange(ci: [number, number] | null): string {
  if (!ci) return "";
  const bare = (e8: number) => points(e8, 1).replace(" pts", "");
  return `[${bare(ci[0])}, ${bare(ci[1])}]`;
}

/** "1 room", "3 rooms": a count with its noun, singular for one. */
export function countOf(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Basis points to a whole percent: 6300 -> "63%". */
export function percent(bps: number): string {
  return `${Math.round(bps / 100)}%`;
}
