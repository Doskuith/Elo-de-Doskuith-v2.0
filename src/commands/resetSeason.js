const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getGuild, saveGuild, defaultPlayer } = require('../database');
const { errorEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('reset_season')
    .setDescription('SOLO el dueño del bot: reinicia TODO el elo y stats de todos los jugadores.'),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'reset_season'))) return;

    if (interaction.user.id !== process.env.OWNER_ID) {
      return interaction.reply({ embeds: [errorEmbed('Solo el dueño del bot puede usar este comando.')], ephemeral: true });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('reset_season_confirm').setLabel('Sí, reiniciar TODO').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('reset_season_cancel').setLabel('Cancelar').setStyle(ButtonStyle.Secondary)
    );

    await interaction.reply({
      content: '⚠️ Esto reinicia elo, wins, losses, rachas y partidas jugadas de TODOS los jugadores de este servidor, como si fueran nuevos. ¿Confirmas?',
      components: [row],
      ephemeral: true
    });
  },

  async handleConfirm(interaction) {
    const guildData = getGuild(interaction.guildId);
    for (const userId of Object.keys(guildData.players)) {
      const name = guildData.players[userId].name;
      guildData.players[userId] = defaultPlayer(userId, name);
    }
    saveGuild(interaction.guildId, guildData);
    await interaction.update({ content: '✅ Se reinició el elo y las estadísticas de todos los jugadores.', components: [] });
  },

  async handleCancel(interaction) {
    await interaction.update({ content: 'Cancelado. No se cambió nada.', components: [] });
  }
};
