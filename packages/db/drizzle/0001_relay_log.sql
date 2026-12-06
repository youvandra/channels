CREATE TABLE "relay_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "relay_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"authority_hash" text NOT NULL,
	"room" text NOT NULL,
	"ts" bigint NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"fee_lamports" integer DEFAULT 0 NOT NULL,
	"ip_hash" text NOT NULL,
	"signature" text
);
--> statement-breakpoint
CREATE INDEX "relay_authority_ts" ON "relay_log" USING btree ("authority_hash","ts");--> statement-breakpoint
CREATE INDEX "relay_ip_ts" ON "relay_log" USING btree ("ip_hash","ts");