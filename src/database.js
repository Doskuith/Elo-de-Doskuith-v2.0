const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify({ guilds: {} }, null, 2));
}

function load() {
  ensureFile();
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function save(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function defaultGuild() {
  return {
    channels: {},          // { init, info_chat, submit, game_announcement, bans, queue }
    categoryId: null,
    adminRoleId: null,
    queueMessage: null,    // { channelId, messageId }
    nextGameId: 1,
    reusableGameIds: [],    // números de Game liberados por un draft cancelado (capitán AFK), a reutilizar antes de gastar uno nuevo
    players: {},           // userId -> playerObj
    queue: [],             // [{ userId, joinedAt }]
    games: {},             // gameId -> gameObj
    bans: {},               // userId -> { bannedBy, until, reason, mode }
    captainBlacklist: {},   // userId -> { bannedBy, reason, bannedAt } — nunca elegible como capitán
    modes: {},               // key -> { key, name, type, teams, playersPerTeam, totalPlayers, streakBoost, defaultRanks, pickSystem, createdAt, createdBy }
    vip: { tier: 'free', activatedAt: null, expiresAt: null, limitAlerted: false } // tier: 'free' | 'basic' | 'pro'
  };
}

function getGuild(guildId) {
  const db = load();
  if (!db.guilds[guildId]) {
    db.guilds[guildId] = defaultGuild();
    save(db);
  }
  // Compatibilidad hacia atrás: guilds guardados antes de que existiera esta
  // lista no la tienen todavía.
  if (!db.guilds[guildId].captainBlacklist) {
    db.guilds[guildId].captainBlacklist = {};
    save(db);
  }
  if (!db.guilds[guildId].reusableGameIds) {
    db.guilds[guildId].reusableGameIds = [];
    save(db);
  }
  if (!db.guilds[guildId].modes) {
    db.guilds[guildId].modes = {};
    save(db);
  }
  if (!db.guilds[guildId].vip) {
    db.guilds[guildId].vip = { tier: 'free', activatedAt: null, expiresAt: null, limitAlerted: false };
    save(db);
  }
  return db.guilds[guildId];
}

function saveGuild(guildId, guildData) {
  const db = load();
  db.guilds[guildId] = guildData;
  save(db);
}

function isInstalled(guildId) {
  const g = getGuild(guildId);
  return Boolean(g.channels && g.channels.init);
}

function defaultPlayer(userId, displayName) {
  return {
    userId,
    name: displayName,
    elo: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    gamesPlayed: 0,
    streak: 0,       // positivo = racha de wins, negativo = racha de losses
    bestStreak: 0,
    worstStreak: 0,
    bestElo: 0,
    worstElo: 0,
    firstGamePlayed: false,
    since: Date.now()
  };
}

function getOrCreatePlayer(guild, userId, fallbackName) {
  if (!guild.players[userId]) {
    guild.players[userId] = defaultPlayer(userId, fallbackName || userId);
  }
  return guild.players[userId];
}

/**
 * Si el jugador ya existe pero su nombre guardado quedó "roto" (es igual a su
 * propio ID de Discord, típicamente por haber sido agregado con /force_join
 * antes de que existiera un nombre real disponible), lo actualiza con
 * freshName. No pisa un nombre real ya establecido (ej. por /rename).
 */
function healPlayerName(guild, userId, freshName) {
  if (!freshName) return;
  const p = guild.players[userId];
  if (p && p.name === userId && freshName !== userId) {
    p.name = freshName;
  }
}

/**
 * Recorre todos los jugadores de este servidor cuyo nombre guardado quedó
 * "roto" (igual a su propio ID de Discord, por ejemplo por haber sido
 * agregados con /force_join cuando el bot no pudo resolver su apodo en su
 * momento) e intenta resolverlos ahora contra el guild real de Discord.
 * Devuelve true si sanó al menos un nombre (para saber si conviene guardar).
 */
async function healAllBrokenNames(discordGuild, guildData) {
  const brokenIds = Object.values(guildData.players)
    .filter(p => p.name === p.userId)
    .map(p => p.userId);
  if (!brokenIds.length) return false;

  let healedAny = false;
  for (const userId of brokenIds) {
    let member = discordGuild.members.cache.get(userId);
    if (!member) member = await discordGuild.members.fetch(userId).catch(() => null);
    if (!member) continue;
    const freshName = member.nickname || member.user.globalName || member.user.username;
    if (freshName && freshName !== userId) {
      guildData.players[userId].name = freshName;
      healedAny = true;
    }
  }
  return healedAny;
}

module.exports = {
  getGuild,
  saveGuild,
  isInstalled,
  defaultGuild,
  defaultPlayer,
  getOrCreatePlayer,
  healPlayerName,
  healAllBrokenNames
};