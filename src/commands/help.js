const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { COLOR_PRIMARY } = require('../config');
const { t, commandDescriptions, SUPPORTED_LANGS } = require('../utils/i18n');

function buildHelpEmbed(lang) {
  const descriptions = commandDescriptions(lang);
  const embed = new EmbedBuilder()
    .setColor(COLOR_PRIMARY)
    .setTitle(t(lang, 'help_title'))
    .setDescription(t(lang, 'help_desc'));

  for (const [cmd, desc] of Object.entries(descriptions)) {
    embed.addFields({ name: cmd, value: desc });
  }
  return embed;
}

function buildLangRow() {
  const labels = { es: '🇪🇸 Español', en: '🇬🇧 English', pt: '🇵🇹 Português', fr: '🇫🇷 Français' };
  const row = new ActionRowBuilder();
  for (const lang of SUPPORTED_LANGS) {
    row.addComponents(
      new ButtonBuilder().setCustomId(`help_lang_${lang}`).setLabel(labels[lang]).setStyle(ButtonStyle.Secondary)
    );
  }
  return row;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Muestra todos los comandos del bot y su función.'),

  async execute(interaction) {
    await interaction.reply({
      embeds: [buildHelpEmbed('es')],
      components: [buildLangRow()],
      ephemeral: true
    });
  },

  buildHelpEmbed,
  buildLangRow
};
