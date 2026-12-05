//! Test harness: the built program (`anchor build` first) on litesvm, deployed with an
//! upgrade authority so `initialize` sees real program data.
#![allow(dead_code, clippy::result_large_err)]

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::bpf_loader_upgradeable::{self, UpgradeableLoaderState};
use anchor_lang::{system_program, AccountDeserialize, InstructionData, ToAccountMetas};
use channels::errors::ChannelsError;
use channels::state::*;
use channels::{accounts as acc, instruction as ix, CreateRoomArgs, SignedCall};
use litesvm::types::TransactionResult;
use litesvm::LiteSVM;
use solana_sdk::account::Account;
use solana_sdk::clock::Clock;
use solana_sdk::instruction::{Instruction, InstructionError};
use solana_sdk::signature::{Keypair, Signer};
use solana_sdk::transaction::{Transaction, TransactionError};

pub const T0: i64 = 1_765_000_000;
pub const GENESIS: [u8; 32] = [9u8; 32];
pub const NO_HASH: [u8; 32] = [0u8; 32];

pub fn program_id() -> Pubkey {
    channels::ID
}

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], &program_id()).0
}

pub fn room_pda(market: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[ROOM_SEED, market.as_ref()], &program_id()).0
}

pub fn fc_pda(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[FORECASTER_SEED, authority.as_ref()], &program_id()).0
}

pub fn fr_pda(room: &Pubkey, fc: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[FORECASTER_ROOM_SEED, room.as_ref(), fc.as_ref()],
        &program_id(),
    )
    .0
}

pub fn event_authority() -> Pubkey {
    Pubkey::find_program_address(&[b"__event_authority"], &program_id()).0
}

/// Anchor error number for a program error.
pub fn code(e: ChannelsError) -> u32 {
    match anchor_lang::error::Error::from(e) {
        anchor_lang::error::Error::AnchorError(a) => a.error_code_number,
        anchor_lang::error::Error::ProgramError(_) => u32::MAX,
    }
}

pub fn custom_code(res: &TransactionResult) -> Option<u32> {
    match res {
        Err(f) => match &f.err {
            TransactionError::InstructionError(_, InstructionError::Custom(c)) => Some(*c),
            _ => None,
        },
        Ok(_) => None,
    }
}

#[track_caller]
pub fn assert_err(res: TransactionResult, e: ChannelsError) {
    let want = code(e);
    match &res {
        Ok(_) => panic!("expected {e:?} ({want}), transaction succeeded"),
        Err(f) => assert_eq!(
            custom_code(&res),
            Some(want),
            "expected {e:?}, got {:?}\n{:#?}",
            f.err,
            f.meta.logs
        ),
    }
}

#[track_caller]
pub fn assert_ok(res: TransactionResult) {
    if let Err(f) = res {
        panic!("transaction failed: {:?}\n{:#?}", f.err, f.meta.logs);
    }
}

pub struct Env {
    pub svm: LiteSVM,
    pub upgrade: Keypair,
    pub admin: Keypair,
    pub keeper: Keypair,
    pub resolver: Keypair,
    pub relayer: Keypair,
}

impl Env {
    /// Deployed and funded, not yet initialized.
    pub fn bare() -> Self {
        let mut svm = LiteSVM::new();
        let upgrade = Keypair::new();
        deploy(&mut svm, &upgrade.pubkey());
        let env = Self {
            svm,
            upgrade,
            admin: Keypair::new(),
            keeper: Keypair::new(),
            resolver: Keypair::new(),
            relayer: Keypair::new(),
        };
        let mut env = env;
        for k in [
            env.upgrade.pubkey(),
            env.admin.pubkey(),
            env.keeper.pubkey(),
            env.resolver.pubkey(),
            env.relayer.pubkey(),
        ] {
            env.svm.airdrop(&k, 100_000_000_000).expect("airdrop");
        }
        env.set_time(T0 - 3_600);
        env
    }

    /// Deployed and initialized with default numbers.
    pub fn new() -> Self {
        let mut env = Self::bare();
        let res = env.initialize_with(&env.upgrade.insecure_clone());
        assert_ok(res);
        env
    }

    pub fn initialize_with(&mut self, signer: &Keypair) -> TransactionResult {
        let (program_data, _) =
            Pubkey::find_program_address(&[program_id().as_ref()], &bpf_loader_upgradeable::id());
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::Initialize {
                config: config_pda(),
                authority: signer.pubkey(),
                program: program_id(),
                program_data,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
            data: ix::Initialize {
                admin: self.admin.pubkey(),
                keeper: self.keeper.pubkey(),
                resolver: self.resolver.pubkey(),
                relayer: self.relayer.pubkey(),
                genesis_hash: GENESIS,
            }
            .data(),
        };
        self.send(&[i], &[signer])
    }

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn set_time(&mut self, t: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = t;
        self.svm.set_sysvar(&c);
    }

    pub fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> TransactionResult {
        self.svm.expire_blockhash();
        let payer = signers[0].pubkey();
        let tx = Transaction::new_signed_with_payer(
            ixs,
            Some(&payer),
            signers,
            self.svm.latest_blockhash(),
        );
        self.svm.send_transaction(tx)
    }

    pub fn fund(&mut self, k: &Pubkey) {
        self.svm.airdrop(k, 10_000_000_000).expect("airdrop");
    }

    pub fn load<T: AccountDeserialize>(&self, key: &Pubkey) -> T {
        let a = self.svm.get_account(key).expect("account exists");
        T::try_deserialize(&mut a.data.as_slice()).expect("deserializes")
    }

    pub fn exists(&self, key: &Pubkey) -> bool {
        self.svm.get_account(key).is_some_and(|a| a.lamports > 0)
    }

    pub fn lamports(&self, key: &Pubkey) -> u64 {
        self.svm.get_account(key).map_or(0, |a| a.lamports)
    }

    pub fn config(&self) -> Config {
        self.load(&config_pda())
    }

    // ---- admin ----

    pub fn set_config(&mut self, signer: &Keypair, params: ConfigParams) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::AdminOnly {
                config: config_pda(),
                admin: signer.pubkey(),
            }
            .to_account_metas(None),
            data: ix::SetConfig { params }.data(),
        };
        self.send(&[i], &[signer])
    }

    pub fn params(&self) -> ConfigParams {
        ConfigParams::defaults(
            self.admin.pubkey(),
            self.keeper.pubkey(),
            self.resolver.pubkey(),
            self.relayer.pubkey(),
        )
    }

    pub fn set_pause(&mut self, signer: &Keypair, posts: bool, rooms: bool) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::AdminOnly {
                config: config_pda(),
                admin: signer.pubkey(),
            }
            .to_account_metas(None),
            data: ix::SetPause { posts, rooms }.data(),
        };
        self.send(&[i], &[signer])
    }

    pub fn register_house_with(
        &mut self,
        signer: &Keypair,
        authority: &Pubkey,
        name: &str,
    ) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::RegisterHouse {
                config: config_pda(),
                forecaster: fc_pda(authority),
                admin: signer.pubkey(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
            data: ix::RegisterHouse {
                authority: *authority,
                name: name.to_string(),
            }
            .data(),
        };
        self.send(&[i], &[signer])
    }

    /// A funded house key, registered.
    pub fn house(&mut self, name: &str) -> Keypair {
        let k = Keypair::new();
        self.fund(&k.pubkey());
        let admin = self.admin.insecure_clone();
        assert_ok(self.register_house_with(&admin, &k.pubkey(), name));
        k
    }

    // ---- rooms ----

    pub fn args(market: Pubkey, open_ts: i64, close_ts: i64, first_m: u16) -> CreateRoomArgs {
        CreateRoomArgs {
            world_market: market,
            kind: 0,
            price_source: 1,
            open_ts,
            close_ts,
            mainnet_slot: 42,
            first_m,
            source_ref: "BTC/USD".to_string(),
        }
    }

    pub fn create_room_with(
        &mut self,
        signer: &Keypair,
        args: CreateRoomArgs,
    ) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::CreateRoom {
                config: config_pda(),
                room: room_pda(&args.world_market),
                keeper: signer.pubkey(),
                system_program: system_program::ID,
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::CreateRoom { args }.data(),
        };
        self.send(&[i], &[signer])
    }

    /// Room open at `open_ts`, closing an hour later (lock 45 min after open), `m` = 50%.
    pub fn room_at(&mut self, open_ts: i64) -> Pubkey {
        let market = Pubkey::new_unique();
        let keeper = self.keeper.insecure_clone();
        assert_ok(
            self.create_room_with(&keeper, Self::args(market, open_ts, open_ts + 3_600, 5_000)),
        );
        room_pda(&market)
    }

    pub fn room(&self, room: &Pubkey) -> Room {
        self.load(room)
    }

    pub fn update_price_with(
        &mut self,
        signer: &Keypair,
        room: &Pubkey,
        m: u16,
    ) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::UpdatePrice {
                config: config_pda(),
                room: *room,
                keeper: signer.pubkey(),
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::UpdatePrice {
                m_bps: m,
                source_hash: NO_HASH,
            }
            .data(),
        };
        self.send(&[i], &[signer])
    }

    pub fn tick(&mut self, room: &Pubkey, m: u16) -> TransactionResult {
        let keeper = self.keeper.insecure_clone();
        self.update_price_with(&keeper, room, m)
    }

    pub fn enroll(&mut self, house: &Keypair, room: &Pubkey) -> TransactionResult {
        let fc = fc_pda(&house.pubkey());
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::Enroll {
                config: config_pda(),
                room: *room,
                forecaster: fc,
                forecaster_room: fr_pda(room, &fc),
                authority: house.pubkey(),
                system_program: system_program::ID,
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::Enroll {}.data(),
        };
        self.send(&[i], &[house])
    }

    pub fn post(
        &mut self,
        house: &Keypair,
        room: &Pubkey,
        p: u16,
        claim: &str,
    ) -> TransactionResult {
        let fc = fc_pda(&house.pubkey());
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::Post {
                config: config_pda(),
                room: *room,
                forecaster: fc,
                forecaster_room: fr_pda(room, &fc),
                authority: house.pubkey(),
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::Post {
                p_bps: p,
                claim: claim.to_string(),
            }
            .data(),
        };
        self.send(&[i], &[house])
    }

    pub fn post_signed_ix(&self, relayer: &Pubkey, room: &Pubkey, call: SignedCall) -> Instruction {
        let fc = fc_pda(&call.authority);
        Instruction {
            program_id: program_id(),
            accounts: acc::PostSigned {
                config: config_pda(),
                relayer: *relayer,
                room: *room,
                forecaster: fc,
                forecaster_room: fr_pda(room, &fc),
                instructions: anchor_lang::solana_program::sysvar::instructions::ID,
                system_program: system_program::ID,
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::PostSigned { call }.data(),
        }
    }

    pub fn finalize(&mut self, room: &Pubkey) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::FinalizeRoom { room: *room }.to_account_metas(None),
            data: ix::FinalizeRoom {}.data(),
        };
        let keeper = self.keeper.insecure_clone();
        self.send(&[i], &[&keeper])
    }

    pub fn resolve_with(
        &mut self,
        signer: &Keypair,
        room: &Pubkey,
        outcome: u16,
    ) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::Resolve {
                config: config_pda(),
                room: *room,
                resolver: signer.pubkey(),
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::Resolve {
                outcome_bps: outcome,
                mainnet_slot: 7,
                snapshot_hash: [1u8; 32],
            }
            .data(),
        };
        self.send(&[i], &[signer])
    }

    pub fn resolve(&mut self, room: &Pubkey, outcome: u16) -> TransactionResult {
        let resolver = self.resolver.insecure_clone();
        self.resolve_with(&resolver, room, outcome)
    }

    pub fn void_with(&mut self, signer: &Keypair, room: &Pubkey, reason: u8) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::VoidRoom {
                config: config_pda(),
                room: *room,
                admin: signer.pubkey(),
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::VoidRoom { reason }.data(),
        };
        self.send(&[i], &[signer])
    }

    pub fn score(&mut self, room: &Pubkey, authority: &Pubkey) -> TransactionResult {
        let fc = fc_pda(authority);
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::Score {
                room: *room,
                forecaster: fc,
                forecaster_room: fr_pda(room, &fc),
                event_authority: event_authority(),
                program: program_id(),
            }
            .to_account_metas(None),
            data: ix::Score {}.data(),
        };
        let keeper = self.keeper.insecure_clone();
        self.send(&[i], &[&keeper])
    }

    pub fn close_fr(
        &mut self,
        room: &Pubkey,
        authority: &Pubkey,
        payer: &Pubkey,
    ) -> TransactionResult {
        let fr = fr_pda(room, &fc_pda(authority));
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::CloseForecasterRoom {
                room: *room,
                forecaster_room: fr,
                payer: *payer,
            }
            .to_account_metas(None),
            data: ix::CloseForecasterRoom {}.data(),
        };
        let keeper = self.keeper.insecure_clone();
        self.send(&[i], &[&keeper])
    }

    pub fn close_room(&mut self, room: &Pubkey, payer: &Pubkey) -> TransactionResult {
        let i = Instruction {
            program_id: program_id(),
            accounts: acc::CloseRoom {
                room: *room,
                payer: *payer,
            }
            .to_account_metas(None),
            data: ix::CloseRoom {}.data(),
        };
        let resolver = self.resolver.insecure_clone();
        self.send(&[i], &[&resolver])
    }

    pub fn fr(&self, room: &Pubkey, authority: &Pubkey) -> ForecasterRoom {
        self.load(&fr_pda(room, &fc_pda(authority)))
    }

    pub fn forecaster(&self, authority: &Pubkey) -> Forecaster {
        self.load(&fc_pda(authority))
    }
}

/// Upgradeable deploy: program data first so litesvm can load the program account.
fn deploy(svm: &mut LiteSVM, authority: &Pubkey) {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/deploy/channels.so"
    );
    let elf =
        std::fs::read(path).expect("target/deploy/channels.so missing: run `anchor build` first");
    let (program_data, _) =
        Pubkey::find_program_address(&[program_id().as_ref()], &bpf_loader_upgradeable::id());

    let mut data = bincode::serialize(&UpgradeableLoaderState::ProgramData {
        slot: 0,
        upgrade_authority_address: Some(*authority),
    })
    .expect("serialize program data");
    data.resize(UpgradeableLoaderState::size_of_programdata_metadata(), 0);
    data.extend_from_slice(&elf);
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(
        program_data,
        Account {
            lamports,
            data,
            owner: bpf_loader_upgradeable::id(),
            executable: false,
            rent_epoch: 0,
        },
    )
    .expect("program data");

    let data = bincode::serialize(&UpgradeableLoaderState::Program {
        programdata_address: program_data,
    })
    .expect("serialize program");
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(
        program_id(),
        Account {
            lamports,
            data,
            owner: bpf_loader_upgradeable::id(),
            executable: true,
            rent_epoch: 0,
        },
    )
    .expect("program");
}

/// What a wallet signs, with every field overridable for the negative tests.
pub struct Call {
    pub genesis: [u8; 32],
    pub program: Pubkey,
    pub room: Pubkey,
    pub p_bps: u16,
    pub claim: String,
    pub nonce: u64,
    pub expiry: i64,
}

impl Call {
    pub fn new(room: Pubkey, p_bps: u16, nonce: u64, expiry: i64) -> Self {
        Self {
            genesis: GENESIS,
            program: program_id(),
            room,
            p_bps,
            claim: "Lineup out early.".into(),
            nonce,
            expiry,
        }
    }

    pub fn message(&self) -> Vec<u8> {
        let claim_hash = anchor_lang::solana_program::hash::hash(self.claim.as_bytes()).to_bytes();
        channels::message::build(
            &self.genesis,
            &self.program,
            &self.room,
            self.p_bps,
            &claim_hash,
            self.nonce,
            self.expiry,
        )
    }

    pub fn args(&self, authority: Pubkey) -> SignedCall {
        SignedCall {
            authority,
            p_bps: self.p_bps,
            claim: self.claim.clone(),
            nonce: self.nonce,
            expiry: self.expiry,
        }
    }
}

#[allow(deprecated)]
pub fn ed25519_ix(signer: &Keypair, msg: &[u8]) -> Instruction {
    let dalek = ed25519_dalek::Keypair::from_bytes(&signer.to_bytes()).expect("dalek keypair");
    solana_sdk::ed25519_instruction::new_ed25519_instruction(&dalek, msg)
}

impl Env {
    /// Relayer submits `call` signed by `user` (Ed25519 verify, then `post_signed`).
    pub fn post_signed(&mut self, user: &Keypair, call: &Call) -> TransactionResult {
        let relayer = self.relayer.insecure_clone();
        let verify = ed25519_ix(user, &call.message());
        let post = self.post_signed_ix(&relayer.pubkey(), &call.room, call.args(user.pubkey()));
        self.send(&[verify, post], &[&relayer])
    }
}
