// Every setting the bot reads. On the box these come from /etc/noyna/services.env.
import { join } from "node:path";
import { z } from "zod";

export const env = z
  .object({
    /** From BotFather. Without it the bot stays idle and says so once. */
    TELEGRAM_BOT_TOKEN: z.string().min(20).optional(),
    /** Links in messages point here (the box sets https://<HOST>). */
    SITE_URL: z.string().url().default("http://localhost:5173"),
    /** Pause file DATA_DIR/bot.paused stops alerts and daily results; commands still answer. */
    DATA_DIR: z.string().default(join(import.meta.dirname, "../../services/data")),
  })
  .parse(process.env);
