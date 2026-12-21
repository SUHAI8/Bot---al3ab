require('dotenv').config();
const http = require('http');
const {
  Client,
  GatewayIntentBits,
  AttachmentBuilder,
  PermissionFlagsBits,
} = require('discord.js');
const { createCanvas, loadImage } = require('canvas');

// فتح بورت HTTP لخدمة Render Web Service
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('OK');
  })
  .listen(process.env.PORT || 3000, () => {
    console.log(`HTTP server listening on port ${process.env.PORT || 3000}`);
  });

const PREFIX = '!';
const WELCOME_CHANNEL_ID = 'ID_روم_الترحيب';
const RULES_CHANNEL_ID = 'ID_روم_القوانين';
const SERVER_NAME = 'مجتمع بني دربحه';
const BG_IMAGE_URL =
  'https://raw.githubusercontent.com/SUHAI8/Fahad-az/main/welcome-bg.png';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const invitesCache = new Map();
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  for (const [, guild] of client.guilds.cache) {
    try {
      const invites = await guild.invites.fetch();
      invitesCache.set(
        guild.id,
        new Map(invites.map((i) => [i.code, i.uses]))
      );
    } catch {}
  }
});

client.on('inviteCreate', (invite) => {
  const guildInvites = invitesCache.get(invite.guild.id) || new Map();
  guildInvites.set(invite.code, invite.uses);
  invitesCache.set(invite.guild.id, guildInvites);
});

async function buildWelcomeCard(member) {
  const width = 1000;
  const height = 560;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#14110e';
  ctx.fillRect(0, 0, width, height);
  try {
    const bg = await loadImage(BG_IMAGE_URL);
    ctx.drawImage(bg, 0, 0, width, height);
  } catch {}

  const avatarURL = member.user.displayAvatarURL({
    extension: 'png',
    size: 512,
  });
  const avatar = await loadImage(avatarURL);
  const cx = 660;
  const cy = 280;
  const r = 145;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(avatar, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  ctx.strokeStyle = '#e5b84b';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f5e6c4';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(member.user.username, cx, cy + r + 52);

  return new AttachmentBuilder(canvas.toBuffer('image/png'), {
    name: 'welcome.png',
  });
}

client.on('guildMemberAdd', async (member) => {
  const channel = member.guild.channels.cache.get(WELCOME_CHANNEL_ID);
  if (!channel) return;

  let inviterText = 'غير معروف';
  try {
    const newInvites = await member.guild.invites.fetch();
    const oldInvites = invitesCache.get(member.guild.id) || new Map();
    const used = newInvites.find(
      (inv) => inv.uses > (oldInvites.get(inv.code) || 0)
    );
    if (used?.inviter) inviterText = used.inviter.username;
    invitesCache.set(
      member.guild.id,
      new Map(newInvites.map((i) => [i.code, i.uses]))
    );
  } catch {}

  const card = await buildWelcomeCard(member);

  const content = [
    `أهلاً وسهلاً بك في ${SERVER_NAME} ، <@${member.id}> • |`,
    `قبل المشاركة ، يرجى الاطلاع على القوانين هنا • | <#${RULES_CHANNEL_ID}> • |`,
    `الانضمام تم بدعوة من ، ${inviterText} • |`,
  ].join('\n');

  await channel.send({ content, files: [card] });
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;
  if (!message.content.startsWith(PREFIX)) return;

  const withoutPrefix = message.content.slice(PREFIX.length).trim();
  const spaceIndex = withoutPrefix.indexOf(' ');
  const command = (
    spaceIndex === -1 ? withoutPrefix : withoutPrefix.slice(0, spaceIndex)
  ).toLowerCase();
  const rest =
    spaceIndex === -1 ? '' : withoutPrefix.slice(spaceIndex + 1).trim();

  if (command === 'dn') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return message.reply('❌ هذا الأمر للأدمن فقط.');
    }

    const args = rest.split(/\s+/);
    const target = args[0];
    const dmText = rest.slice(target ? target.length : 0).trim();

    if (!target || !dmText) {
      return message.reply(
        'الاستخدام: `!dn @شخص الرسالة` أو `!dn all الرسالة`'
      );
    }

    if (target.toLowerCase() === 'all') {
      await message.guild.members.fetch();
      const members = message.guild.members.cache.filter((m) => !m.user.bot);

      const statusMsg = await message.reply(
        `⏳ جاري الإرسال إلى ${members.size} عضو...`
      );
      let sent = 0;
      let failed = 0;

      for (const [, member] of members) {
        try {
          await member.send(dmText);
          sent++;
        } catch {
          failed++;
        }
        await sleep(1200);
      }

      return statusMsg.edit(
        `✅ تم الإرسال: ${sent} | ❌ فشل (قافل الخاص): ${failed}`
      );
    }

    const mentionedUser = message.mentions.users.first();
    const member = mentionedUser
      ? await message.guild.members.fetch(mentionedUser.id).catch(() => null)
      : await message.guild.members.fetch(target).catch(() => null);

    if (!member) {
      return message.reply('❌ ما لقيت العضو. منشنه أو حط ID.');
    }

    try {
      await member.send(dmText);
      return message.reply(`✅ تم إرسال الرسالة في الخاص إلى ${member.user.tag}`);
    } catch {
      return message.reply(
        '❌ ما قدرت أرسل له (ممكن مقفل الخاص أو مانع البوت).'
      );
    }
  }

  if (command === 'ارسال') {
    if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return message.reply('❌ ما عندك صلاحية استخدام هذا الأمر.');
    }

    const targetChannel = message.mentions.channels.first();
    if (!targetChannel || !targetChannel.isTextBased()) {
      return message.reply('الاستخدام: `!ارسال #الروم الكلام`');
    }

    const textToSend = rest.replace(/^<#\d+>\s*/, '').trim();
    if (!textToSend) {
      return message.reply('❌ اكتب الكلام بعد منشن الروم.');
    }

    try {
      await targetChannel.send(textToSend);
      return message.reply(`✅ تم الإرسال إلى ${targetChannel}`);
    } catch {
      return message.reply(
        '❌ ما قدرت أرسل في هذا الروم (تحقق من صلاحيات البوت).'
      );
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
