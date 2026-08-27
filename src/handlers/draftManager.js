const { getGuild, saveGuild } = require('../database');
const { displayName } = require('../utils/names');
const { draftEmbed, draftButtons, errorEmbed } = require('../utils/embeds');
const { PICK_TIMEOUT_MS, QUEUE_SIZE } = require('../config');

const pickTimers = new Map(); // `${guildId}_${gameId}` -> Timeout

// El número de la próxima Game: si hay uno liberado por un draft cancelado
// (capitán AFK), se reutiliza ese antes de gastar uno nuevo. peekNextGameId
// no consume nada, solo sirve para mostrarlo en la vista previa de la cola.
function peekNextGameId(guildData) {
  if (guildData.reusableGameIds && guildData.reusableGameIds.length > 0) {
    return guildData.reusableGameIds[0];
  }
  return guildData.nextGameId;
}

function takeNextGameId(guildData) {
  if (guildData.reusableGameIds && guildData.reusableGameIds.length > 0) {
    return guildData.reusableGameIds.shift();
  }
  return guildData.nextGameId++;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Draft "clásico" (snake), generalizado a cualquier cantidad de equipos.
 * Cada capitán ya tiene 1 jugador (a sí mismo), así que faltan
 * playersPerTeam-1 rondas. Ronda impar: orden derecho (0,1,2...). Ronda par:
 * orden invertido. Para 2 equipos x 4 jugadores da exactamente [0,1,1,0,0,1]
 * — el mismo patrón 1-2-2-1(+auto) que ya usaba el bot antes de generalizarse.
 */
function buildPickSequenceClassic(teamsCount, playersPerTeam) {
  const rounds = playersPerTeam - 1;
  const sequence = [];
  for (let r = 0; r < rounds; r++) {
    const order = Array.from({ length: teamsCount }, (_, t) => t);
    if (r % 2 === 1) order.reverse();
    sequence.push(...order);
  }
  return sequence;
}

/**
 * Draft "pick único": cada capitán elige exactamente 1 jugador por turno,
 * siempre en el mismo orden (0,1,2...,0,1,2...), sin dobles picks nunca.
 */
function buildPickSequenceSingle(teamsCount, playersPerTeam) {
  const rounds = playersPerTeam - 1;
  const sequence = [];
  for (let r = 0; r < rounds; r++) {
    for (let t = 0; t < teamsCount; t++) sequence.push(t);
  }
  return sequence;
}

function buildPickSequence(teamsCount, playersPerTeam, pickSystem) {
  if (pickSystem === 'single') return buildPickSequenceSingle(teamsCount, playersPerTeam);
  return buildPickSequenceClassic(teamsCount, playersPerTeam);
}

// Mantiene team1/team2/captain1/captain2 sincronizados con teams[]/captains[]
// para que el resto del bot (resultManager, embeds de resultados, anuncios)
// siga funcionando sin cambios mientras solo se usen 2 equipos, que es el
// único caso que existe hoy en producción.
function syncLegacyFields(game) {
  if (game.teamsCount === 2) {
    game.captain1 = game.captains[0];
    game.captain2 = game.captains[1];
    game.team1 = game.teams[0];
    game.team2 = game.teams[1];
  }
}

async function startDraft(client, guildId, options = {}) {
  const modeKey = options.modeKey || null;
  const teamsCount = options.teamsCount || 2;
  const playersPerTeam = options.playersPerTeam || (QUEUE_SIZE / 2);
  const pickSystem = options.pickSystem || 'classic';
  const totalPlayers = teamsCount * playersPerTeam;

  const guildData = getGuild(guildId);
  const store = modeKey ? guildData.modes[modeKey] : guildData;
  if (modeKey && !store.queue) store.queue = [];
  const queueChannelId = modeKey ? store.channelId : guildData.channels.queue;

  const players = store.queue.slice(0, totalPlayers).map(q => q.userId);
  store.queue = store.queue.slice(totalPlayers);

  const shuffled = shuffle(players);

  // Los jugadores en captainBlacklist nunca son elegidos como capitanes
  // (pero sí pueden ser pickeados normalmente como jugadores). Si por algún
  // motivo no hay suficientes elegibles para cubrir todos los equipos, se
  // ignora la restricción solo para esta partida así el draft no se traba.
  const blacklist = guildData.captainBlacklist || {};
  const eligibleForCaptain = shuffled.filter(id => !blacklist[id]);
  const captainPool = eligibleForCaptain.length >= teamsCount ? eligibleForCaptain : shuffled;

  const captains = captainPool.slice(0, teamsCount);
  const remainingPlayers = shuffled.filter(id => !captains.includes(id));
  const teams = captains.map(id => [id]);
  const pickSequence = buildPickSequence(teamsCount, playersPerTeam, pickSystem);

  const gameId = takeNextGameId(guildData);
  const game = {
    id: gameId,
    status: 'drafting',
    modeKey,
    teamsCount,
    playersPerTeam,
    pickSystem,
    captains,
    teams,
    remainingPlayers,
    pickSequence,
    pickIndex: 0,
    currentCaptain: captains[pickSequence[0]],
    threadId: null,
    pickDeadline: null,
    votes: { team1: [], team2: [], draw: [], cancel: [] },
    createdAt: Date.now()
  };
  syncLegacyFields(game);
  guildData.games[gameId] = game;
  saveGuild(guildId, guildData);

  // Se arma el timer (y su deadline, para mostrar la cuenta regresiva) antes
  // de publicar el primer embed del draft.
  armPickTimer(client, guildId, gameId);

  const channel = await client.channels.fetch(queueChannelId).catch(() => null);
  if (!channel) return;

  const thread = await channel.threads.create({
    name: `Game n°${gameId}`,
    autoArchiveDuration: 1440,
    reason: 'Draft de partida'
  }).catch(() => null);

  if (thread) {
    const gd = getGuild(guildId);
    const g = gd.games[gameId];
    if (g) {
      g.threadId = thread.id;
      saveGuild(guildId, gd);
    }
    await thread.send({ content: players.map(id => `<@${id}>`).join(' ') });
    await postDraftState(client, guildId, gameId);
  }

  // Aviso por DM al primer capitán
  const firstCaptain = captains[pickSequence[0]];
  const cap = await client.users.fetch(firstCaptain).catch(() => null);
  if (cap) {
    const p = guildData.players[firstCaptain];
    if (!p || !p.dmTagDisabled) {
      await cap.send(`Te tocó pickear en la Game n°${gameId}. Ve al hilo del servidor para elegir a tu jugador.`).catch(() => {});
    }
  }
}

async function postDraftState(client, guildId, gameId) {
  const guildData = getGuild(guildId);
  const game = guildData.games[gameId];
  if (!game || !game.threadId) return;
  const thread = await client.channels.fetch(game.threadId).catch(() => null);
  if (!thread) return;

  const embed = draftEmbed(guildData, game);
  const components = draftButtons(guildData, game);
  await thread.send({ embeds: [embed], components });
}

function armPickTimer(client, guildId, gameId) {
  const key = `${guildId}_${gameId}`;
  if (pickTimers.has(key)) clearTimeout(pickTimers.get(key));

  const guildData = getGuild(guildId);
  const game = guildData.games[gameId];
  if (game) {
    game.pickDeadline = Date.now() + PICK_TIMEOUT_MS;
    saveGuild(guildId, guildData);
  }

  const t = setTimeout(() => handlePickTimeout(client, guildId, gameId), PICK_TIMEOUT_MS);
  pickTimers.set(key, t);
}

function clearPickTimer(guildId, gameId) {
  const key = `${guildId}_${gameId}`;
  if (pickTimers.has(key)) {
    clearTimeout(pickTimers.get(key));
    pickTimers.delete(key);
  }
}

/**
 * Se dispara cuando un capitán no pickea a tiempo. Ya no se auto-pickea:
 * se considera al capitán AFK, se cancela ese draft, y los otros 7
 * jugadores (todos menos el capitán AFK) vuelven a la cola para que se
 * arme una partida nueva en cuanto se complete el cupo de 8 de nuevo.
 */
async function handlePickTimeout(client, guildId, gameId) {
  const guildData = getGuild(guildId);
  const game = guildData.games[gameId];
  if (!game || game.status !== 'drafting') return;

  const afkCaptainId = game.currentCaptain;
  const afkName = displayName(guildData, afkCaptainId);
  const others = [...game.teams.flat(), ...game.remainingPlayers].filter(id => id !== afkCaptainId);

  game.status = 'cancelled';
  game.cancelReason = 'afk_captain';
  clearPickTimer(guildId, gameId);

  // Esta Game prácticamente no se jugó (nadie completó el draft), así que
  // su número se libera para la próxima partida en vez de quemarse.
  guildData.reusableGameIds = guildData.reusableGameIds || [];
  guildData.reusableGameIds.push(gameId);

  // Re-encolar a los otros, reiniciando su tiempo de inactividad en la cola
  // del modo correspondiente (o la cola de siempre, si es una game legacy).
  const store = game.modeKey ? guildData.modes[game.modeKey] : guildData;
  const now = Date.now();
  store.queue = store.queue.filter(q => !others.includes(q.userId));
  store.queue = [...others.map(userId => ({ userId, joinedAt: now })), ...store.queue];
  saveGuild(guildId, guildData);

  const thread = await client.channels.fetch(game.threadId).catch(() => null);
  if (thread) {
    await thread.send({
      content: `⏱️ **${afkName}** no pickeó a tiempo y quedó AFK. La Game n°${gameId} fue cancelada — los otros ${others.length} jugadores volvieron a la cola.`
    });
  }

  // Requiere queueManager solo acá adentro para evitar el require circular
  // (queueManager ya requiere draftManager arriba).
  const queueManager = require('./queueManager');
  for (const userId of others) {
    queueManager.armTimer(client, guildId, null, userId, game.modeKey);
  }
  await queueManager.refreshQueueMessage(
    client,
    guildId,
    `${afkName} estaba AFK y fue removido de la Game n°${gameId}. La cola se re-formó con los otros ${others.length} jugadores.`,
    false,
    game.modeKey
  );

  const refreshed = getGuild(guildId);
  const refreshedStore = game.modeKey ? refreshed.modes[game.modeKey] : refreshed;
  const totalNeeded = game.modeKey ? refreshedStore.totalPlayers : QUEUE_SIZE;
  if (refreshedStore.queue.length >= totalNeeded) {
    await startDraft(client, guildId, game.modeKey ? {
      modeKey: game.modeKey,
      teamsCount: refreshedStore.teamsCount,
      playersPerTeam: refreshedStore.playersPerTeam,
      pickSystem: refreshedStore.pickSystem
    } : {});
  }
}

async function resolvePick(client, guildId, gameId, pickedUserId, wasAuto = false) {
  const guildData = getGuild(guildId);
  const game = guildData.games[gameId];
  if (!game || game.status !== 'drafting') return;

  const teamIndex = game.pickSequence[game.pickIndex];
  game.teams[teamIndex].push(pickedUserId);
  game.remainingPlayers = game.remainingPlayers.filter(id => id !== pickedUserId);
  game.pickIndex += 1;

  if (game.pickIndex >= game.pickSequence.length) {
    // Si por algún motivo queda 1 jugador suelto (no debería pasar con la
    // secuencia generalizada, pero se cubre por las dudas), se lo asigna al
    // último equipo que pickeó.
    if (game.remainingPlayers.length === 1) {
      const lastTeamIndex = game.pickSequence[game.pickSequence.length - 1];
      game.teams[lastTeamIndex].push(game.remainingPlayers[0]);
      game.remainingPlayers = [];
    }
    syncLegacyFields(game);
    game.status = 'pending';
    game.currentCaptain = null;
    game.pickDeadline = null;
    clearPickTimer(guildId, gameId);
    saveGuild(guildId, guildData);

    const thread = await client.channels.fetch(game.threadId).catch(() => null);
    if (thread) {
      await thread.send({ content: '✅ Draft terminado. El equipo quedó armado.' });
    }

    const { postResultVote } = require('./resultManager');
    await postResultVote(client, guildId, gameId);
    return;
  }

  const nextTeamIndex = game.pickSequence[game.pickIndex];
  game.currentCaptain = game.captains[nextTeamIndex];
  syncLegacyFields(game);
  saveGuild(guildId, guildData);

  armPickTimer(client, guildId, gameId);
  await postDraftState(client, guildId, gameId);

  const nextCaptainUser = await client.users.fetch(game.currentCaptain).catch(() => null);
  if (nextCaptainUser) {
    const p = guildData.players[game.currentCaptain];
    if (!p || !p.dmTagDisabled) {
      await nextCaptainUser.send(`Te toca pickear en la Game n°${gameId}.`).catch(() => {});
    }
  }
}

module.exports = { startDraft, resolvePick, armPickTimer, clearPickTimer, peekNextGameId };