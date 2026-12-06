CREATE TABLE "bot_state" (
	"name" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tg_alerts" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tg_alerts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"room" text NOT NULL,
	"ts" bigint NOT NULL,
	"gap_bps" integer NOT NULL,
	"threshold_bps" integer NOT NULL,
	"chats" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tg_subs" (
	"chat_id" bigint PRIMARY KEY NOT NULL,
	"daily" boolean DEFAULT true NOT NULL,
	"alerts" boolean DEFAULT false NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "tg_alerts_ts" ON "tg_alerts" USING btree ("ts");--> statement-breakpoint
CREATE INDEX "tg_alerts_room" ON "tg_alerts" USING btree ("room");