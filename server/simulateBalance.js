// 400-Match Bot Balance Simulator (100 games each for 2, 4, 6, and 8 players)
import { GameRoom } from './gameEngine.js';
import { PHASES } from '../shared/protocol.js';

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function simulateBatch(playerCount, games = 100) {
  const roundsList = [];
  const firstBankruptRounds = [];
  const victoryCounts = {};
  let infiniteLoops = 0;

  for (let g = 0; g < games; g++) {
    const room = new GameRoom({ roomCode: `SIM${playerCount}_${g}` });
    const host = room.addPlayer({ name: 'Bot1', isBot: true });
    for (let p = 1; p < playerCount; p++) {
      room.addPlayer({ name: `Bot${p + 1}`, isBot: true });
    }
    room.startGame(host.playerId);

    let firstBankrupt = null;
    let steps = 0;
    const MAX_STEPS = 4000;

    while (room.phase !== PHASES.GAME_OVER && steps < MAX_STEPS) {
      const r = room.runBotStep();
      if (!r.acted) {
        infiniteLoops += 1;
        break;
      }
      steps += 1;
      if (firstBankrupt === null && room.players.some((pl) => pl.bankrupt)) {
        firstBankrupt = room.roundNumber;
      }
    }

    if (room.phase !== PHASES.GAME_OVER) {
      infiniteLoops += 1;
    } else {
      roundsList.push(room.roundNumber);
      if (firstBankrupt !== null) firstBankruptRounds.push(firstBankrupt);
      const vt = room.victoryType || 'unknown';
      victoryCounts[vt] = (victoryCounts[vt] || 0) + 1;
    }
  }

  const avgRounds = roundsList.reduce((a, b) => a + b, 0) / Math.max(1, roundsList.length);
  const medRounds = median(roundsList);
  const avgFirstBankrupt = firstBankruptRounds.length
    ? firstBankruptRounds.reduce((a, b) => a + b, 0) / firstBankruptRounds.length
    : 0;
  // Estimate human play duration (~14s avg per active player turn)
  const estMinutes = (avgRounds * playerCount * 0.72 * 14) / 60;

  return {
    playerCount,
    games,
    completed: roundsList.length,
    infiniteLoops,
    avgRounds: Number(avgRounds.toFixed(1)),
    medRounds: Number(medRounds.toFixed(1)),
    estMinutes: Number(estMinutes.toFixed(1)),
    avgFirstBankrupt: Number(avgFirstBankrupt.toFixed(1)),
    victoryCounts,
  };
}

const results = [2, 4, 6, 8].map((n) => simulateBatch(n, 100));
console.log('=== KAOSPOLY v2 — 400-MATCH BALANCE SIMULATION ===');
for (const r of results) {
  console.log(
    `${r.playerCount}P | Completed: ${r.completed}/${r.games} | Loops: ${r.infiniteLoops} | Avg Rounds: ${r.avgRounds} (Med: ${r.medRounds}) | Est: ~${r.estMinutes} dk | 1st Bankrupt: R${r.avgFirstBankrupt} | Victories:`,
    JSON.stringify(r.victoryCounts)
  );
}
