//! Your Call message (docs/spec/message.md) and the Ed25519 check that precedes `post_signed`.

use crate::errors::ChannelsError;
use anchor_lang::prelude::*;
use anchor_lang::solana_program::ed25519_program;
use anchor_lang::solana_program::sysvar::instructions::{
    load_current_index_checked, load_instruction_at_checked,
};

pub const VERSION: &str = "channels:v1";

const HEADER: usize = 2;
const OFFSETS: usize = 14;
const PUBKEY_LEN: usize = 32;
const SIG_LEN: usize = 64;

fn hex(bytes: &[u8; 32]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(64);
    for b in bytes {
        out.push(char::from(DIGITS[usize::from(b >> 4)]));
        out.push(char::from(DIGITS[usize::from(b & 0x0f)]));
    }
    out
}

/// `channels:v1|genesis|program|room|p_bps|claim_hash|nonce|expiry`, UTF-8, no trailing newline.
pub fn build(
    genesis: &[u8; 32],
    program: &Pubkey,
    room: &Pubkey,
    p_bps: u16,
    claim_hash: &[u8; 32],
    nonce: u64,
    expiry: i64,
) -> Vec<u8> {
    format!(
        "{VERSION}|{}|{program}|{room}|{p_bps}|{}|{nonce}|{expiry}",
        Pubkey::new_from_array(*genesis),
        hex(claim_hash)
    )
    .into_bytes()
}

fn u16_at(data: &[u8], at: usize) -> Option<usize> {
    let bytes = data.get(at..at.checked_add(2)?)?;
    Some(usize::from(u16::from_le_bytes([bytes[0], bytes[1]])))
}

fn slice(data: &[u8], offset: usize, len: usize) -> Option<&[u8]> {
    data.get(offset..offset.checked_add(len)?)
}

/// Pulls (public key, message) out of an Ed25519 instruction that carries exactly one
/// signature with every offset pointing into that same instruction.
fn parse(data: &[u8]) -> Option<(&[u8], &[u8])> {
    if data.len() < HEADER + OFFSETS || data[0] != 1 {
        return None;
    }
    let at = |i: usize| u16_at(data, HEADER + 2 * i);
    let (sig_off, sig_ix) = (at(0)?, at(1)?);
    let (pk_off, pk_ix) = (at(2)?, at(3)?);
    let (msg_off, msg_len, msg_ix) = (at(4)?, at(5)?, at(6)?);
    let here = usize::from(u16::MAX);
    if sig_ix != here || pk_ix != here || msg_ix != here {
        return None;
    }
    slice(data, sig_off, SIG_LEN)?;
    Some((
        slice(data, pk_off, PUBKEY_LEN)?,
        slice(data, msg_off, msg_len)?,
    ))
}

/// The instruction just before this one must be the Ed25519 program verifying
/// `expected` signed by `authority`. The runtime already rejected a bad signature.
pub fn verify_previous(ix_sysvar: &AccountInfo, authority: &Pubkey, expected: &[u8]) -> Result<()> {
    let current = load_current_index_checked(ix_sysvar)?;
    let prev = current
        .checked_sub(1)
        .ok_or_else(|| error!(ChannelsError::BadSignature))?;
    let ix = load_instruction_at_checked(usize::from(prev), ix_sysvar)?;
    require_keys_eq!(
        ix.program_id,
        ed25519_program::ID,
        ChannelsError::BadSignature
    );
    let (pk, msg) = parse(&ix.data).ok_or_else(|| error!(ChannelsError::BadSignature))?;
    require!(
        pk == authority.as_ref() && msg == expected,
        ChannelsError::BadSignature
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_is_lowercase_and_padded() {
        let mut b = [0u8; 32];
        b[0] = 0x0a;
        b[31] = 0xff;
        let h = hex(&b);
        assert_eq!(h.len(), 64);
        assert!(h.starts_with("0a00"));
        assert!(h.ends_with("00ff"));
    }

    #[test]
    fn message_matches_the_spec_layout() {
        let msg = build(
            &[1u8; 32],
            &Pubkey::new_from_array([2u8; 32]),
            &Pubkey::new_from_array([3u8; 32]),
            6300,
            &[0u8; 32],
            7,
            9,
        );
        let text = String::from_utf8(msg).expect("utf8");
        let parts: Vec<&str> = text.split('|').collect();
        assert_eq!(parts.len(), 8);
        assert_eq!(parts[0], "channels:v1");
        assert_eq!(parts[1], Pubkey::new_from_array([1u8; 32]).to_string());
        assert_eq!(parts[4], "6300");
        assert_eq!(parts[5], "0".repeat(64));
        assert_eq!((parts[6], parts[7]), ("7", "9"));
    }

    /// Same string as packages/sdk/src/message.test.ts: the SDK and the program agree byte for byte.
    #[test]
    fn message_matches_the_sdk_golden() {
        let claim = "Starting lineup posted; their center is out.";
        let hash = anchor_lang::solana_program::hash::hash(claim.as_bytes()).to_bytes();
        let msg = build(
            &[1u8; 32],
            &Pubkey::new_from_array([2u8; 32]),
            &Pubkey::new_from_array([3u8; 32]),
            6300,
            &hash,
            1_765_000_000_000,
            1_765_000_600,
        );
        assert_eq!(String::from_utf8(msg).expect("utf8"), "channels:v1|4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi|8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR|CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8|6300|5e04f6bf33fce832cc4079aacfa12306ff632db243f5b93abeba6f0a8c8e5d68|1765000000000|1765000600");
    }

    #[test]
    fn parse_rejects_two_signatures_and_foreign_offsets() {
        let mut data = vec![1u8, 0];
        let off = |v: u16| v.to_le_bytes();
        let pk_off = 16u16;
        let sig_off = 48u16;
        let msg_off = 112u16;
        for v in [sig_off, u16::MAX, pk_off, u16::MAX, msg_off, 3, u16::MAX] {
            data.extend_from_slice(&off(v));
        }
        data.extend_from_slice(&[7u8; 32]);
        data.extend_from_slice(&[0u8; 64]);
        data.extend_from_slice(b"abc");
        let (pk, msg) = parse(&data).expect("one signature parses");
        assert_eq!(pk, &[7u8; 32]);
        assert_eq!(msg, b"abc");

        let mut two = data.clone();
        two[0] = 2;
        assert!(parse(&two).is_none());

        let mut foreign = data.clone();
        foreign[HEADER + 2..HEADER + 4].copy_from_slice(&0u16.to_le_bytes());
        assert!(parse(&foreign).is_none());

        let mut short = data;
        short.truncate(113);
        assert!(parse(&short).is_none());
    }
}
