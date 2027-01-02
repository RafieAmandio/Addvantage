import { prisma } from "@/config/database.js";
import { env } from "@/config/env.js";
import { logger } from "@/config/logger.js";
import { BATCH_CURRENT } from "@tradevantage/shared/schema";

/** The short version of a batch email, for Telegram. */
export interface BatchChat {
  text: string;
  button?: { text: string; url: string };
  art?: string;
}

// Its own bot: TELEGRAM_BOT_TOKEN belongs to the admin bot, and only one program can listen to a bot.
const on = () => !!(env.BATCH_BOT_TOKEN && env.BATCH_BOT_USERNAME);
/** Where applicants connect Telegram. A bot can't write first, so they press Start once. */
export const batchBotUrl = () => (on() ? `https://t.me/${env.BATCH_BOT_USERNAME}?start=batch` : null);

async function call<T>(method: string, body: object, timeout = 10_000): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.BATCH_BOT_TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  const json = (await res.json()) as { ok: boolean; description?: string; result: T };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
}

/** Never throws: the email is what counts, this is next to it. */
export async function sendBatchChat(chatId: string | null | undefined, m: BatchChat): Promise<void> {
  if (!chatId || !on()) return;
  const reply_markup = m.button && { inline_keyboard: [[m.button]] };
  const text = { chat_id: chatId, parse_mode: "HTML", reply_markup };
  try {
    if (m.art) {
      const [method, key] = m.art.endsWith(".gif") ? ["sendAnimation", "animation"] : ["sendPhoto", "photo"];
      const sent = await call(method!, { ...text, [key!]: m.art, caption: m.text }).then(() => true, () => false);
      if (sent) return;
    }
    await call("sendMessage", { ...text, text: m.text });
  } catch (err) {
    // The error never holds the token: it is Telegram's own text or a timeout.
    logger.warn({ err: String(err) }, "batch: telegram message failed");
  }
}

export interface Update {
  update_id: number;
  message?: { chat: { id: number; type: string }; from?: { username?: string }; text?: string };
}

/**
 * Someone wrote to the bot. They are matched by their own Telegram username, which Telegram vouches for,
 * against the one they applied with, so nobody can receive another person's seat link.
 */
export async function onBatchUpdate(u: Update): Promise<void> {
  const m = u.message;
  if (!m || m.chat.type !== "private") return;
  const chatId = String(m.chat.id);
  const handle = m.from?.username && `@${m.from.username}`;
  const rows = handle ? await prisma.batchApplication.findMany({ where: { batch: BATCH_CURRENT, contact: { equals: handle, mode: "insensitive" } }, select: { id: true, status: true, payToken: true } }) : [];
  if (!rows.length) {
    const text = handle ? `No Batch ${BATCH_CURRENT} application uses ${handle}. Apply with this username, then press Start again.` : "Your Telegram has no username yet. Add one in Settings, apply with it, then press Start again.";
    return sendBatchChat(chatId, { text, button: { text: "Apply", url: `${env.SITE_URL}/batch` } });
  }
  await prisma.batchApplication.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { telegramChatId: chatId } });
  const seat = rows.find((r) => r.payToken && (r.status === "accepted" || r.status === "paid"));
  const waiting = rows.some((r) => r.status === "submitted");
  await sendBatchChat(chatId, {
    text: `<b>You're connected.</b>\n\n${seat?.status === "accepted" ? "Your seat is waiting for you." : waiting ? "Your answer comes here too, the moment we have it." : `Everything about Batch ${BATCH_CURRENT} comes here too.`}`,
    button: seat && { text: "Open my seat", url: `${env.SITE_URL}/batch/pay/${seat.payToken}` },
  });
}

/** Listens to the bot for as long as the server runs. Two servers during a deploy take turns; Telegram refuses one of them. */
export async function listenBatchBot() {
  if (!on()) return;
  let offset = 0;
  for (;;) {
    try {
      const updates = await call<Update[]>("getUpdates", { offset, timeout: 50, allowed_updates: ["message"] }, 60_000);
      for (const u of updates) {
        offset = u.update_id + 1;
        await onBatchUpdate(u).catch((err) => logger.error({ err: String(err) }, "batch: telegram update failed"));
      }
    } catch (err) {
      logger.warn({ err: String(err) }, "batch: telegram listen failed");
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}
