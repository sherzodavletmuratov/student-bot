import type { Keyboard, Telegram } from "./types.ts";

export function createTelegram(token: string): Telegram {
  const call = async (method: string, body: Record<string, unknown>) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text();
      // Editing a message to identical content is harmless.
      if (detail.includes("message is not modified")) return;
      throw new Error(`Telegram ${method} failed: ${res.status} ${detail}`);
    }
  };
  const markup = (kb?: Keyboard) => (kb && kb.length ? { reply_markup: { inline_keyboard: kb } } : {});

  return {
    send: (chatId, text, kb) =>
      call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...markup(kb) }),
    edit: (chatId, messageId, text, kb) =>
      call("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: "HTML",
        ...(kb && kb.length ? { reply_markup: { inline_keyboard: kb } } : { reply_markup: { inline_keyboard: [] } }),
      }),
    sendMenu: (chatId, text, rows) =>
      call("sendMessage", {
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        reply_markup: { keyboard: rows.map((r) => r.map((t) => ({ text: t }))), resize_keyboard: true, is_persistent: true },
      }),
    answer: (callbackId, text) =>
      call("answerCallbackQuery", { callback_query_id: callbackId, ...(text ? { text } : {}) }),
  };
}
