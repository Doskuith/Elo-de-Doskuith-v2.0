const { SlashCommandBuilder } = require('discord.js');
const { getGuild, saveGuild, getOrCreatePlayer, healAllBrokenNames } = require('../database');
const { errorEmbed, successEmbed, playerStatsEmbed, leaderboardEmbed, leaderboardComponents } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');
const { isEloAdmin } = require('../handlers/resultManager');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Estadísticas de jugadores.')
    .addSubcommand(sc => sc.setName('player').setDescription('Ver stats de un jugador.')
      .addUserOption(o => o.setName('usuario').setDescription('Jugador (por defecto, tú)').setRequired(false)))
    .addSubcommand(sc => sc.setName('leaderboard').setDescription('Ver la tabla de posiciones.'))
    .addSubcommandGroup(g => g.setName('edit').setDescription('Elo Admin: edita puntos de un jugador.')
      .addSubcommand(sc => sc.setName('add-points').setDescription('Suma puntos de elo.')
        .addUserOption(o => o.setName('usuario').setDescription('Jugador').setRequired(true))
        .addIntegerOption(o => o.setName('puntos').setDescription('Cantidad a sumar').setRequired(true)))
      .addSubcommand(sc => sc.setName('remove-points').setDescription('Resta puntos de elo.')
        .addUserOption(o => o.setName('usuario').setDescription('Jugador').setRequired(true))
        .addIntegerOption(o => o.setName('puntos').setDescription('Cantidad a restar').setRequired(true)))),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();

    if (group === 'edit') {
      if (!(await assertChannel(interaction, guildData, 'reset_season'))) return; // mismo canal: submit
      if (!isEloAdmin(interaction, guildData)) {
        return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede editar puntos.')], ephemeral: true });
      }
      const target = interaction.options.getUser('usuario');
      const points = interaction.options.getInteger('puntos');
      const player = getOrCreatePlayer(guildData, target.id, target.globalName || target.username);
      const before = player.elo;
      player.elo = sub === 'add-points' ? before + points : before - points;
      saveGuild(interaction.guildId, guildData);
      return interaction.reply({ embeds: [successEmbed(`Elo de <@${target.id}> cambiado por <@${interaction.user.id}>: ${before} -> ${player.elo}`)] });
    }

    if (!(await assertChannel(interaction, guildData, null, 'info_chat'))) return;

    // Arregla en el momento cualquier nombre que haya quedado guardado como
    // el ID crudo de Discord (ej. jugadores agregados con /force_join antes
    // de que el bot pudiera resolver su apodo), sin tocar nada más.
    if (interaction.guild) {
      const healed = await healAllBrokenNames(interaction.guild, guildData);
      if (healed) saveGuild(interaction.guildId, guildData);
    }

    if (sub === 'player') {
      const target = interaction.options.getUser('usuario') || interaction.user;
      const player = guildData.players[target.id];
      if (!player) {
        return interaction.reply({ embeds: [errorEmbed('Ese jugador todavía no tiene partidas registradas.')], ephemeral: true });
      }
      const sorted = Object.values(guildData.players).sort((a, b) => b.elo - a.elo);
      const position = sorted.findIndex(p => p.userId === target.id) + 1;

      const embed = playerStatsEmbed(guildData, player, position);
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === 'leaderboard') {
      const { embed, page, sortKey } = leaderboardEmbed(guildData, 'elo', 0);
      return interaction.reply({ embeds: [embed], components: leaderboardComponents(sortKey, page) });
    }
  }
};
