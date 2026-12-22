require('dotenv').config();
const http = require('http');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
} = require('discord.js');

http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('OK');
  })
  .listen(process.env.PORT || 10000);

const PREFIX = '!';
const WELCOME_CHANNEL_ID = '1584559279791153243';
const RULES_CHANNEL_ID = '1583262141249757214';
const VOICE_CHANNEL_ID = '1584823613314564156';
const REACT_CHANNELS = new Map([
  ['1584532857135829003', '<a:Heart:1584538589956415498>'],
  ['1584532897191436399', '<:yes:1584535201852162048>'],
]);
const PREVIEW_EMOJI = '<a:Heart:1584538589956415498>';
const SERVER_NAME = 'حياك الله';

const PAYMENT_INFO = {
  barqName: 'جمعان عبدالرحمن احمد الشهري',
  barqPhone: '0507390936',
  barqIban: 'SA8730100991107524238776',
  barqPurpose: 'مصاريف شخصية',
  paypalEmail: 'do73mk507@gmail.com',
};

const WELCOME_BG_SOURCE =
  process.env.WELCOME_BG_URL ||
  'https://cdn.imagetourls.com/uploads/tyImg/hVC4SP7B.png';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

const invitesCache = new Map();
const recentWelcomes = new Set();
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function getCircleConfig(bg, override = {}) {
  return {
    cx: bg.width * (override.cx ?? 0.32),
    cy: bg.height * (override.cy ?? 0.49),
    r: bg.height * (override.r ?? 0.43),
  };
}

async function drawAvatarCover(ctx, avatarUrl, cx, cy, r) {
  const avatar = await loadImage(avatarUrl);
  const size = r * 2;
  const scale = Math.max(size / avatar.width, size / avatar.height);
  const drawW = avatar.width * scale;
  const drawH = avatar.height * scale;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(avatar, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();
}

async function buildWelcomeCard(avatarUrl, override = {}) {
  const bg = await loadImage(WELCOME_BG_SOURCE);
  const { cx, cy, r } = getCircleConfig(bg, override);

  const avatarLayer = createCanvas(bg.width, bg.height);
  const actx = avatarLayer.getContext('2d');
  await drawAvatarCover(actx, avatarUrl, cx, cy, r * 1.04);

  const bgLayer = createCanvas(bg.width, bg.height);
  const bctx = bgLayer.getContext('2d');
  bctx.drawImage(bg, 0, 0, bg.width, bg.height);

  bctx.save();
  bctx.globalCompositeOperation = 'destination-out';
  bctx.beginPath();
  bctx.arc(cx, cy, r, 0, Math.PI * 2);
  bctx.fill();
  bctx.restore();

  const canvas = createCanvas(bg.width, bg.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(avatarLayer, 0, 0);
  ctx.drawImage(bgLayer, 0, 0);

  return canvas.toBuffer('image/png');
}

async function joinVoiceMutedDeafened() {
  const voiceChannel =
    client.channels.cache.get(VOICE_CHANNEL_ID) ||
    (await client.channels.fetch(VOICE_CHANNEL_ID).catch(() => null));

  if (!voiceChannel || !voiceChannel.isVoiceBased()) {
    console.log('VOICE: الروم الصوتي غير موجود أو غير صالح.');
    return;
  }

  try {
    await voiceChannel.guild.shard.send({
      op: 4,
      d: {
        guild_id: voiceChannel.guild.id,
        channel_id: voiceChannel.id,
        self_mute: true,
        self_deaf: true,
      },
    });
    console.log(`VOICE: دخلت ${voiceChannel.id} بميوت ودفن.`);
  } catch (err) {
    console.error('VOICE ERROR:', err?.message || err);
  }
}

client.once('ready', async () => {
  console.log(`ONLINE: ${client.user.tag}`);

  for (const [, guild] of client.guilds.cache) {
    try {
      const invites = await guild.invites.fetch();
      invitesCache.set(guild.id, new Map(invites.map((i) => [i.code, i.uses])));
    } catch {}
  }

  await joinVoiceMutedDeafened();
});

client.on('voiceStateUpdate', async (oldState, newState) => {
  if (newState.member?.id !== client.user?.id) return;
  if (newState.channelId !== VOICE_CHANNEL_ID) {
    await sleep(2000);
    await joinVoiceMutedDeafened();
  }
});

client.on('inviteCreate', (invite) => {
  const map = invitesCache.get(invite.guild.id) || new Map();
  map.set(invite.code, invite.uses);
  invitesCache.set(invite.guild.id, map);
});

client.on('guildMemberAdd', async (member) => {
  const dedupeKey = `${member.guild.id}:${member.id}`;
  if (recentWelcomes.has(dedupeKey)) return;
  recentWelcomes.add(dedupeKey);
  setTimeout(() => recentWelcomes.delete(dedupeKey), 10000);

  const channel =
    member.guild.channels.cache.get(WELCOME_CHANNEL_ID) ||
    (await member.guild.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null));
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

  const content = [
    `أهلاً وسهلاً بك في ${SERVER_NAME} ، <@${member.id}> ${PREVIEW_EMOJI} • |`,
    `يرجى الاطلاع على القوانين هنا • | <#${RULES_CHANNEL_ID}> • |`,
    `الانضمام تم بدعوة من ، ${inviterText} • |`,
  ].join('\n');

  const avatarUrl = member.user.displayAvatarURL({
    extension: 'png',
    size: 512,
  });

  try {
    const buffer = await buildWelcomeCard(avatarUrl);
    const file = new AttachmentBuilder(buffer, { name: 'welcome.png' });
    await channel.send({ content, files: [file] });
  } catch (err) {
    console.error('WELCOME CARD ERROR:', err?.message || err);
    await channel.send(content).catch(() => {});
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isStringSelectMenu()) return;
  if (interaction.customId !== 'pay_select') return;

  const choice = interaction.values[0];

  if (choice === 'paypal') {
    return interaction.reply({
      content: [
        'PayPal <:Paypal:1584896110034559046>',
        '',
        `Email : \`${PAYMENT_INFO.paypalEmail}\``,
      ].join('\n'),
      ephemeral: true,
    });
  }

  if (choice === 'barq') {
    return interaction.reply({
      content: [
        'Barq <:barq:1584535929702453349>',
        '',
        `Phone : \`${PAYMENT_INFO.barqPhone}\``,
        `IBAN : \`${PAYMENT_INFO.barqIban}\``,
        `Name : \`${PAYMENT_INFO.barqName}\``,
        `Purpose : ${PAYMENT_INFO.barqPurpose}`,
      ].join('\n'),
      ephemeral: true,
    });
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  const reactionEmoji = REACT_CHANNELS.get(message.channel.id);
  if (reactionEmoji) {
    await message.react(reactionEmoji).catch(() => {});
  }

  if (!message.content.startsWith(PREFIX)) return;

  const withoutPrefix = message.content.slice(PREFIX.length).trim();
  const spaceIndex = withoutPrefix.indexOf(' ');
  const command = (
    spaceIndex === -1 ? withoutPrefix : withoutPrefix.slice(0, spaceIndex)
  ).toLowerCase();
  const rest = spaceIndex === -1 ? '' : withoutPrefix.slice(spaceIndex + 1).trim();

  if (command === 'دفع') {
    const embed = new EmbedBuilder()
      .setDescription('اختر طريقة دفعك ، بعد التحويل يرجى إرسال الإيصال')
      .setColor(0x2b2d31);

    const row = new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('pay_select')
        .setPlaceholder('Select payment method...')
        .addOptions([
          {
            label: 'Barq',
            description: 'Show Phone, Name & IBAN',
            value: 'barq',
          },
          {
            label: 'PayPal',
            description: 'Show Email',
            value: 'paypal',
            emoji: { id: '1584896110034559046', name: 'Paypal' },
          },
        ])
    );

    return message.channel.send({ embeds: [embed], components: [row] }).catch(() => {});
  }

  if (command === 'وزن') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return message.reply('❌ للأدمن فقط.');
    }
    const [cx, cy, r] = rest.split(/\s+/).map(Number);
    const avatarUrl = message.author.displayAvatarURL({
      extension: 'png',
      size: 512,
    });
    const buffer = await buildWelcomeCard(avatarUrl, {
      cx: Number.isFinite(cx) ? cx : undefined,
      cy: Number.isFinite(cy) ? cy : undefined,
      r: Number.isFinite(r) ? r : undefined,
    });
    const file = new AttachmentBuilder(buffer, { name: 'test-welcome.png' });
    return message.reply({ files: [file] }).catch(() => {});
  }

  if (command === 'برق') {
    return message.channel
      .send(
        [
          'Barq <:barq:1584535929702453349>',
          '',
          `Phone : \`${PAYMENT_INFO.barqPhone}\``,
          `IBAN : \`${PAYMENT_INFO.barqIban}\``,
          `Name : \`${PAYMENT_INFO.barqName}\``,
          `Purpose : ${PAYMENT_INFO.barqPurpose}`,
        ].join('\n')
      )
      .catch(() => {});
  }

  if (command === 'بايبال') {
    return message.channel
      .send(
        [
          'PayPal <:Paypal:1584896110034559046>',
          '',
          `Email : \`${PAYMENT_INFO.paypalEmail}\``,
        ].join('\n')
      )
      .catch(() => {});
  }

  if (command === 'dn') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return message.reply('❌ هذا الأمر للأدمن فقط.');
    }
    const args = rest.split(/\s+/);
    const target = args[0];
    const dmText = rest.slice(target ? target.length : 0).trim();
    if (!target || !dmText) {
      return message.reply('الاستخدام: `!dn @شخص الرسالة` أو `!dn all الرسالة`');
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
      return statusMsg.edit(`✅ تم الإرسال: ${sent} | ❌ فشل: ${failed}`);
    }

    const mentionedUser = message.mentions.users.first();
    const member = mentionedUser
      ? await message.guild.members.fetch(mentionedUser.id).catch(() => null)
      : await message.guild.members.fetch(target).catch(() => null);
    if (!member) return message.reply('❌ ما لقيت العضو.');

    try {
      await member.send(dmText);
      return message.reply(`✅ تم الإرسال إلى ${member.user.tag}`);
    } catch {
      return message.reply('❌ ما قدرت أرسل له.');
    }
  }

  if (command === 'ارسال') {
    if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return message.reply('❌ ما عندك صلاحية.');
    }
    const targetChannel = message.mentions.channels.first();
    if (!targetChannel || !targetChannel.isTextBased()) {
      return message.reply('الاستخدام: `!ارسال #الروم الكلام`');
    }
    const textToSend = rest.replace(/^<#\d+>\s*/, '').trim();
    if (!textToSend) return message.reply('❌ اكتب الكلام بعد منشن الروم.');

    try {
      await targetChannel.send(textToSend);
      return message.reply(`✅ تم الإرسال إلى ${targetChannel}`);
    } catch {
      return message.reply('❌ ما قدرت أرسل في هذا الروم.');
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
