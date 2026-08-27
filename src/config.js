module.exports = {
  ELO_START: 0,
  FIRST_GAME_FIXED: 12,
  MAX_LOSS: 25,
  PICK_TIMEOUT_MS: 2 * 60 * 1000, // 2 minutos
  QUEUE_TIMEOUT_MS: 10 * 60 * 1000, // 10 minutos
  QUEUE_SIZE: 8,

  CHANNEL_KEYS: {
    INIT: 'init',
    INFO_CHAT: 'info_chat',
    SUBMIT: 'submit',
    GAME_ANNOUNCEMENT: 'game_announcement',
    BANS: 'bans',
    QUEUE: 'queue' // canal "4v4-solo" dentro de la categoría "Elo Queues"
  },

  CATEGORY_NAME: 'Elo Queues',
  QUEUE_CHANNEL_NAME: '4v4-solo',
  ADMIN_ROLE_NAME: 'Elo Admin',

  // Tiers de VIP: qué límites tiene cada servidor según lo que haya pagado.
  // Se activa a mano con /vip set (solo lo puede usar el dueño del bot).
  VIP_TIERS: {
    free:  { key: 'free',  label: 'Free',      maxPlayers: 200,      maxModes: 2,        priceUSD: 0 },
    basic: { key: 'basic', label: 'VIP Basic', maxPlayers: 300,      maxModes: 3,        priceUSD: 5 },
    pro:   { key: 'pro',   label: 'VIP Pro',   maxPlayers: Infinity, maxModes: Infinity, priceUSD: 12 }
  },
  VIP_DURATION_MS: 30 * 24 * 60 * 60 * 1000, // 1 mes

  COLOR_PRIMARY: 0x5865F2,
  COLOR_SUCCESS: 0x57F287,
  COLOR_DANGER: 0xED4245,
  COLOR_WARN: 0xFEE75C,

  // Sistema de rangos por elo. 8 rangos principales; los primeros 7 tienen
  // 3 sub-niveles (I, II, III) y "Pro" es el rango tope, único, sin sub-niveles.
  // El elo mínimo de cada sub-nivel es inclusive (>= min). Se puede reajustar
  // libremente sin tocar el resto del bot: todo pasa por src/utils/ranks.js.
  RANKS: [
    { key: 'bronce', name: 'Bronce', emoji: '🥉', color: 0xAD8A56,
      tiers: [{ label: 'I', min: 0 }, { label: 'II', min: 100 }, { label: 'III', min: 200 }] },
    { key: 'plata', name: 'Plata', emoji: '⚪', color: 0xC0C0C0,
      tiers: [{ label: 'I', min: 300 }, { label: 'II', min: 400 }, { label: 'III', min: 500 }] },
    { key: 'oro', name: 'Oro', emoji: '🟡', color: 0xFFD700,
      tiers: [{ label: 'I', min: 600 }, { label: 'II', min: 700 }, { label: 'III', min: 800 }] },
    { key: 'diamante', name: 'Diamante', emoji: '💎', color: 0x59D8E6,
      tiers: [{ label: 'I', min: 900 }, { label: 'II', min: 1000 }, { label: 'III', min: 1100 }] },
    { key: 'mitico', name: 'Mítico', emoji: '🔮', color: 0xB35CFF,
      tiers: [{ label: 'I', min: 1200 }, { label: 'II', min: 1300 }, { label: 'III', min: 1400 }] },
    { key: 'legendario', name: 'Legendario', emoji: '🔥', color: 0xFF7A1A,
      tiers: [{ label: 'I', min: 1500 }, { label: 'II', min: 1600 }, { label: 'III', min: 1700 }] },
    { key: 'maestro', name: 'Maestro', emoji: '👑', color: 0xFF3B6B,
      tiers: [{ label: 'I', min: 1800 }, { label: 'II', min: 1900 }, { label: 'III', min: 2000 }] },
    { key: 'pro', name: 'Pro', emoji: '🏆', color: 0xFFFFFF, min: 2100 }
  ],

  // Mapa de qué comando (nombre base) funciona en qué canal. 'any' = cualquier canal.
  COMMAND_CHANNEL_MAP: {
    queue: 'queue',
    force_join: 'queue',
    force_leave: 'queue',
    substitute: 'queue',
    revertir: 'submit',
    result: 'submit',
    stats: null, // se resuelve por subcomando en el propio handler
    reset_season: 'submit',
    ban: 'bans',
    bans: 'bans',
    captainban: 'bans',
    install: 'any',
    uninstall: 'any',
    help: 'any',
    rename: 'info_chat',
    dm: 'any',
    mode: 'init'
  }
};