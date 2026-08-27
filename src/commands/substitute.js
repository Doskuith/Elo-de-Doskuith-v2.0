const { SlashCommandBuilder } = require('discord.js');
const { getGuild, saveGuild, getOrCreatePlayer } = require('../database');
const { errorEmbed, successEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');
const { isEloAdmin } = require('../handlers/resultManager');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('substitute')
    .setDescription('Elo Admin: sustituye a un jugador de una partida pendiente por alguien fuera de la cola.')
    .addUserOption(o => o.setName('mention_player_going_out').setDescription('Jugador que sale').setRequired(true))
    .addUserOption(o => o.setName('mention_player_going_in').setDescription('Jugador que entra').setRequired(true)),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'substitute'))) return;
    if (!isEloAdmin(interaction, guildData)) {
      return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar este comando.')], ephemeral: true });
    }

    const out = interaction.options.getUser('mention_player_going_out');
    const inn = interaction.options.getUser('mention_player_going_in');

    const game = Object.values(guildData.games).find(
      g => (g.status === 'pending' || g.status === 'drafting') &&
           (g.team1?.includes(out.id) || g.team2?.includes(out.id) || g.remainingPlayers?.includes(out.id))
    );

    if (!game) {
      return interaction.reply({ embeds: [errorEmbed(`Could not find <@${out.id}> in a pending game`)], ephemeral: true });
    }

    getOrCreatePlayer(guildData, inn.id, inn.globalName || inn.username);

    for (const listName of ['team1', 'team2', 'remainingPlayers']) {
      if (game[listName]?.includes(out.id)) {
        game[listName] = game[listName].map(id => (id === out.id ? inn.id : id));
      }
    }
    if (game.captain1 === out.id) game.captain1 = inn.id;
    if (game.captain2 === out.id) game.captain2 = inn.id;
    if (game.currentCaptain === out.id) game.currentCaptain = inn.id;

    saveGuild(interaction.guildId, guildData);

    await interaction.reply({
      embeds: [successEmbed(`En la Game n°${game.id}: <@${out.id}> fue sustituido por <@${inn.id}>. El nuevo jugador recibirá el elo normal al reportarse el resultado.`)]
    });
  }
};
