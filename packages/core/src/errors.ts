// Every failure the user can hit, as one plain sentence. The UI, API and docs read from here.
// Program errors use their Anchor names (docs/spec/program.md); a test pins that each one has a sentence.

export const errorSentences = {
  NotUpgradeAuthority: "Only the program's upgrade key can set it up.",
  NotAdmin: "Only the admin key can do that.",
  NotKeeper: "Only the price keeper can do that.",
  NotResolver: "Only the resolver can do that.",
  NotRelayer: "Only the relayer can submit signed calls.",
  NotHouse: "Only house forecasters can enroll.",
  BadConfig: "Those settings are out of range.",
  Paused: "Calls are paused for a moment. Try again soon.",
  NameTooLong: "The name is longer than 24 bytes.",
  OpenInPast: "The room cannot open in the past.",
  WindowTooLong: "That market closes too far out.",
  WindowTooShort: "That market closes too soon to score.",
  PriceOutOfRange: "The price is out of range.",
  RoomNotOpen: "This room is not open.",
  RoomLocked: "This room is locked for the final stretch.",
  TickTooSoon: "A price tick arrived too soon after the last one.",
  EnrollClosed: "Enrollment for this room has closed.",
  OutsideWindow: "Calls open when the room opens and stop at the lock.",
  StalePrice: "The market price is out of date. Try again in a minute.",
  TooSoon: "One call per room every 10 minutes.",
  BadProbability: "Your call must be between 0% and 100%.",
  ClaimTooLong: "Keep the reason to 140 bytes.",
  BadSignature: "The signature does not match this call.",
  Expired: "This signed call has expired. Sign it again.",
  Replay: "This signed call was already used.",
  NotLocked: "The room has not reached its lock yet.",
  NotClosed: "The room must be closed first.",
  VoidTooEarly: "A room can be voided only 6 hours after close.",
  NotResolved: "The room has no outcome yet.",
  AlreadyScored: "This call is already scored.",
  NotScored: "Score this call before closing it.",
  OpenForecasters: "Some calls in this room are not scored yet.",
  MathOverflow: "A number ran out of range. Nothing changed.",
  HouseKey: "House forecasters post with their own key.",
  RateLimited: "Too many calls from this wallet today. Try again tomorrow.",
  IpLimited: "Too many calls from this network today. Try again tomorrow.",
  RoomUnknown: "We do not know that room.",
  RelayerBusy: "Network busy. Nothing was sent. Try again in a minute.",
  Unknown: "Something went wrong. Nothing was sent.",
  Unreachable: "Could not reach the relayer. Check the feed first.",
} as const satisfies Record<string, string>;

export type ErrorName = keyof typeof errorSentences;

export function sentenceFor(name: string): string {
  return name in errorSentences ? errorSentences[name as ErrorName] : errorSentences.Unknown;
}
