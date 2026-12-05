CREATE TABLE "cursor" (
	"name" text PRIMARY KEY NOT NULL,
	"signature" text NOT NULL,
	"slot" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "forecaster_rooms" (
	"room" text NOT NULL,
	"forecaster" text NOT NULL,
	"joined_ts" bigint NOT NULL,
	"late" boolean DEFAULT false NOT NULL,
	"posted" boolean DEFAULT false NOT NULL,
	"post_count" integer DEFAULT 0 NOT NULL,
	"last_q" integer,
	"s" bigint,
	"right" boolean,
	"d1" bigint,
	"d2" bigint,
	"t" bigint,
	"scored" boolean DEFAULT false NOT NULL,
	"e_room" double precision,
	CONSTRAINT "forecaster_rooms_room_forecaster_pk" PRIMARY KEY("room","forecaster")
);
--> statement-breakpoint
CREATE TABLE "forecasters" (
	"address" text PRIMARY KEY NOT NULL,
	"authority" text NOT NULL,
	"kind" text NOT NULL,
	"name" text,
	"rooms" integer DEFAULT 0 NOT NULL,
	"rooms_posted" integer DEFAULT 0 NOT NULL,
	"rooms_right" integer DEFAULT 0 NOT NULL,
	"posts" integer DEFAULT 0 NOT NULL,
	"score_sum" bigint DEFAULT 0 NOT NULL,
	"first_seen" bigint NOT NULL,
	"outside" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"tx" text NOT NULL,
	"ix" integer NOT NULL,
	"room" text NOT NULL,
	"forecaster" text NOT NULL,
	"authority" text NOT NULL,
	"kind" text NOT NULL,
	"via" text NOT NULL,
	"ts" bigint NOT NULL,
	"post_index" integer NOT NULL,
	"p_raw" integer NOT NULL,
	"q_bps" integer NOT NULL,
	"q_prev" integer NOT NULL,
	"m_bps" integer NOT NULL,
	"m_ts" bigint NOT NULL,
	"claim" text NOT NULL,
	"nonce" text NOT NULL,
	CONSTRAINT "posts_tx_ix_pk" PRIMARY KEY("tx","ix")
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"source_hash" text PRIMARY KEY NOT NULL,
	"room" text NOT NULL,
	"fetched_at" bigint,
	"source" text,
	"raw" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"address" text PRIMARY KEY NOT NULL,
	"world_market" text NOT NULL,
	"kind" text NOT NULL,
	"price_source" text NOT NULL,
	"source_ref" text NOT NULL,
	"status" text NOT NULL,
	"open_ts" bigint NOT NULL,
	"lock_ts" bigint NOT NULL,
	"close_ts" bigint NOT NULL,
	"first_m" integer NOT NULL,
	"last_m" integer NOT NULL,
	"last_m_ts" bigint NOT NULL,
	"outcome_bps" integer,
	"resolved_slot" bigint,
	"resolved_ts" bigint,
	"snapshot_hash" text,
	"voided" boolean DEFAULT false NOT NULL,
	"title" text,
	"image_url" text,
	"event_ticker" text,
	"category" text,
	"created_slot" bigint NOT NULL,
	"created_tx" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ticks" (
	"room" text NOT NULL,
	"ts" bigint NOT NULL,
	"m_bps" integer NOT NULL,
	"source_hash" text NOT NULL,
	"tx" text NOT NULL,
	CONSTRAINT "ticks_room_ts_pk" PRIMARY KEY("room","ts")
);
--> statement-breakpoint
CREATE TABLE "world_snapshots" (
	"snapshot_hash" text PRIMARY KEY NOT NULL,
	"room" text NOT NULL,
	"world_market" text NOT NULL,
	"slot" bigint,
	"raw" "bytea",
	"resolve_tx" jsonb
);
--> statement-breakpoint
CREATE INDEX "fr_forecaster" ON "forecaster_rooms" USING btree ("forecaster");--> statement-breakpoint
CREATE INDEX "posts_room_ts" ON "posts" USING btree ("room","ts");--> statement-breakpoint
CREATE INDEX "rooms_status_lock" ON "rooms" USING btree ("status","lock_ts");