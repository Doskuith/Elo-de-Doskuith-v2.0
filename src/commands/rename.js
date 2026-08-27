const { SlashCommandBuilder } = require('discord.js');
const { getGuild, saveGuild, getOrCreatePlayer } = require('../database');
const { successEmbed, errorEmbed } = require('../utils/embeds');
const { assertChannel } = require('../utils/channelGuard');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rename')
    .setDescription('Cambia el nombre con el que apareces en el bot.')
    .addStringOption(o => o.setName('nombre').setDescription('Tu nuevo nombre').setRequired(true).setMaxLength(32)),

  async execute(interaction) {
    const guildData = getGuild(interaction.guildId);
    if (!(await assertChannel(interaction, guildData, 'rename'))) return;

    const nuevoNombre = interaction.options.getString('nombre').trim();
    if (!nuevoNombre) {
      return interaction.reply({ embeds: [errorEmbed('El nombre no puede estar vacío.')], ephemeral: true });
    }

    const player = getOrCreatePlayer(guildData, interaction.user.id, nuevoNombre);
    player.name = nuevoNombre;
    saveGuild(interaction.guildId, guildData);

    await interaction.reply({ embeds: [successEmbed(`Tu nombre en el bot ahora es **${nuevoNombre}**.`)], ephemeral: true });
  }
};
