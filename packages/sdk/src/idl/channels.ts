/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/channels.json`.
 */
export type Channels = {
  address: "2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD";
  metadata: {
    name: "channels";
    version: "0.1.0";
    spec: "0.1.0";
    description: "Every call on a live World market, scored on chain against the price at the moment it was made.";
  };
  instructions: [
    {
      name: "closeForecasterRoom";
      discriminator: [122, 224, 94, 228, 204, 251, 220, 203];
      accounts: [
        {
          name: "room";
          docs: [
            "once every call is scored anyone can close the room, and scored calls must still",
            "return their rent.",
          ];
          writable: true;
          relations: ["forecasterRoom"];
        },
        {
          name: "forecasterRoom";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 114];
              },
              {
                kind: "account";
                path: "room";
              },
              {
                kind: "account";
                path: "forecaster_room.forecaster";
                account: "forecasterRoom";
              },
            ];
          };
        },
        {
          name: "payer";
          writable: true;
          relations: ["forecasterRoom"];
        },
      ];
      args: [];
    },
    {
      name: "closeRoom";
      discriminator: [152, 197, 88, 192, 98, 197, 51, 211];
      accounts: [
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "payer";
          writable: true;
          relations: ["room"];
        },
      ];
      args: [];
    },
    {
      name: "createRoom";
      discriminator: [130, 166, 32, 2, 247, 120, 178, 53];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "arg";
                path: "args.world_market";
              },
            ];
          };
        },
        {
          name: "keeper";
          writable: true;
          signer: true;
          relations: ["config"];
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [
        {
          name: "args";
          type: {
            defined: {
              name: "createRoomArgs";
            };
          };
        },
      ];
    },
    {
      name: "enroll";
      discriminator: [58, 12, 36, 3, 142, 28, 1, 43];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "forecaster";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 99];
              },
              {
                kind: "account";
                path: "authority";
              },
            ];
          };
        },
        {
          name: "forecasterRoom";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 114];
              },
              {
                kind: "account";
                path: "room";
              },
              {
                kind: "account";
                path: "forecaster";
              },
            ];
          };
        },
        {
          name: "authority";
          writable: true;
          signer: true;
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [];
    },
    {
      name: "finalizeRoom";
      discriminator: [138, 6, 78, 73, 213, 216, 51, 199];
      accounts: [
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
      ];
      args: [];
    },
    {
      name: "initialize";
      discriminator: [175, 175, 109, 31, 13, 152, 155, 237];
      accounts: [
        {
          name: "config";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "authority";
          writable: true;
          signer: true;
        },
        {
          name: "program";
          address: "2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD";
        },
        {
          name: "programData";
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "admin";
          type: "pubkey";
        },
        {
          name: "keeper";
          type: "pubkey";
        },
        {
          name: "resolver";
          type: "pubkey";
        },
        {
          name: "relayer";
          type: "pubkey";
        },
        {
          name: "genesisHash";
          type: {
            array: ["u8", 32];
          };
        },
      ];
    },
    {
      name: "post";
      discriminator: [223, 96, 234, 236, 158, 106, 145, 94];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "room";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "forecaster";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 99];
              },
              {
                kind: "account";
                path: "authority";
              },
            ];
          };
        },
        {
          name: "forecasterRoom";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 114];
              },
              {
                kind: "account";
                path: "room";
              },
              {
                kind: "account";
                path: "forecaster";
              },
            ];
          };
        },
        {
          name: "authority";
          signer: true;
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [
        {
          name: "pBps";
          type: "u16";
        },
        {
          name: "claim";
          type: "string";
        },
      ];
    },
    {
      name: "postSigned";
      discriminator: [238, 238, 136, 115, 24, 100, 190, 124];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "relayer";
          writable: true;
          signer: true;
          relations: ["config"];
        },
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "forecaster";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 99];
              },
              {
                kind: "arg";
                path: "call.authority";
              },
            ];
          };
        },
        {
          name: "forecasterRoom";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 114];
              },
              {
                kind: "account";
                path: "room";
              },
              {
                kind: "account";
                path: "forecaster";
              },
            ];
          };
        },
        {
          name: "instructions";
          address: "Sysvar1nstructions1111111111111111111111111";
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [
        {
          name: "call";
          type: {
            defined: {
              name: "signedCall";
            };
          };
        },
      ];
    },
    {
      name: "registerHouse";
      discriminator: [1, 116, 228, 20, 253, 53, 91, 219];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "forecaster";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 99];
              },
              {
                kind: "arg";
                path: "authority";
              },
            ];
          };
        },
        {
          name: "admin";
          writable: true;
          signer: true;
          relations: ["config"];
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "authority";
          type: "pubkey";
        },
        {
          name: "name";
          type: "string";
        },
      ];
    },
    {
      name: "resolve";
      discriminator: [246, 150, 236, 206, 108, 63, 58, 10];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "resolver";
          signer: true;
          relations: ["config"];
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [
        {
          name: "outcomeBps";
          type: "u16";
        },
        {
          name: "mainnetSlot";
          type: "u64";
        },
        {
          name: "snapshotHash";
          type: {
            array: ["u8", 32];
          };
        },
      ];
    },
    {
      name: "score";
      discriminator: [142, 67, 127, 112, 219, 69, 13, 225];
      accounts: [
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "forecaster";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 99];
              },
              {
                kind: "account";
                path: "forecaster.authority";
                account: "forecaster";
              },
            ];
          };
        },
        {
          name: "forecasterRoom";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [102, 114];
              },
              {
                kind: "account";
                path: "room";
              },
              {
                kind: "account";
                path: "forecaster";
              },
            ];
          };
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [];
    },
    {
      name: "setConfig";
      discriminator: [108, 158, 154, 175, 212, 98, 52, 66];
      accounts: [
        {
          name: "config";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "admin";
          signer: true;
          relations: ["config"];
        },
      ];
      args: [
        {
          name: "params";
          type: {
            defined: {
              name: "configParams";
            };
          };
        },
      ];
    },
    {
      name: "setPause";
      discriminator: [63, 32, 154, 2, 56, 103, 79, 45];
      accounts: [
        {
          name: "config";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "admin";
          signer: true;
          relations: ["config"];
        },
      ];
      args: [
        {
          name: "posts";
          type: "bool";
        },
        {
          name: "rooms";
          type: "bool";
        },
      ];
    },
    {
      name: "updatePrice";
      discriminator: [61, 34, 117, 155, 75, 34, 123, 208];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "keeper";
          signer: true;
          relations: ["config"];
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [
        {
          name: "mBps";
          type: "u16";
        },
        {
          name: "sourceHash";
          type: {
            array: ["u8", 32];
          };
        },
      ];
    },
    {
      name: "voidRoom";
      discriminator: [239, 131, 171, 185, 166, 114, 199, 101];
      accounts: [
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "room";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [114, 111, 111, 109];
              },
              {
                kind: "account";
                path: "room.world_market";
                account: "room";
              },
            ];
          };
        },
        {
          name: "admin";
          signer: true;
          relations: ["config"];
        },
        {
          name: "eventAuthority";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [95, 95, 101, 118, 101, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121];
              },
            ];
          };
        },
        {
          name: "program";
        },
      ];
      args: [
        {
          name: "reason";
          type: "u8";
        },
      ];
    },
  ];
  accounts: [
    {
      name: "config";
      discriminator: [155, 12, 170, 224, 30, 250, 204, 130];
    },
    {
      name: "forecaster";
      discriminator: [21, 51, 9, 187, 143, 112, 107, 40];
    },
    {
      name: "forecasterRoom";
      discriminator: [216, 157, 185, 223, 40, 160, 47, 116];
    },
    {
      name: "room";
      discriminator: [156, 199, 67, 27, 222, 23, 185, 94];
    },
  ];
  events: [
    {
      name: "enrollEvent";
      discriminator: [21, 94, 21, 232, 177, 83, 187, 47];
    },
    {
      name: "postEvent";
      discriminator: [202, 76, 109, 82, 10, 176, 42, 87];
    },
    {
      name: "priceEvent";
      discriminator: [31, 40, 141, 125, 132, 253, 225, 229];
    },
    {
      name: "resolveEvent";
      discriminator: [11, 133, 150, 70, 188, 29, 100, 64];
    },
    {
      name: "roomCreated";
      discriminator: [9, 177, 128, 166, 26, 19, 14, 243];
    },
    {
      name: "scoreEvent";
      discriminator: [28, 230, 117, 176, 229, 36, 231, 61];
    },
  ];
  errors: [
    {
      code: 6000;
      name: "notUpgradeAuthority";
      msg: "Only the program's upgrade key can set it up.";
    },
    {
      code: 6001;
      name: "notAdmin";
      msg: "Only the admin key can do that.";
    },
    {
      code: 6002;
      name: "notKeeper";
      msg: "Only the price keeper can do that.";
    },
    {
      code: 6003;
      name: "notResolver";
      msg: "Only the resolver can do that.";
    },
    {
      code: 6004;
      name: "notRelayer";
      msg: "Only the relayer can submit signed calls.";
    },
    {
      code: 6005;
      name: "notHouse";
      msg: "Only house forecasters can enroll.";
    },
    {
      code: 6006;
      name: "badConfig";
      msg: "Those settings are out of range.";
    },
    {
      code: 6007;
      name: "paused";
      msg: "Calls are paused for a moment. Try again soon.";
    },
    {
      code: 6008;
      name: "nameTooLong";
      msg: "The name is longer than 24 bytes.";
    },
    {
      code: 6009;
      name: "openInPast";
      msg: "The room cannot open in the past.";
    },
    {
      code: 6010;
      name: "windowTooLong";
      msg: "That market closes too far out.";
    },
    {
      code: 6011;
      name: "windowTooShort";
      msg: "That market closes too soon to score.";
    },
    {
      code: 6012;
      name: "priceOutOfRange";
      msg: "The price is out of range.";
    },
    {
      code: 6013;
      name: "roomNotOpen";
      msg: "This room is not open.";
    },
    {
      code: 6014;
      name: "roomLocked";
      msg: "This room is locked for the final stretch.";
    },
    {
      code: 6015;
      name: "tickTooSoon";
      msg: "A price tick arrived too soon after the last one.";
    },
    {
      code: 6016;
      name: "enrollClosed";
      msg: "Enrollment for this room has closed.";
    },
    {
      code: 6017;
      name: "outsideWindow";
      msg: "Calls open when the room opens and stop at the lock.";
    },
    {
      code: 6018;
      name: "stalePrice";
      msg: "The market price is out of date. Try again in a minute.";
    },
    {
      code: 6019;
      name: "tooSoon";
      msg: "One call per room every 10 minutes.";
    },
    {
      code: 6020;
      name: "badProbability";
      msg: "Your call must be between 0% and 100%.";
    },
    {
      code: 6021;
      name: "claimTooLong";
      msg: "Keep the reason to 140 bytes.";
    },
    {
      code: 6022;
      name: "badSignature";
      msg: "The signature does not match this call.";
    },
    {
      code: 6023;
      name: "expired";
      msg: "This signed call has expired. Sign it again.";
    },
    {
      code: 6024;
      name: "replay";
      msg: "This signed call was already used.";
    },
    {
      code: 6025;
      name: "notLocked";
      msg: "The room has not reached its lock yet.";
    },
    {
      code: 6026;
      name: "notClosed";
      msg: "The room must be closed first.";
    },
    {
      code: 6027;
      name: "voidTooEarly";
      msg: "A room can be voided only 6 hours after close.";
    },
    {
      code: 6028;
      name: "notResolved";
      msg: "The room has no outcome yet.";
    },
    {
      code: 6029;
      name: "alreadyScored";
      msg: "This call is already scored.";
    },
    {
      code: 6030;
      name: "notScored";
      msg: "Score this call before closing it.";
    },
    {
      code: 6031;
      name: "openForecasters";
      msg: "Some calls in this room are not scored yet.";
    },
    {
      code: 6032;
      name: "mathOverflow";
      msg: "A number ran out of range. Nothing changed.";
    },
    {
      code: 6033;
      name: "houseKey";
      msg: "House forecasters post with their own key.";
    },
  ];
  types: [
    {
      name: "config";
      type: {
        kind: "struct";
        fields: [
          {
            name: "admin";
            type: "pubkey";
          },
          {
            name: "keeper";
            type: "pubkey";
          },
          {
            name: "resolver";
            type: "pubkey";
          },
          {
            name: "relayer";
            type: "pubkey";
          },
          {
            name: "genesisHash";
            type: {
              array: ["u8", 32];
            };
          },
          {
            name: "pausedPosts";
            type: "bool";
          },
          {
            name: "pausedRooms";
            type: "bool";
          },
          {
            name: "minIntervalS";
            type: "u32";
          },
          {
            name: "maxStaleS";
            type: "u32";
          },
          {
            name: "tickMinS";
            type: "u32";
          },
          {
            name: "qMinBps";
            type: "u16";
          },
          {
            name: "qMaxBps";
            type: "u16";
          },
          {
            name: "mMinBps";
            type: "u16";
          },
          {
            name: "mMaxBps";
            type: "u16";
          },
          {
            name: "lockMinS";
            type: "u32";
          },
          {
            name: "lockFracBps";
            type: "u16";
          },
          {
            name: "enrollFracBps";
            type: "u16";
          },
          {
            name: "voidAfterS";
            type: "u32";
          },
          {
            name: "maxWindowS";
            type: "u32";
          },
          {
            name: "sigMaxTtlS";
            type: "u32";
          },
          {
            name: "bump";
            type: "u8";
          },
        ];
      };
    },
    {
      name: "configParams";
      docs: ["Every number `set_config` may change. Keys included; `genesis_hash` stays fixed."];
      type: {
        kind: "struct";
        fields: [
          {
            name: "admin";
            type: "pubkey";
          },
          {
            name: "keeper";
            type: "pubkey";
          },
          {
            name: "resolver";
            type: "pubkey";
          },
          {
            name: "relayer";
            type: "pubkey";
          },
          {
            name: "minIntervalS";
            type: "u32";
          },
          {
            name: "maxStaleS";
            type: "u32";
          },
          {
            name: "tickMinS";
            type: "u32";
          },
          {
            name: "qMinBps";
            type: "u16";
          },
          {
            name: "qMaxBps";
            type: "u16";
          },
          {
            name: "mMinBps";
            type: "u16";
          },
          {
            name: "mMaxBps";
            type: "u16";
          },
          {
            name: "lockMinS";
            type: "u32";
          },
          {
            name: "lockFracBps";
            type: "u16";
          },
          {
            name: "enrollFracBps";
            type: "u16";
          },
          {
            name: "voidAfterS";
            type: "u32";
          },
          {
            name: "maxWindowS";
            type: "u32";
          },
          {
            name: "sigMaxTtlS";
            type: "u32";
          },
        ];
      };
    },
    {
      name: "createRoomArgs";
      type: {
        kind: "struct";
        fields: [
          {
            name: "worldMarket";
            type: "pubkey";
          },
          {
            name: "kind";
            type: "u8";
          },
          {
            name: "priceSource";
            type: "u8";
          },
          {
            name: "openTs";
            type: "i64";
          },
          {
            name: "closeTs";
            type: "i64";
          },
          {
            name: "mainnetSlot";
            type: "u64";
          },
          {
            name: "firstM";
            type: "u16";
          },
          {
            name: "sourceRef";
            type: "string";
          },
        ];
      };
    },
    {
      name: "enrollEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "forecaster";
            type: "pubkey";
          },
          {
            name: "ts";
            type: "i64";
          },
          {
            name: "late";
            type: "bool";
          },
        ];
      };
    },
    {
      name: "forecaster";
      type: {
        kind: "struct";
        fields: [
          {
            name: "authority";
            type: "pubkey";
          },
          {
            name: "kind";
            type: "u8";
          },
          {
            name: "name";
            type: {
              array: ["u8", 24];
            };
          },
          {
            name: "lastNonce";
            type: "u64";
          },
          {
            name: "rooms";
            type: "u32";
          },
          {
            name: "roomsPosted";
            type: "u32";
          },
          {
            name: "roomsRight";
            type: "u32";
          },
          {
            name: "posts";
            type: "u32";
          },
          {
            name: "scoreSum";
            type: "i64";
          },
          {
            name: "createdTs";
            type: "i64";
          },
          {
            name: "bump";
            type: "u8";
          },
        ];
      };
    },
    {
      name: "forecasterRoom";
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "forecaster";
            type: "pubkey";
          },
          {
            name: "joinedTs";
            type: "i64";
          },
          {
            name: "late";
            type: "bool";
          },
          {
            name: "posted";
            type: "bool";
          },
          {
            name: "q";
            type: "u16";
          },
          {
            name: "lastPostTs";
            type: "i64";
          },
          {
            name: "segTs";
            type: "i64";
          },
          {
            name: "segC1";
            type: "u64";
          },
          {
            name: "segC2";
            type: "u64";
          },
          {
            name: "d1";
            type: "i64";
          },
          {
            name: "d2";
            type: "i64";
          },
          {
            name: "postCount";
            type: "u32";
          },
          {
            name: "s";
            type: "i64";
          },
          {
            name: "scored";
            type: "bool";
          },
          {
            name: "payer";
            type: "pubkey";
          },
          {
            name: "bump";
            type: "u8";
          },
        ];
      };
    },
    {
      name: "postEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "forecaster";
            type: "pubkey";
          },
          {
            name: "authority";
            type: "pubkey";
          },
          {
            name: "kind";
            type: "u8";
          },
          {
            name: "via";
            type: "u8";
          },
          {
            name: "ts";
            type: "i64";
          },
          {
            name: "postIndex";
            type: "u32";
          },
          {
            name: "pRaw";
            type: "u16";
          },
          {
            name: "q";
            type: "u16";
          },
          {
            name: "qPrev";
            type: "u16";
          },
          {
            name: "m";
            type: "u16";
          },
          {
            name: "mTs";
            type: "i64";
          },
          {
            name: "claim";
            type: "string";
          },
          {
            name: "claimHash";
            type: {
              array: ["u8", 32];
            };
          },
          {
            name: "nonce";
            type: "u64";
          },
        ];
      };
    },
    {
      name: "priceEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "ts";
            type: "i64";
          },
          {
            name: "m";
            type: "u16";
          },
          {
            name: "prevM";
            type: "u16";
          },
          {
            name: "sourceHash";
            type: {
              array: ["u8", 32];
            };
          },
        ];
      };
    },
    {
      name: "resolveEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "ts";
            type: "i64";
          },
          {
            name: "voided";
            type: "bool";
          },
          {
            name: "outcomeBps";
            type: "u16";
          },
          {
            name: "mainnetSlot";
            type: "u64";
          },
          {
            name: "snapshotHash";
            type: {
              array: ["u8", 32];
            };
          },
          {
            name: "reason";
            type: "u8";
          },
        ];
      };
    },
    {
      name: "room";
      type: {
        kind: "struct";
        fields: [
          {
            name: "worldMarket";
            type: "pubkey";
          },
          {
            name: "kind";
            type: "u8";
          },
          {
            name: "priceSource";
            type: "u8";
          },
          {
            name: "status";
            type: "u8";
          },
          {
            name: "openTs";
            type: "i64";
          },
          {
            name: "lockTs";
            type: "i64";
          },
          {
            name: "closeTs";
            type: "i64";
          },
          {
            name: "createdSlot";
            type: "u64";
          },
          {
            name: "lastM";
            type: "u16";
          },
          {
            name: "lastMTs";
            type: "i64";
          },
          {
            name: "accTs";
            type: "i64";
          },
          {
            name: "c1";
            type: "u64";
          },
          {
            name: "c2";
            type: "u64";
          },
          {
            name: "outcomeBps";
            type: "u16";
          },
          {
            name: "resolvedSlot";
            type: "u64";
          },
          {
            name: "snapshotHash";
            type: {
              array: ["u8", 32];
            };
          },
          {
            name: "forecasters";
            type: "u32";
          },
          {
            name: "scored";
            type: "u32";
          },
          {
            name: "payer";
            type: "pubkey";
          },
          {
            name: "bump";
            type: "u8";
          },
        ];
      };
    },
    {
      name: "roomCreated";
      docs: ["Field order is the Borsh order in docs/spec/events.md."];
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "worldMarket";
            type: "pubkey";
          },
          {
            name: "kind";
            type: "u8";
          },
          {
            name: "priceSource";
            type: "u8";
          },
          {
            name: "openTs";
            type: "i64";
          },
          {
            name: "lockTs";
            type: "i64";
          },
          {
            name: "closeTs";
            type: "i64";
          },
          {
            name: "mainnetSlot";
            type: "u64";
          },
          {
            name: "firstM";
            type: "u16";
          },
          {
            name: "sourceRef";
            type: "string";
          },
        ];
      };
    },
    {
      name: "scoreEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "room";
            type: "pubkey";
          },
          {
            name: "forecaster";
            type: "pubkey";
          },
          {
            name: "s";
            type: "i64";
          },
          {
            name: "posted";
            type: "bool";
          },
          {
            name: "right";
            type: "bool";
          },
          {
            name: "d1";
            type: "i64";
          },
          {
            name: "d2";
            type: "i64";
          },
          {
            name: "t";
            type: "i64";
          },
          {
            name: "outcomeBps";
            type: "u16";
          },
        ];
      };
    },
    {
      name: "signedCall";
      type: {
        kind: "struct";
        fields: [
          {
            name: "authority";
            type: "pubkey";
          },
          {
            name: "pBps";
            type: "u16";
          },
          {
            name: "claim";
            type: "string";
          },
          {
            name: "nonce";
            type: "u64";
          },
          {
            name: "expiry";
            type: "i64";
          },
        ];
      };
    },
  ];
};
