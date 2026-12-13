import express from "express";
import fs from "fs";
import { Client as SelfClient } from "discord.js-selfbot-v13";
import {
  Client as BotClient,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits
} from "discord.js";

const app = express();
const PORT = process.env.PORT || 10000;

app.get("/", (req, res) => {
  res.status(200).send("Mention notifier & bot are running");
});

app.listen(PORT, () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

const USER_TOKEN = process.env.DISCORD_TOKEN || process.env.TOKEN;
const BOT_TOKEN = process.env.BOT_TOKEN;
const CONFIG_FILE = "./config.json";

if (!USER_TOKEN) {
  console.error("Missing DISCORD_TOKEN (or TOKEN) environment variable.");
  process.exit(1);
}

if (!BOT_TOKEN) {
  console.error("Missing BOT_TOKEN environment variable.");
  process.exit(1);
}

// تحميل أو حفظ آيدي الروم
function loadAlertChannelId() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
      if (data.alertChannelId) return data.alertChannelId;
    }
  } catch (err) {
    console.error("Error reading config.json:", err.message);
  }
  return process.env.ALERT_CHANNEL_ID || null;
}

function saveAlertChannelId(channelId) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify({ alertChannelId: channelId }, null, 2));
  } catch (err) {
    console.error("Error saving config.json:", err.message);
  }
}

let alertChannelId = loadAlertChannelId();

// 1) عميل البوت الرسمي
const botClient = new BotClient({
  intents: [GatewayIntentBits.Guilds]
});

botClient.once("ready", async () => {
  console.log(`Bot logged in as ${botClient.user.tag}`);

  try {
    const commands = [
      new SlashCommandBuilder()
        .setName("setroom")
        .setDescription("تحديد الروم الذي تُرسل فيه تنبيهات المنشن")
        .addChannelOption((option) =>
          option
            .setName("channel")
            .setDescription("اختر الروم النصي للتنبيهات")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .toJSON()
    ];

    const rest = new REST({ version: "10" }).setToken(BOT_TOKEN);
    await rest.put(Routes.applicationCommands(botClient.user.id), {
      body: commands
    });

    console.log("Slash command /setroom registered successfully.");
  } catch (err) {
    console.error("Failed to register slash command /setroom:", err.message);
  }
});

botClient.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "setroom") {
    const selectedChannel = interaction.options.getChannel("channel");
    alertChannelId = selectedChannel.id;
    saveAlertChannelId(alertChannelId);

    await interaction.reply({
      content: `✅ تم تحديد روم التنبيهات بنجاح: <#${alertChannelId}>\n*(ملاحظة: لتثبيت الروم بشكل دائم حتى بعد إعادة تشغيل Render، يفضّل وضع الآيدي \`${alertChannelId}\` في \`ALERT_CHANNEL_ID\`)*`,
      ephemeral: true
    });
  }
});

// 2) عميل حساب المراقبة
const userClient = new SelfClient();

userClient.on("ready", () => {
  console.log(`Watcher account logged in as ${userClient.user.tag}`);
});

userClient.on("messageCreate", async (message) => {
  try {
    if (!message.guild) return;
    if (!message.author || message.author.id === userClient.user.id) return;

    const isMentioned = message.mentions?.users?.has(userClient.user.id);
    if (!isMentioned) return;

    if (!alertChannelId) {
      console.warn("No alert channel set yet. Use /setroom in Discord.");
      return;
    }

    if (message.channel.id === alertChannelId) return;

    const alertChannel =
      botClient.channels.cache.get(alertChannelId) ||
      (await botClient.channels.fetch(alertChannelId).catch(() => null));

    if (!alertChannel || !alertChannel.isTextBased()) {
      console.error("Alert channel not found or not text-based:", alertChannelId);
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

botClient.login(BOT_TOKEN).catch((err) => {
  console.error("Bot login failed:", err.message);
  process.exit(1);
});

userClient.login(USER_TOKEN).catch((err) => {
  console.error("User watcher login failed:", err.message);
  process.exit(1);
});
