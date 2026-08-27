const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getGuild } = require('../database');
const { errorEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');
const { isEloAdmin } = require('../handlers/resultManager');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('revertir')
    .setDescription('Elo Admin: revierte el resultado de cualquier partida del historial.')
    .addIntegerOption(o => o.setName('partida').setDescription('Número de la partida (ej. 69)').setRequired(true)),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'revertir'))) return;
    if (!isEloAdmin(interaction, guildData)) {
      return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar este comando.')], ephemeral: true });
    }

    const gameId = interaction.options.getInteger('partida');
    const game = guildData.games[gameId];
    if (!game) {
      return interaction.reply({ embeds: [errorEmbed(`No existe la partida n°${gameId}.`)], ephemeral: true });
    }

    const row = (game.teamsCount || 2) > 2
      ? new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`revert_rank_${gameId}`).setLabel('🏆 Corregir ranking').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`revert_${gameId}_cancel`).setLabel('Cancelar').setStyle(ButtonStyle.Danger)
        )
      : new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`revert_${gameId}_team1`).setLabel('Team 1 gana').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`revert_${gameId}_team2`).setLabel('Team 2 gana').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`revert_${gameId}_draw`).setLabel('Empate').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId(`revert_${gameId}_cancel`).setLabel('Cancelar').setStyle(ButtonStyle.Danger)
        );

    await interaction.reply({
      content: `Vas a revertir la Game n°${gameId} (resultado actual: ${game.result || 'sin resultado'}). ¿Cuál es el resultado correcto?`,
      components: [row],
      ephemeral: true
    });
  }
};