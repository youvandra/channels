// The two Telegram Bot API calls the bot needs, over plain fetch. Plain text only (no parse_mode),
// so titles never need escaping. The token never leaves this module and is never logged.

export type Update = { update_id: number; message?: { chat: { id: number }; text?: string } };

export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    description: string,
  ) {
    super(`${method} ${code}: ${description}`);
  }
  /** The chat blocked the bot, left, or no longer exists: stop sending to it. */
  get gone(): boolean {
    return this.code === 403 || (this.code === 400 && /chat not found/i.test(this.message));
  }
}

export class Telegram {
  constructor(private readonly token: string) {}

  private async call<T>(method: string, body: Record<string, unknown>, timeoutMs: number): Promise<T> {
    const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    if (!json.ok) throw new TelegramError(method, res.status, json.description ?? "no description");
    return json.result as T;
  }

  /** Long poll: waits up to `timeoutS` for new messages after `offset`. */
  updates(offset: number, timeoutS: number): Promise<Update[]> {
    return this.call(
      "getUpdates",
      { offset, timeout: timeoutS, allowed_updates: ["message"] },
      (timeoutS + 10) * 1000,
    );
  }

  async send(chatId: number, text: string): Promise<void> {
    await this.call(
      "sendMessage",
      { chat_id: chatId, text, link_preview_options: { is_disabled: true } },
      15_000,
    );
  }
}
