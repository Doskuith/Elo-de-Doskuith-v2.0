const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getGuild, saveGuild, getOrCreatePlayer, healPlayerName } = require('../database');
const { errorEmbed, successEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');
const { isEloAdmin, findQueueBlockingGame } = require('../handlers/resultManager');
const { startDraft } = require('../handlers/draftManager');
const { QUEUE_SIZE } = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('force_join')
    .setDescription('Elo Admin: fuerza a uno o varios jugadores a unirse a la cola.')
    .addStringOption(o => o.setName('usuarios').setDescription('Menciona a los jugadores (@user @user ...)').setRequired(true)),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'force_join'))) return;
    if (!isEloAdmin(interaction, guildData)) {
      return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar este comando.')], ephemeral: true });
    }

    const mentioned = interaction.options.getString('usuarios').match(/\d{15,20}/g) || [];
    if (!mentioned.length) {
      return interaction.reply({ embeds: [errorEmbed('Menciona al menos a un jugador.')], ephemeral: true });
    }

    const added = [];
    const skipped = [];
    for (const userId of mentioned) {
      if (guildData.queue.length >= QUEUE_SIZE) break;
      if (guildData.queue.some(q => q.userId === userId)) continue;

      if (findQueueBlockingGame(guildData, userId)) {
        skipped.push(userId);
        continue;
      }

      // Resolver el nombre real del jugador (nick del server > nombre global >
      // username) para no guardar nunca el ID crudo como nombre.
      const member = await interaction.guild.members.fetch(userId).catch(() => null);
      const fallbackName = member?.nickname || member?.user?.globalName || member?.user?.username || userId;

      getOrCreatePlayer(guildData, userId, fallbackName);
      healPlayerName(guildData, userId, fallbackName);

      guildData.queue.push({ userId, joinedAt: Date.now() });
      added.push(userId);
    }
    saveGuild(interaction.guildId, guildData);

    const parts = [];
    parts.push(`${added.map(id => `<@${id}>`).join(' ') || 'Nadie'} fue agregado a la cola por <@${interaction.user.id}>.`);
    if (skipped.length) {
      parts.push(`⚠️ No se agregó a ${skipped.map(id => `<@${id}>`).join(' ')} porque ya está en un draft o partida pendiente de votar.`);
    }

    await interaction.reply({
      embeds: [successEmbed(parts.join('\n'))]
    });

    if (guildData.queue.length >= QUEUE_SIZE) {
      await startDraft(interaction.client, interaction.guildId);
    }
  }
};
