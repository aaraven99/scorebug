export const FANTASY_POSITIONS = Object.freeze(['QB', 'RB', 'FB', 'WR', 'TE']);
export const MAX_FANTASY_PLAYERS = 16;
const weights = {
  passing: { passingYards: .04, passingTouchdowns: 4, interceptions: -2, passingTwoPointConversions: 2 },
  rushing: { rushingYards: .1, rushingTouchdowns: 6, rushingTwoPointConversions: 2 },
  receiving: { receptions: 1, receivingYards: .1, receivingTouchdowns: 6, receivingTwoPointConversions: 2 },
  fumbles: { fumblesLost: -2 },
};
const round = points => Math.round(points * 100) / 100;

export function normalizeFantasyLineup(value) {
  const players = new Map();
  for (const player of Array.isArray(value) ? value : []) {
    if (!/^\d{1,24}$/.test(player?.id ?? '') || !/^\d{1,8}$/.test(player.teamId ?? '') || !FANTASY_POSITIONS.includes(player.position)
      || typeof player.name !== 'string' || !player.name.trim()) continue;
    players.set(String(player.id), { id: String(player.id), name: player.name.trim().slice(0, 90), teamId: String(player.teamId), position: player.position });
    if (players.size === MAX_FANTASY_PLAYERS) break;
  }
  return [...players.values()];
}

export function fantasyBoxPoints(summary, playerId) {
  // A participation row with a reported zero is different from no box score.
  let total = 0, reported = false;
  for (const group of summary?.playerStats || []) {
    const scoring = weights[group.key];
    if (!scoring) continue;
    const row = [...(group.away?.athletes || []), ...(group.home?.athletes || [])].find(item => item.player?.id === playerId);
    if (!row) continue;
    group.columns.forEach((column, index) => {
      const value = row.values?.[index];
      if (!Object.hasOwn(scoring, column.key) || !/^-?\d+(?:\.\d+)?$/.test(String(value ?? ''))) return;
      reported = true;
      total += Number(value) * scoring[column.key];
    });
  }
  return reported ? round(total) : null;
}

export function fantasyPlayPoints(event, role) {
  const yards = event.yardsGained;
  if (!Number.isFinite(yards) || !['pass', 'rush'].includes(event.playType)) return null;
  const td = event.kind === 'touchdown';
  if (role === 'passer') return round(yards * .04 + (td ? 4 : 0));
  return round(yards * .1 + Number(event.playType === 'pass') + (td ? 6 : 0));
}
