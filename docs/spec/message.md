# Your Call message

A user makes a call by signing a plain text message in their wallet (`signMessage`). No transaction, no network switch, no SOL. The relayer submits it to devnet with an Ed25519 verify instruction followed by `post_signed`.

## Format

UTF-8, fields joined by `|`, no spaces, no trailing newline:

```
channels:v1|<genesis>|<program>|<room>|<p_bps>|<claim_hash>|<nonce>|<expiry>
```

| Field | Encoding | Rule |
|---|---|---|
| `channels:v1` | literal | version tag; a new format gets `v2` |
| genesis | base58 | genesis hash of the cluster the program runs on (`Config.genesis_hash`) |
| program | base58 | program id |
| room | base58 | Room PDA address |
| p_bps | decimal, no leading zeros | 0..=10000; the program clamps to [200, 9800] for scoring |
| claim_hash | lowercase hex, 64 chars | sha256 of the claim's UTF-8 bytes; empty claim hashes the empty string |
| nonce | decimal u64 | strictly greater than the forecaster's `last_nonce`; clients use the current time in ms |
| expiry | decimal i64 | unix seconds; `now ≤ expiry ≤ now + 600` at submit |

Example (devnet genesis; program and room are placeholders until T05 deploys):

```
channels:v1|EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG|<program id>|<room address>|6300|5e04f6bf33fce832cc4079aacfa12306ff632db243f5b93abeba6f0a8c8e5d68|1765000000000|1765000600
```

The claim hash above is sha256 of `Starting lineup posted; their center is out.` (printed by `scripts/vectors.py`).

## What the program checks

1. The instruction before `post_signed` is the Ed25519 program with exactly one signature, and every offset points inside that same instruction (`instruction_index = u16::MAX`).
2. The signing public key equals the `authority` argument.
3. The signed bytes equal the message rebuilt from on-chain values (`Config.genesis_hash`, program id, Room key) and the instruction arguments (`p_bps`, `sha256(claim)`, `nonce`, `expiry`).
4. Expiry and nonce rules above. On success `Forecaster.last_nonce = nonce`.

Replay to mainnet fails on the genesis field and the program id. Reuse fails on the nonce. A stale signature fails on the expiry.

## What the wallet shows

Wallets print the message as text. The app shows the same call in plain words next to the sign button ("You: 63% YES on Lakers vs Celtics, reason attached") so the user knows what the line means before signing.

## Relayer limits (off chain, `api.md`)

Per wallet: 1 call per room per 10 min (the program also enforces it), 30 calls per day. Global: daily fee cap in lamports. Over a limit, the API answers 429 with a plain sentence and submits nothing.
