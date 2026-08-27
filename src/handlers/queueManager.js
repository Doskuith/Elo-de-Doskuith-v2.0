const { getGuild, saveGuild, getOrCreatePlayer, healPlayerName } = require('../database');
const { displayName } = require('../utils/names');
const { queueEmbed, queueButtons, modeQueueButtons, errorEmbed } = require('../utils/embeds');
const { QUEUE_SIZE, QUEUE_TIMEOUT_MS } = require('../config');
const { startDraft, peekNextGameId } = require('./draftManager');
const { findQueueBlockingGame } = require('./resultManager');

// Timers de inactividad en memoria: `${guildId}:${modeKey||'_default'}` -> userId -> Timeout
const inactivityTimers = new Map();

function timerBucketKey(guildId, modeKey) {
  return `${guildId}:${modeKey || '_default'}`;
}

// Devuelve el "cajón" de estado de cola correspondiente: el de siempre
// (guildData directamente) si no se pasa modeKey, o el del modo puntual
// (guildData.modes[modeKey]) si sí. Todo lo que se le pega a lo que devuelve
// esta función termina guardado igual con un solo saveGuild(), porque sigue
// siendo el mismo objeto guildData por referencia.
function getStore(guildData, modeKey) {
  if (!modeKey) return guildData;
  const mode = guildData.modes[modeKey];
  if (mode && !mode.queue) mode.queue = [];
  return mode;
}

function getQueueChannelId(guildData, modeKey) {
  return modeKey ? guildData.modes[modeKey].channelId : guildData.channels.queue;
}

function getTotalPlayers(guildData, modeKey) {
  return modeKey ? guildData.modes[modeKey].totalPlayers : QUEUE_SIZE;
}

function clearTimer(guildId, userId, modeKey) {
  const bucket = inactivityTimers.get(timerBucketKey(guildId, modeKey));
  if (bucket && bucket.has(userId)) {
    clearTimeout(bucket.get(userId));
    bucket.delete(userId);
  }
}

function armTimer(client, guildId, channel, userId, modeKey) {
  const bucketKey = timerBucketKey(guildId, modeKey);
  if (!inactivityTimers.has(bucketKey)) inactivityTimers.set(bucketKey, new Map());
  clearTimer(guildId, userId, modeKey);
  const t = setTimeout(async () => {
    const guildData = getGuild(guildId);
    const store = getStore(guildData, modeKey);
    const before = store.queue.length;
    store.queue = store.queue.filter(q => q.userId !== userId);
    if (store.queue.length !== before) {
      saveGuild(guildId, guildData);
      await refreshQueueMessage(client, guildId, `${displayName(guildData, userId)} fue removido de la cola por inactividad.`, false, modeKey);
    }
  }, QUEUE_TIMEOUT_MS);
  inactivityTimers.get(bucketKey).set(userId, t);
}

async function refreshQueueMessage(client, guildId, activityText, bump = false, modeKey = null) {
  const guildData = getGuild(guildId);
  const store = getStore(guildData, modeKey);
  const queueMessage = modeKey ? store.queueMessage : guildData.queueMessage;
  if (!queueMessage) return;
  const channel = await client.channels.fetch(queueMessage.channelId).catch(() => null);
  if (!channel) return;

  const total = getTotalPlayers(guildData, modeKey);
  const embed = modeKey
    ? queueEmbed(guildData, peekNextGameId(guildData), activityText, store.queue, total)
    : queueEmbed(guildData, peekNextGameId(guildData), activityText);
  const components = modeKey ? modeQueueButtons(modeKey) : queueButtons();

  if (bump) {
    const old = await channel.messages.fetch(queueMessage.messageId).catch(() => null);
    if (old) await old.delete().catch(() => {});
    const msg = await channel.send({ embeds: [embed], components });
    if (modeKey) store.queueMessage.messageId = msg.id;
    else guildData.queueMessage.messageId = msg.id;
    saveGuild(guildId, guildData);
  } else {
    const msg = await channel.messages.fetch(queueMessage.messageId).catch(() => null);
    if (msg) await msg.edit({ embeds: [embed], components }).catch(() => {});
  }
}

async function joinQueue(client, interaction, guildData, modeKey = null) {
  const userId = interaction.user.id;
  const store = getStore(guildData, modeKey);

  if (store.queue.some(q => q.userId === userId)) {
    return interaction.reply({ embeds: [errorEmbed('Ya estás en la cola.')], ephemeral: true });
  }
  const ban = guildData.bans[userId];
  if (ban && (!ban.until || ban.until > Date.now())) {
    return interaction.reply({ embeds: [errorEmbed('Estás baneado y no puedes unirte a la cola.')], ephemeral: true });
  }

  const blocking = findQueueBlockingGame(guildData, userId);
  if (blocking) {
    const msg = blocking.reason === 'drafting'
      ? `Todavía estás en el draft de la Game n°${blocking.game.id}. Espera a que termine de armarse el equipo.`
      : `Antes de volver a unirte a la cola debes votar el resultado de tu Game n°${blocking.game.id}.`;
    return interaction.reply({ embeds: [errorEmbed(msg)], ephemeral: true });
  }

  // El límite de jugadores del plan (Free/Basic/Pro) solo afecta a gente
  // NUEVA que todavía no se registró en este servidor. Un jugador que ya
  // está en la tabla puede seguir jugando siempre, sin límite, aunque el
  // servidor esté por encima del cupo. Esto es global al servidor (no por
  // modo): la cuenta de "jugadores registrados" es una sola.
  const isNewPlayer = !guildData.players[userId];
  if (isNewPlayer) {
    const { getLimits, vipPromoEmbed } = require('../utils/vip');
    const limits = getLimits(guildData);
    const currentTotal = Object.keys(guildData.players).length;
    if (currentTotal >= limits.maxPlayers) {
      if (!guildData.vip.limitAlerted) {
        guildData.vip.limitAlerted = true;
        saveGuild(interaction.guildId, guildData);
        const channelId = getQueueChannelId(guildData, modeKey);
        const channel = await client.channels.fetch(channelId).catch(() => null);
        if (channel) await channel.send({ embeds: [vipPromoEmbed(guildData)] }).catch(() => null);
      }
      return interaction.reply({
        embeds: [errorEmbed(
          `Este servidor llegó al límite de **${limits.maxPlayers} jugadores** de su plan (${limits.label}). ` +
          `Como todavía no estás registrado, no podés unirte hasta que el servidor compre VIP para ampliar el cupo. Hablá con un administrador.`
        )],
        ephemeral: true
      });
    }
  }

  const fallbackName = interaction.member?.nickname || interaction.user.globalName || interaction.user.username;
  getOrCreatePlayer(guildData, userId, fallbackName);
  healPlayerName(guildData, userId, fallbackName);
  store.queue.push({ userId, joinedAt: Date.now() });
  saveGuild(interaction.guildId, guildData);
  armTimer(client, interaction.guildId, interaction.channel, userId, modeKey);

  await interaction.deferUpdate();
  await refreshQueueMessage(client, interaction.guildId, `${displayName(guildData, userId)} se unió a la cola.`, false, modeKey);

  const totalNeeded = getTotalPlayers(guildData, modeKey);
  if (store.queue.length >= totalNeeded) {
    if (modeKey) {
      const mode = guildData.modes[modeKey];
      await startDraft(client, interaction.guildId, {
        modeKey,
        teamsCount: mode.teams,
        playersPerTeam: mode.playersPerTeam,
        pickSystem: mode.pickSystem
      });
    } else {
      await startDraft(client, interaction.guildId);
    }
  }
}

async function leaveQueue(client, interaction, guildData, modeKey = null) {
  const userId = interaction.user.id;
  const store = getStore(guildData, modeKey);
  if (!store.queue.some(q => q.userId === userId)) {
    return interaction.reply({ embeds: [errorEmbed('No estás en la cola.')], ephemeral: true });
  }
  store.queue = store.queue.filter(q => q.userId !== userId);
  saveGuild(interaction.guildId, guildData);
  clearTimer(interaction.guildId, userId, modeKey);

  await interaction.deferUpdate();
  await refreshQueueMessage(client, interaction.guildId, `${displayName(guildData, userId)} salió de la cola.`, false, modeKey);
}

async function refreshOwnTimer(client, interaction, guildData, modeKey = null) {
  const userId = interaction.user.id;
  const store = getStore(guildData, modeKey);
  if (!store.queue.some(q => q.userId === userId)) {
    return interaction.reply({ embeds: [errorEmbed('No estás en la cola.')], ephemeral: true });
  }
  armTimer(client, interaction.guildId, interaction.channel, userId, modeKey);
  await interaction.reply({ content: 'Tu tiempo en la cola se reinició.', ephemeral: true });
}

async function bumpQueue(client, interaction, guildData, modeKey = null) {
  await interaction.deferUpdate();
  await refreshQueueMessage(client, interaction.guildId, null, true, modeKey);
}

// Misma acción que el botón "Queue" (bajar el mensaje de la cola al final del
// canal), pero disparada desde un slash command en vez de un botón. Los
// botones usan deferUpdate() porque editan la interacción sobre un mensaje
// existente; un slash command no tiene ese mensaje, así que responde aparte
// con una confirmación efímera.
async function bumpQueueCommand(client, interaction, guildData) {
  await interaction.deferReply({ ephemeral: true });
  await refreshQueueMessage(client, interaction.guildId, null, true);
  await interaction.editReply({ content: '🔽 La cola fue movida al final del canal.' });
}

module.exports = {
  joinQueue, leaveQueue, refreshOwnTimer, bumpQueue, bumpQueueCommand,
  refreshQueueMessage, armTimer, clearTimer
};