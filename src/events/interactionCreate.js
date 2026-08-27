const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getGuild, saveGuild } = require('../database');
const { errorEmbed, leaderboardEmbed, leaderboardComponents } = require('../utils/embeds');
const queueManager = require('../handlers/queueManager');
const { resolvePick } = require('../handlers/draftManager');
const { handleVote, isEloAdmin, revertAndReapply, resolveRankedResult, parseRankingInput } = require('../handlers/resultManager');
const modeWizard = require('../handlers/modeWizard');
const { buildHelpEmbed, buildLangRow } = require('../commands/help');
const { buildPage } = require('../commands/result');

module.exports = {
  name: 'interactionCreate',
  async execute(interaction) {
    try {
      if (interaction.isAutocomplete()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (command?.autocomplete) return command.autocomplete(interaction);
        return interaction.respond([]);
      }

      if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (!command) return;
        return command.execute(interaction);
      }

      if (interaction.isButton()) {
        const id = interaction.customId;
        const guildData = getGuild(interaction.guildId);

        if (id === 'queue_join') return queueManager.joinQueue(interaction.client, interaction, guildData);
        if (id === 'queue_leave') return queueManager.leaveQueue(interaction.client, interaction, guildData);
        if (id === 'queue_bump') return queueManager.bumpQueue(interaction.client, interaction, guildData);
        if (id === 'queue_refresh') return queueManager.refreshOwnTimer(interaction.client, interaction, guildData);

        if (id.startsWith('mq_join_')) return queueManager.joinQueue(interaction.client, interaction, guildData, id.replace('mq_join_', ''));
        if (id.startsWith('mq_leave_')) return queueManager.leaveQueue(interaction.client, interaction, guildData, id.replace('mq_leave_', ''));
        if (id.startsWith('mq_bump_')) return queueManager.bumpQueue(interaction.client, interaction, guildData, id.replace('mq_bump_', ''));
        if (id.startsWith('mq_refresh_')) return queueManager.refreshOwnTimer(interaction.client, interaction, guildData, id.replace('mq_refresh_', ''));
        if (id.startsWith('mq_moderator_')) {
          if (!isEloAdmin(interaction, guildData)) {
            return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar el panel de moderador.')], ephemeral: true });
          }
          const modeKey = id.replace('mq_moderator_', '');
          const mode = guildData.modes[modeKey];
          const count = mode ? mode.queue.length : 0;
          return interaction.reply({
            content: `Cola de \`${modeKey}\`: ${count} jugador(es). Usa \`/force_join\`, \`/bans\` y \`/revertir\` para el resto de acciones de moderación.`,
            ephemeral: true
          });
        }

        if (id.startsWith('mw_')) {
          const entryPoints = ['mw_type_solo', 'mw_type_team', 'mw_type_ffa', 'mw_viewmodes'];
          if (entryPoints.includes(id) && !isEloAdmin(interaction, guildData)) {
            return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede crear o ver modos.')], ephemeral: true });
          }

          if (id === 'mw_type_solo') return modeWizard.start(interaction, 'solo');
          if (id === 'mw_type_team') return modeWizard.start(interaction, 'team');
          if (id === 'mw_type_ffa') return modeWizard.start(interaction, 'ffa');
          if (id === 'mw_viewmodes') return modeWizard.viewModes(interaction, guildData);

          if (id.startsWith('mw_teams_')) return modeWizard.chooseTeams(interaction, Number(id.replace('mw_teams_', '')));
          if (id === 'mw_teamsmore') return modeWizard.askTeamsMore(interaction);
          if (id.startsWith('mw_players_')) return modeWizard.choosePlayers(interaction, Number(id.replace('mw_players_', '')));
          if (id === 'mw_playersmore') return modeWizard.askPlayersMore(interaction);
          if (id === 'mw_rename') return modeWizard.askRename(interaction);
          if (id === 'mw_streak') return modeWizard.toggleStreak(interaction);
          if (id === 'mw_ranks') return modeWizard.toggleRanks(interaction);
          if (id === 'mw_finish') return modeWizard.finish(interaction, guildData);
          if (id === 'mw_cancel') return modeWizard.cancel(interaction);
        }

        if (id === 'queue_moderator') {
          if (!isEloAdmin(interaction, guildData)) {
            return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede usar el panel de moderador.')], ephemeral: true });
          }
          return interaction.reply({
            content: `Cola actual: ${guildData.queue.length} jugador(es). Usa \`/force_join\` para agregar gente o \`/bans\` y \`/revertir\` para el resto de acciones de moderación.`,
            ephemeral: true
          });
        }

        if (id.startsWith('pickrandom_')) {
          const gameId = id.split('_')[1];
          const game = guildData.games[Number(gameId)];
          if (!game || game.status !== 'drafting') {
            return interaction.reply({ embeds: [errorEmbed('Ese draft ya no está activo.')], ephemeral: true });
          }
          if (interaction.user.id !== game.currentCaptain) {
            return interaction.reply({ embeds: [errorEmbed('No es tu turno de pickear.')], ephemeral: true });
          }
          if (!game.remainingPlayers.length) {
            return interaction.reply({ embeds: [errorEmbed('No quedan jugadores disponibles para pickear.')], ephemeral: true });
          }

          // Elige a cualquiera de los disponibles al azar, sin importar el elo.
          const pickedUserId = game.remainingPlayers[Math.floor(Math.random() * game.remainingPlayers.length)];
          const pickCustomId = `pick_${gameId}_${pickedUserId}`;

          const updatedRows = interaction.message.components.map(row => {
            const newRow = ActionRowBuilder.from(row);
            newRow.components = row.components.map(comp => {
              const btn = ButtonBuilder.from(comp);
              if (comp.customId === pickCustomId) btn.setStyle(ButtonStyle.Danger);
              btn.setDisabled(true);
              return btn;
            });
            return newRow;
          });
          await interaction.update({ components: updatedRows });

          return resolvePick(interaction.client, interaction.guildId, Number(gameId), pickedUserId, false);
        }

        if (id.startsWith('pick_')) {
  const [, gameId, pickedUserId] = id.split('_');
  const game = guildData.games[Number(gameId)];
  if (!game || game.status !== 'drafting') {
    return interaction.reply({ embeds: [errorEmbed('Ese draft ya no está activo.')], ephemeral: true });
  }
  if (interaction.user.id !== game.currentCaptain) {
    return interaction.reply({ embeds: [errorEmbed('No es tu turno de pickear.')], ephemeral: true });
  }

  // En el mensaje donde se pickeó: el botón elegido pasa a rojo y se
  // deshabilita todo. El siguiente estado del draft (sin ese jugador) se
  // publica aparte como mensaje nuevo.
  const updatedRows = interaction.message.components.map(row => {
    const newRow = ActionRowBuilder.from(row);
    newRow.components = row.components.map(comp => {
      const btn = ButtonBuilder.from(comp);
      if (comp.customId === id) btn.setStyle(ButtonStyle.Danger);
      btn.setDisabled(true);
      return btn;
    });
    return newRow;
  });
  await interaction.update({ components: updatedRows });

  return resolvePick(interaction.client, interaction.guildId, Number(gameId), pickedUserId, false);
}

        if (id.startsWith('rank_')) {
          const gameId = Number(id.replace('rank_', ''));
          if (!isEloAdmin(interaction, guildData)) {
            return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede cargar el ranking final.')], ephemeral: true });
          }
          const game = guildData.games[gameId];
          if (!game || game.status !== 'pending') {
            return interaction.reply({ embeds: [errorEmbed('Esa partida ya no está esperando resultado.')], ephemeral: true });
          }
          const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder: ARB } = require('discord.js');
          const exampleOrder = Array.from({ length: game.teamsCount }, (_, i) => i + 1).join(',');
          const modal = new ModalBuilder()
            .setCustomId(`rankmodal_${gameId}`)
            .setTitle(`Ranking final — Game n°${gameId}`)
            .addComponents(
              new ARB().addComponents(
                new TextInputBuilder()
                  .setCustomId('order')
                  .setLabel(`Equipos del 1° al último puesto (ej. ${exampleOrder})`)
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true)
              )
            );
          return interaction.showModal(modal);
        }

        if (id.startsWith('vote_')) {
          const [, gameId, choice] = id.split('_');
          return handleVote(interaction.client, interaction, guildData, Number(gameId), choice);
        }

        if (id.startsWith('revert_')) {
          if (!isEloAdmin(interaction, guildData)) {
            return interaction.reply({ embeds: [errorEmbed('Solo un Elo Admin puede revertir resultados.')], ephemeral: true });
          }

          if (id.startsWith('revert_rank_')) {
            const gameId = Number(id.replace('revert_rank_', ''));
            const game = guildData.games[gameId];
            if (!game) return interaction.update({ content: `No existe la partida n°${gameId}.`, components: [] });
            const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder: ARB } = require('discord.js');
            const exampleOrder = Array.from({ length: game.teamsCount }, (_, i) => i + 1).join(',');
            const modal = new ModalBuilder()
              .setCustomId(`revertrankmodal_${gameId}`)
              .setTitle(`Corregir ranking — Game n°${gameId}`)
              .addComponents(
                new ARB().addComponents(
                  new TextInputBuilder()
                    .setCustomId('order')
                    .setLabel(`Equipos del 1° al último puesto (ej. ${exampleOrder})`)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true)
                )
              );
            return interaction.showModal(modal);
          }

          const [, gameId, choice] = id.split('_');
          const result = await revertAndReapply(interaction.client, interaction.guildId, Number(gameId), choice);
          if (!result.ok) {
            return interaction.update({ content: result.reason, components: [] });
          }
          return interaction.update({ content: `✅ La Game n°${gameId} fue revertida y actualizada.`, components: [] });
        }

        if (id.startsWith('resultpage_')) {
          const [, action, currentPageStr] = id.split('_');
          const currentPage = Number(currentPageStr);
          const gd = getGuild(interaction.guildId);
          let targetPage = currentPage;
          if (action === 'first') targetPage = 0;
          if (action === 'prev') targetPage = currentPage - 1;
          if (action === 'next') targetPage = currentPage + 1;
          if (action === 'last') targetPage = Number.MAX_SAFE_INTEGER;
          const { embed, row } = buildPage(gd, targetPage);
          return interaction.update({ embeds: [embed], components: [row] });
        }

        if (id === 'uninstall_confirm') return require('../commands/uninstall').handleConfirm(interaction);
        if (id === 'uninstall_cancel') return require('../commands/uninstall').handleCancel(interaction);

        if (id === 'reset_season_confirm') return require('../commands/resetSeason').handleConfirm(interaction);
        if (id === 'reset_season_cancel') return require('../commands/resetSeason').handleCancel(interaction);

        if (id.startsWith('help_lang_')) {
          const lang = id.replace('help_lang_', '');
          return interaction.update({ embeds: [buildHelpEmbed(lang)], components: [buildLangRow()] });
        }

        if (id.startsWith('lbpage_')) {
          const [, action, sortKey, pageStr] = id.split('_');
          const currentPage = Number(pageStr);
          const gd = getGuild(interaction.guildId);
          let targetPage = currentPage;
          if (action === 'first') targetPage = 0;
          if (action === 'prev') targetPage = currentPage - 1;
          if (action === 'next') targetPage = currentPage + 1;
          if (action === 'last') targetPage = Number.MAX_SAFE_INTEGER;
          const { embed, page } = leaderboardEmbed(gd, sortKey, targetPage);
          return interaction.update({ embeds: [embed], components: leaderboardComponents(sortKey, page) });
        }
      }

      if (interaction.isModalSubmit()) {
        if (interaction.customId.startsWith('mwmodal_')) {
          return modeWizard.handleModalSubmit(interaction);
        }

        if (interaction.customId.startsWith('rankmodal_')) {
          const gameId = Number(interaction.customId.replace('rankmodal_', ''));
          const gd = getGuild(interaction.guildId);
          const game = gd.games[gameId];
          if (!game || game.status !== 'pending') {
            return interaction.reply({ embeds: [errorEmbed('Esa partida ya no está esperando resultado.')], ephemeral: true });
          }
          const raw = interaction.fields.getTextInputValue('order');
          const parsed = parseRankingInput(raw, game.teamsCount);
          if (!parsed.ok) {
            return interaction.reply({ embeds: [errorEmbed(parsed.error)], ephemeral: true });
          }
          await interaction.reply({ content: '✅ Ranking cargado.', ephemeral: true });
          return resolveRankedResult(interaction.client, interaction.guildId, gameId, parsed.order);
        }

        if (interaction.customId.startsWith('revertrankmodal_')) {
          const gameId = Number(interaction.customId.replace('revertrankmodal_', ''));
          const gd = getGuild(interaction.guildId);
          const game = gd.games[gameId];
          if (!game) {
            return interaction.reply({ embeds: [errorEmbed(`No existe la partida n°${gameId}.`)], ephemeral: true });
          }
          const raw = interaction.fields.getTextInputValue('order');
          const parsed = parseRankingInput(raw, game.teamsCount);
          if (!parsed.ok) {
            return interaction.reply({ embeds: [errorEmbed(parsed.error)], ephemeral: true });
          }
          const result = await revertAndReapply(interaction.client, interaction.guildId, gameId, { ranked: parsed.order });
          if (!result.ok) {
            return interaction.reply({ content: result.reason, ephemeral: true });
          }
          return interaction.reply({ content: `✅ La Game n°${gameId} fue revertida y actualizada.`, ephemeral: true });
        }
      }

      if (interaction.isStringSelectMenu()) {
        const id = interaction.customId;

        if (id.startsWith('lbsort_')) {
          const sortKey = interaction.values[0];
          const gd = getGuild(interaction.guildId);
          const { embed, page } = leaderboardEmbed(gd, sortKey, 0);
          return interaction.update({ embeds: [embed], components: leaderboardComponents(sortKey, page) });
        }
      }
    } catch (err) {
      console.error('Error manejando interacción:', err);
      const payload = { embeds: [errorEmbed('Ocurrió un error inesperado procesando esto.')], ephemeral: true };
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(payload).catch(() => {});
      } else {
        await interaction.reply(payload).catch(() => {});
      }
    }
  }
};