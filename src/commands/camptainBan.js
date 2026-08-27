const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getGuild, saveGuild } = require('../database');
const { errorEmbed, successEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');
const { isEloAdmin } = require('../handlers/resultManager');
const { COLOR_WARN } = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('captainban')
    .setDescription('Jugadores que nunca pueden ser elegidos capitanes en el draft.')
    .addSubcommand(sc => sc.setName('add').setDescription('Elo Admin: impide que un jugador sea capitán.')
      .addUserOption(o => o.setName('usuario').setDescription('Jugador').setRequired(true))
      .addStringOption(o => o.setName('razon').setDescription('Razón').setRequired(false)))
    .addSubcommand(sc => sc.setName('remove').setDescription('Elo Admin: permite de nuevo que un jugador sea capitán.')
      .addUserOption(o => o.setName('usuario').setDescription('Jugador').setRequired(true)))
    .addSubcommand(sc => sc.setName('show').setDescription('Ver la lista negra de capitanes (black captains list).')),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'captainban'))) return;
    const sub = interaction.options.getSubcommand();

    if (sub === 'add') {
      if (!isEloAdmin(interaction, guildData)) {
        return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar este comando.')], ephemeral: true });
      }
      const target = interaction.options.getUser('usuario');
      const razon = interaction.options.getString('razon') || 'Sin razón especificada';
      guildData.captainBlacklist[target.id] = { bannedBy: interaction.user.id, reason: razon, bannedAt: Date.now() };
      saveGuild(interaction.guildId, guildData);
      return interaction.reply({
        embeds: [successEmbed(
          `<@${target.id}> fue agregado a la **black captains list** por <@${interaction.user.id}>.\n` +
          `Razón: ${razon}\n` +
          `Sigue pudiendo jugar y ser pickeado normalmente, pero nunca volverá a salir sorteado como capitán.`
        )]
      });
    }

    if (sub === 'remove') {
      if (!isEloAdmin(interaction, guildData)) {
        return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar este comando.')], ephemeral: true });
      }
      const target = interaction.options.getUser('usuario');
      if (!guildData.captainBlacklist[target.id]) {
        return interaction.reply({ embeds: [errorEmbed(`<@${target.id}> no está en la black captains list.`)], ephemeral: true });
      }
      delete guildData.captainBlacklist[target.id];
      saveGuild(interaction.guildId, guildData);
      return interaction.reply({ embeds: [successEmbed(`<@${target.id}> fue removido de la black captains list por <@${interaction.user.id}>.`)] });
    }

    if (sub === 'show') {
      const entries = Object.entries(guildData.captainBlacklist || {});
      const embed = new EmbedBuilder().setColor(COLOR_WARN).setTitle('🚫 Black Captains List');
      if (!entries.length) {
        embed.setDescription('No hay jugadores en la lista negra de capitanes.');
      } else {
        const lines = entries.map(([userId, b]) =>
          `<@${userId}> — ${b.reason} (agregado por <@${b.bannedBy}>)`
        );
        embed.setDescription(lines.join('\n')).setFooter({ text: `${entries.length} jugador(es) en la lista` });
      }
      return interaction.reply({ embeds: [embed] });
    }
  }
};