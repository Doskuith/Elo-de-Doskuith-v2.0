const { SlashCommandBuilder, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getGuild, saveGuild, defaultGuild } = require('../database');
const { errorEmbed, successEmbed } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('uninstall')
    .setDescription('Elo Admin: desinstala el bot de este servidor (borra canales y datos).')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ embeds: [errorEmbed('Necesitas permiso de "Gestionar servidor" para desinstalar el bot.')], ephemeral: true });
    }

    const confirmRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('uninstall_confirm').setLabel('Sí, desinstalar').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('uninstall_cancel').setLabel('Cancelar').setStyle(ButtonStyle.Secondary)
    );

    await interaction.reply({
      content: '⚠️ Esto borrará los canales creados por `/install` (init, info_chat, submit, game_announcement, bans, 4v4-solo) y TODOS los datos guardados (elo, historial, bans) de este servidor. ¿Confirmas?',
      components: [confirmRow],
      ephemeral: true
    });
  },

  async handleConfirm(interaction) {
    const guild = interaction.guild;
    const guildData = getGuild(guild.id);

    for (const channelId of Object.values(guildData.channels)) {
      const ch = await guild.channels.fetch(channelId).catch(() => null);
      if (ch) await ch.delete('Desinstalación de Elo by Anddy v2').catch(() => {});
    }
    if (guildData.categoryId) {
      const cat = await guild.channels.fetch(guildData.categoryId).catch(() => null);
      if (cat) await cat.delete('Desinstalación de Elo by Anddy v2').catch(() => {});
    }

    saveGuild(guild.id, defaultGuild());

    await interaction.update({ content: '✅ El bot fue desinstalado de este servidor.', components: [] });
  },

  async handleCancel(interaction) {
    await interaction.update({ content: 'Desinstalación cancelada.', components: [] });
  }
};
