const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { getGuild, saveGuild } = require('../database');
const { successEmbed, errorEmbed, queueEmbed, queueButtons, initWelcomeEmbed, initWelcomeButtons } = require('../utils/embeds');
const { CATEGORY_NAME, QUEUE_CHANNEL_NAME, ADMIN_ROLE_NAME, CHANNEL_KEYS } = require('../config');
const { peekNextGameId } = require('../handlers/draftManager');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('install')
    .setDescription('Elo Admin: instala el bot en este servidor (crea canales y el rol Elo Admin).')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ embeds: [errorEmbed('Necesitas permiso de "Gestionar servidor" para instalar el bot.')], ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const guildData = getGuild(guild.id);

    // Rol Elo Admin: si ya existe uno con ese nombre lo reutiliza, si no lo crea.
    let role = guild.roles.cache.find(r => r.name === ADMIN_ROLE_NAME);
    if (!role) {
      role = await guild.roles.create({ name: ADMIN_ROLE_NAME, mentionable: true, reason: 'Instalación de Elo by Anddy v2' });
    }
    guildData.adminRoleId = role.id;

    // A quien instala el bot se le da el rol Elo Admin automáticamente,
    // si todavía no lo tenía.
    if (!interaction.member.roles.cache.has(role.id)) {
      await interaction.member.roles.add(role).catch(() => null);
    }

    // Categoría y canal de queue
    let category = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === CATEGORY_NAME);
    if (!category) {
      category = await guild.channels.create({ name: CATEGORY_NAME, type: ChannelType.GuildCategory });
    }
    guildData.categoryId = category.id;

    const ensureChannel = async (name, key, parentId) => {
      let ch = guild.channels.cache.find(c => c.name === name && c.type === ChannelType.GuildText && (!parentId || c.parentId === parentId));
      if (!ch) {
        ch = await guild.channels.create({ name, type: ChannelType.GuildText, parent: parentId || null });
      }
      guildData.channels[key] = ch.id;
      return ch;
    };

    await ensureChannel(CHANNEL_KEYS.INIT, CHANNEL_KEYS.INIT);

    // El canal "init" es privado: solo lo ven Elo Admin, el bot, y quienes
    // tengan el permiso "Administrador" del servidor (ese permiso hace que
    // Discord les muestre el canal igual, pase lo que pase con los overwrites).
    const initChannel = guild.channels.cache.get(guildData.channels.init);
    if (initChannel) {
      await initChannel.permissionOverwrites.set([
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }
      ]).catch(() => null);

      if (!guildData.initMessage) {
        const msg = await initChannel.send({ embeds: [initWelcomeEmbed()], components: initWelcomeButtons() });
        guildData.initMessage = { channelId: initChannel.id, messageId: msg.id };
      }
    }

    await ensureChannel(CHANNEL_KEYS.INFO_CHAT, CHANNEL_KEYS.INFO_CHAT);
    await ensureChannel(CHANNEL_KEYS.SUBMIT, CHANNEL_KEYS.SUBMIT);
    await ensureChannel(CHANNEL_KEYS.GAME_ANNOUNCEMENT, CHANNEL_KEYS.GAME_ANNOUNCEMENT);
    await ensureChannel(CHANNEL_KEYS.BANS, CHANNEL_KEYS.BANS);
    const queueChannel = await ensureChannel(QUEUE_CHANNEL_NAME, CHANNEL_KEYS.QUEUE, category.id);

    // Embed de la queue en el canal 4v4-solo (se reutiliza el mensaje existente si ya hay uno guardado)
    if (!guildData.queueMessage) {
      const embed = queueEmbed(guildData, peekNextGameId(guildData));
      const msg = await queueChannel.send({ embeds: [embed], components: queueButtons() });
      guildData.queueMessage = { channelId: queueChannel.id, messageId: msg.id };
    }

    saveGuild(guild.id, guildData);

    await interaction.editReply({
      embeds: [successEmbed(
        `Instalación completa.\n` +
        `Rol: <@&${role.id}> (te lo asigné a vos también)\n` +
        `Canales: <#${guildData.channels.init}>, <#${guildData.channels.info_chat}>, ` +
        `<#${guildData.channels.submit}>, <#${guildData.channels.game_announcement}>, ` +
        `<#${guildData.channels.bans}>, <#${guildData.channels.queue}>\n\n` +
        `Si algún canal ya existía con ese nombre, lo reutilicé en vez de crear uno duplicado.`
      )]
    });
  }
};