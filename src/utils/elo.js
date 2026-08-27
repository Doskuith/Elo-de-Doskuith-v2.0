const { ELO_START, FIRST_GAME_FIXED, MAX_LOSS } = require('../config');

function calculateEloChange({ player, teamAvgElo, opponentAvgElo, won, draw, firstGame }) {
  if (draw) return 0;

  if (firstGame) {
    return won ? FIRST_GAME_FIXED : -FIRST_GAME_FIXED;
  }

  const diff = opponentAvgElo - teamAvgElo; // positivo = rival más fuerte
  const streak = player.streak || 0;

  if (won) {
    let base = 20 + diff / 20;
    base = Math.max(5, base);

    const streakBonus = streak > 0 ? Math.min(streak * 2, 15) : 0;
    let gain = base + streakBonus;

    if (diff < -100 && streak < 3) {
      gain = Math.max(4, gain * 0.35);
    }

    return Math.round(gain);
  }

  let base = 15 - diff / 25;
  const negStreak = streak < 0 ? Math.min(Math.abs(streak) * 2, 10) : 0;
  let loss = base + negStreak;
  loss = Math.min(Math.max(loss, 5), MAX_LOSS);
  return -Math.round(loss);
}

function avgElo(players) {
  if (!players.length) return ELO_START;
  return players.reduce((sum, p) => sum + p.elo, 0) / players.length;
}

function applyGameResult(guildData, team1Players, team2Players, outcome) {
  const changes = {};
  const team1Avg = avgElo(team1Players);
  const team2Avg = avgElo(team2Players);

  const process = (teamPlayers, teamAvg, oppAvg, won, draw) => {
    for (const p of teamPlayers) {
      const before = p.elo;
      const streakBefore = p.streak || 0;
      const firstGame = !p.firstGamePlayed;

      const delta = calculateEloChange({
        player: p,
        teamAvgElo: teamAvg,
        opponentAvgElo: oppAvg,
        won,
        draw,
        firstGame
      });

      p.elo = before + delta;
      p.gamesPlayed += 1;
      p.firstGamePlayed = true;

      if (draw) {
        p.draws += 1;
      } else if (won) {
        p.wins += 1;
        p.streak = streakBefore > 0 ? streakBefore + 1 : 1;
      } else {
        p.losses += 1;
        p.streak = streakBefore < 0 ? streakBefore - 1 : -1;
      }

      p.bestElo = Math.max(p.bestElo, p.elo);
      p.worstElo = Math.min(p.worstElo, p.elo);
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      p.worstStreak = Math.min(p.worstStreak, p.streak);

      changes[p.userId] = { before, after: p.elo, delta, streakBefore, streakAfter: p.streak };
    }
  };

  if (outcome === 'draw') {
    process(team1Players, team1Avg, team2Avg, false, true);
    process(team2Players, team2Avg, team1Avg, false, true);
  } else if (outcome === 'team1') {
    process(team1Players, team1Avg, team2Avg, true, false);
    process(team2Players, team2Avg, team1Avg, false, false);
  } else if (outcome === 'team2') {
    process(team1Players, team1Avg, team2Avg, false, false);
    process(team2Players, team2Avg, team1Avg, true, false);
  }

  return changes;
}

function revertGameResult(guildData, previousChanges) {
  for (const userId of Object.keys(previousChanges)) {
    const p = guildData.players[userId];
    if (!p) continue;
    const c = previousChanges[userId];
    p.elo = c.before;
    p.streak = c.streakBefore;
    p.gamesPlayed = Math.max(0, p.gamesPlayed - 1);
  }
}

module.exports = { calculateEloChange, applyGameResult, revertGameResult, avgElo };
