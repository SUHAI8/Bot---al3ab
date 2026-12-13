import express from "express";
import { Client } from "discord.js-selfbot-v13";

const app = express();
const PORT = process.env.PORT || 10000;

app.get("/", (req, res) => {
  res.status(200).send("Mention notifier is running");
});

app.listen(PORT, () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

const TOKEN = process.env.DISCORD_TOKEN;
// حط هنا آيدي الروم في سيرفرك اللي تبي يوصله التنبيه (أو استخدم متغير البيئة ALERT_CHANNEL_ID)
const ALERT_CHANNEL_ID = process.env.ALERT_CHANNEL_ID || "PUT_YOUR_ALERT_CHANNEL_ID_HERE";

if (!TOKEN) {
  console.error("Missing DISCORD_TOKEN environment variable.");
  process.exit(1);
}

const client = new Client();

client.on("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);
});

client.on("messageCreate", async (message) => {
  try {
    // تجاهل رسائل البوت نفسه والرسائل الخاصة (إذا أردت السيرفرات فقط)
    if (!message.guild) return;
    if (!message.author || message.author.id === client.user.id) return;

    // التحقق من أن الرسالة تمنشن حسابك مباشرة
    const isMentioned = message.mentions?.users?.has(client.user.id);
    if (!isMentioned) return;

    // تجاهل التنبيه إذا كان المنشن داخل نفس روم التنبيه لتفادي التكرار
    if (message.channel.id === ALERT_CHANNEL_ID) return;

    const alertChannel =
      client.channels.cache.get(ALERT_CHANNEL_ID) ||
      (await client.channels.fetch(ALERT_CHANNEL_ID).catch(() => null));

    if (!alertChannel || !alertChannel.send) {
      console.error("Alert channel not found or not sendable:", ALERT_CHANNEL_ID);
      return;
    }

    const messageLink = `https://discord.com/channels/${message.guild.id}/${message.channel.id}/${message.id}`;
    const channelLink = `https://discord.com/channels/${message.guild.id}/${message.channel.id}`;
    const preview = (message.content || "[مرفق أو إيمبد بدون نص]").slice(0, 250);

    await alertChannel.send(
      [
        `🔔 **في واحد منشنك في الشات!**`,
        `👤 **المرسل:** ${message.author.tag} (\`${message.author.id}\`)`,
        `🏠 **السيرفر:** ${message.guild.name}`,
        `💬 **الروم:** <#${message.channel.id}> ([رابط الروم](${channelLink}))`,
        `📝 **الرسالة:** ${preview}`,
        `🔗 **رابط الشات والرسالة:** ${messageLink}`
      ].join("\n")
    );
  } catch (err) {
    console.error("Failed to send mention alert:", err.message);
  }
});

client.login(TOKEN).catch((err) => {
  console.error("Login failed:", err.message);
  process.exit(1);
});
