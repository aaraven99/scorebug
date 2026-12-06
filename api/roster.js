import { normalizePlayer } from '../lib/nfl.mjs';
import { FAVORITE_TEAM_INDEX } from '../public/favorite-team-index.js';
import { FANTASY_POSITIONS } from '../public/fantasy-lineup.js';

const teams = new Map(FAVORITE_TEAM_INDEX.filter(team => team.leagueId === 'nfl').map(team => [team.id, team]));
const cache = new Map();

export function normalizeFantasyRoster(payload, team) {
  if (String(payload?.team?.id) !== team.id || !Array.isArray(payload.athletes)) throw new Error('Unexpected roster');
  const players = new Map();
  for (const group of payload.athletes) {
    if (!Array.isArray(group?.items)) continue;
    for (const athlete of group.items) {
      const player = normalizePlayer(athlete, [team], { teamId: team.id });
      if (player?.id && player.teamId === team.id && FANTASY_POSITIONS.includes(player.position)) players.set(player.id, player);
    }
  }
  return [...players.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function roster(team) {
  const saved = cache.get(team.id);
  if (saved && saved.expires > Date.now()) return saved.result;
  const result = (async () => {
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${team.id}/roster`, {
      signal: AbortSignal.timeout(6000), headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('Roster unavailable');
    return { teamId: team.id, players: normalizeFantasyRoster(await response.json(), team) };
  })();
  const entry = { expires: Date.now() + 300000, result };
  cache.set(team.id, entry);
  try { return await result; }
  catch (error) {
    if (cache.get(team.id) === entry) cache.delete(team.id);
    throw error;
  }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const send = (status, body) => {
    res.statusCode = status;
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
  };
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return send(405, { error: 'Use GET to read rosters.' });
  }
  const ids = new URL(req.url, 'http://localhost').searchParams.getAll('team');
  const team = ids.length === 1 && teams.get(ids[0]);
  if (!team) return send(400, { error: 'Choose one NFL team.' });
  try { return send(200, await roster(team)); }
  catch { return send(503, { error: 'ESPN’s roster is temporarily unavailable.' }); }
}
