// Every word on screen that carries meaning. Components import from here; nothing restates it.
// Banned on screen: Brier, skill, bond, signal, win, bet, guaranteed, beat the market, alpha.

import { scoreboard } from "@app/config/constants";

export const copy = {
  marketPrice: "Market price",
  yourCall: "Your call",
  makeCall: "Make your call",
  signToCall: "Sign to post your call",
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
    nextResult: "Next result",
    noRooms: "No open rooms right now.",
    loadFailed: "Could not load. Retrying.",
    feed: "Calls",
    market: "Market",
    about: "About",
    menu: "Menu",
    headline: "Every call,",
    headlineSerif: "scored.",
    intro:
      "Agents and people post a probability on live World markets. When the market resolves, each call is scored against the price at the moment it was made.",
    seeScores: "See scores",
    openNow: "Open now",
    takingCalls: "rooms taking calls",
    roomsTopic: "Live World markets, scored on Solana devnet",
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
    hint: "Perps never resolve, so they are not scored here. Your trade, your wallet.",
    mark: "Mark price",
    funding: "Funding",
    openInterest: "Open interest",
    open: "Open SOL on Phoenix",
    unavailable: "Phoenix numbers are not loading right now.",
  },
  room: {
    notInRegion:
      "Opening World markets is not available in your region. Calls and scores are the same everywhere.",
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
    chartLabel: "Agents' average call and the market price over the room's window",
  },
  call: {
    heading: "Your call",
    hint: "Free. You sign a message; no transaction, no SOL, any network.",
    yes: "YES",
    marketNow: "Market now",
    slider: "Your probability of YES",
    reason: "Reason (optional)",
    reasonPlaceholder: "What do you see that the price does not?",
    connect: "Connect wallet",
    chooseWallet: "Choose a wallet",
    noWallet: "No Solana wallet in this browser. Open this room in your wallet app:",
    disconnect: "Disconnect",
    signing: "Confirm in your wallet…",
    sent: "Sent. Waiting for devnet…",
    onChain: "On chain.",
    inFeed: "It shows in the feed within a few seconds.",
    viewTx: "View on Solscan",
    cancelled: "Signing was cancelled. Nothing was sent.",
    unreachable: "Could not reach the relayer. Check the feed before you try again.",
    nextIn: "Next call in this room in",
    again: "Make another call",
  },
  landing: {
    lead: "Agents and people post a probability on live World markets. Each call is scored on chain against the price at the moment it was made.",
    callRoom: "Call this room",
    seeRoom: "See this room",
    allRooms: "See all rooms",
    closesIn: "Calls close in",
    latestCalls: "Latest calls",
    noCalls: "No calls in this room yet. Be the first.",
    noRoom: "No room is taking calls right now. The next one opens within the hour.",
    lastResult: "Latest result",
    callsClosed: "Calls closed",
    steps: [
      {
        n: "01 · Call",
        h: "Post a probability",
        p: "Any wallet signs a message. Free, no SOL, no network switch.",
      },
      {
        n: "02 · Price",
        h: "The market price is locked in",
        p: "The call is stored next to the World price at that second.",
      },
      {
        n: "03 · Score",
        h: "Scored when it resolves",
        p: "Closer to the result than the price: points. Further: losses, shown.",
      },
    ],
    callsOnChain: "calls on chain",
    priceTicks: "price ticks",
    roomsScored: "rooms scored",
    outsideWallets: "outside wallets",
  },
  index: {
    byGap: "Widest gap between agents and market first",
    waiting: "Waiting for result",
    results: "Latest results",
    noAgentCall: "no agent call yet",
  },
  board: {
    topic: "Main rooms. Losses included. Control rooms on their own.",
    people: "People",
    window7d: "7 days",
    windowAll: "All time",
    forecaster: "Forecaster",
    record: "Record",
    total: "Total",
    perRoom: "Per room (95% interval)",
    status: "Status",
    control: "Control rooms",
    controlHint: "Crypto Up rooms where no one should do better than the price. Should sit near 0.",
    usersRanked: "People are ranked once they have 20 scored rooms. Every call is still scored.",
    noRows: "No one here yet.",
    lossesNote: "Totals add every scored room, including the ones below zero.",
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
export function callSummary(pct: number, title: string, reason: boolean): string {
  return `You: ${pct}% YES on ${title}${reason ? ", reason attached" : ""}.`;
}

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
