// Diccionario mínimo para el /help traducible. El resto del bot vive en español fijo,
// pero toda la interfaz de texto pasa por aquí para poder ampliar el idioma a futuro
// sin tocar los comandos.
const STRINGS = {
  es: {
    help_title: 'Ayuda de Elo by Doskuith v1',
    help_desc: 'Lista de todos los comandos disponibles y qué hace cada uno.',
    lang_button: 'Idioma'
  },
  en: {
    help_title: 'Elo by Anddy v2 Help',
    help_desc: 'List of all available commands and what each one does.',
    lang_button: 'Language'
  },
  pt: {
    help_title: 'Ajuda do Elo by Anddy v2',
    help_desc: 'Lista de todos os comandos disponíveis e o que cada um faz.',
    lang_button: 'Idioma'
  },
  fr: {
    help_title: 'Aide de Elo by Anddy v2',
    help_desc: 'Liste de toutes les commandes disponibles et de leur fonction.',
    lang_button: 'Langue'
  }
};

const COMMAND_DESCRIPTIONS = {
  es: {
    '/queue': 'Baja el mensaje de la cola al final del canal, para que no se pierda entre otros mensajes.',
    '/force_join': 'Elo Admin: fuerza a uno o varios jugadores a unirse a la cola.',
    '/force_leave': 'Elo Admin: fuerza a uno o varios jugadores a salir de la cola.',
    '/substitute': 'Elo Admin: sustituye a un jugador de una partida pendiente por alguien fuera de la cola.',
    '/rename': 'Cambia el nombre con el que apareces en el bot. Solo en info_chat.',
    '/revertir': 'Elo Admin: revierte el resultado de cualquier partida del historial.',
    '/result show unfinished': 'Muestra las partidas pendientes de resultado, paginadas.',
    '/stats player': 'Muestra las estadísticas de un jugador.',
    '/stats leaderboard': 'Muestra la tabla de posiciones.',
    '/stats edit add-points': 'Elo Admin: suma puntos de elo a un jugador.',
    '/stats edit remove-points': 'Elo Admin: resta puntos de elo a un jugador.',
    '/reset_season': 'Solo el dueño del bot: reinicia TODO el elo/stats de todos los jugadores.',
    '/ban': 'Elo Admin: banea a un jugador (mención, tiempo, unidad, razón).',
    '/bans ban': 'Muestra si un jugador está baneado y por cuánto tiempo.',
    '/bans show': 'Muestra la lista completa de baneados.',
    '/bans clear': 'Elo Admin: limpia TODA la lista de baneados.',
    '/bans unban': 'Elo Admin: desbanea a un jugador específico.',
    '/install': 'Elo Admin: instala el bot en este servidor (crea canales y roles).',
    '/uninstall': 'Elo Admin: desinstala el bot de este servidor.',
    '/help': 'Muestra esta ayuda.',

    '/captainban add': 'Elo Admin: impide que un jugador sea elegido capitán en el draft (puede seguir jugando).',
    '/captainban remove': 'Elo Admin: permite de nuevo que un jugador sea capitán.',
    '/captainban show': 'Muestra la lista negra de capitanes (black captains list).',
    '/dm off': 'Desactiva los mensajes privados del bot (ej. avisos de "te toca pickear").',
    '/dm on': 'Vuelve a activar los mensajes privados del bot.',

  }
};
// en/pt/fr reutilizan las descripciones en español si no están traducidas todavía;
// esto evita romper el /help mientras se añaden más traducciones.
COMMAND_DESCRIPTIONS.en = COMMAND_DESCRIPTIONS.es;
COMMAND_DESCRIPTIONS.pt = COMMAND_DESCRIPTIONS.es;
COMMAND_DESCRIPTIONS.fr = COMMAND_DESCRIPTIONS.es;

function t(lang, key) {
  const l = STRINGS[lang] ? lang : 'es';
  return STRINGS[l][key] || STRINGS.es[key] || key;
}

function commandDescriptions(lang) {
  return COMMAND_DESCRIPTIONS[lang] || COMMAND_DESCRIPTIONS.es;
}

module.exports = { t, commandDescriptions, SUPPORTED_LANGS: ['es', 'en', 'pt', 'fr'] };