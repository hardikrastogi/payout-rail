import axios from "axios";
import { config } from "./config.js";

// One-way notification to the operator's own Telegram chat — not the interactive
// bot in src/bot/index.js (that's a separate process with polling/commands).
// This just fires a message using the same bot token. Silently does nothing if
// either TELEGRAM_BOT_TOKEN or ADMIN_TELEGRAM_CHAT_ID isn't set, so it's safe to
// call unconditionally without checking config everywhere.
export async function notifyAdmin(message) {
  const { botToken, adminChatId } = config.telegram;
  if (!botToken || !adminChatId) return;

  try {
    await axios.post(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      chat_id: adminChatId,
      text: message,
    });
  } catch (err) {
    // Never let a failed notification crash the request it was triggered from.
    console.error("Failed to send admin alert:", err.response?.data || err.message);
  }
}
