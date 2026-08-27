const { RANKS } = require('../config');

// Aplana RANKS (rangos con sub-niveles + "Pro" sin sub-niveles) en una sola
// lista ordenada por elo mínimo, para poder recorrerla de forma simple.
function buildFlatTiers() {
  const flat = [];
  for (const rank of RANKS) {
    if (rank.tiers) {
      for (const t of rank.tiers) {
        flat.push({
          rankKey: rank.key,
          name: rank.name,
          tierLabel: t.label,
          min: t.min,
          emoji: rank.emoji,
          color: rank.color
        });
      }
    } else {
      flat.push({
        rankKey: rank.key,
        name: rank.name,
        tierLabel: null,
        min: rank.min,
        emoji: rank.emoji,
        color: rank.color
      });
    }
  }
  return flat.sort((a, b) => a.min - b.min);
}

const FLAT_TIERS = buildFlatTiers();

function getRankForElo(elo) {
  let current = FLAT_TIERS[0];
  for (const tier of FLAT_TIERS) {
    if (elo >= tier.min) current = tier;
    else break;
  }
  return current;
}

function getNextTier(current) {
  const idx = FLAT_TIERS.findIndex(t => t.rankKey === current.rankKey && t.tierLabel === current.tierLabel);
  return FLAT_TIERS[idx + 1] || null;
}

function rankLabel(tier) {
  return tier.tierLabel ? `${tier.emoji} ${tier.name} ${tier.tierLabel}` : `${tier.emoji} ${tier.name}`;
}

/** Devuelve el rango actual, el siguiente (o null si ya es el tope), y el % de avance hacia el siguiente. */
function rankProgress(elo) {
  const current = getRankForElo(elo);
  const next = getNextTier(current);
  if (!next) return { current, next: null, pct: 100 };
  const span = next.min - current.min;
  const pct = span > 0 ? Math.min(100, Math.max(0, Math.round(((elo - current.min) / span) * 100))) : 100;
  return { current, next, pct };
}

function progressBar(pct, size = 10) {
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * size);
  return '█'.repeat(filled) + '░'.repeat(size - filled);
}

module.exports = { FLAT_TIERS, getRankForElo, getNextTier, rankLabel, rankProgress, progressBar };
