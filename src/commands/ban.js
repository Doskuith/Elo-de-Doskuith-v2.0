const { SlashCommandBuilder } = require('discord.js');
const { getGuild, saveGuild } = require('../database');
const { errorEmbed, successEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');
const { isEloAdmin } = require('../handlers/resultManager');

const UNIT_MS = { minutos: 60_000, horas: 3_600_000, dias: 86_400_000, semanas: 604_800_000 };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Elo Admin: banea a un jugador.')
    .addUserOption(o => o.setName('mencion').setDescription('Jugador a banear').setRequired(true))
    .addIntegerOption(o => o.setName('tiempo').setDescription('Duración (0 = permanente)').setRequired(true))
    .addStringOption(o => o.setName('unidad').setDescription('Unidad de tiempo').setRequired(true)
      .addChoices(
        { name: 'minutos', value: 'minutos' },
        { name: 'horas', value: 'horas' },
        { name: 'dias', value: 'dias' },
        { name: 'semanas', value: 'semanas' }
      ))
    .addStringOption(o => o.setName('razon').setDescription('Razón del ban').setRequired(true)),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'ban'))) return;
    if (!isEloAdmin(interaction, guildData)) {
      return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede banear.')], ephemeral: true });
    }

    const target = interaction.options.getUser('mencion');
    const tiempo = interaction.options.getInteger('tiempo');
    const unidad = interaction.options.getString('unidad');
    const razon = interaction.options.getString('razon');

    const until = tiempo > 0 ? Date.now() + tiempo * UNIT_MS[unidad] : null;
    guildData.bans[target.id] = { bannedBy: interaction.user.id, until, reason: razon, mode: 'all' };
    guildData.queue = guildData.queue.filter(q => q.userId !== target.id);
    saveGuild(interaction.guildId, guildData);

    const untilText = until ? `<t:${Math.floor(until / 1000)}:F>` : 'permanentemente';
    await interaction.reply({
      embeds: [successEmbed(`<@${target.id}> ha sido baneado por <@${interaction.user.id}> hasta ${untilText}!\nRazón: ${razon}`)]
    });
  }
};
