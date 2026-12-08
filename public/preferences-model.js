import { normalizeFantasyLineup } from './fantasy-lineup.js';
import { DEFAULT_STYLE, SUPPORTED_SCOREBUG_STYLES } from './scorebug-styles.js';
import { SUPPORTED_LEAGUES, getSupportedLeague } from './sports.js';
import { normalizeThemeColor, normalizeThemeMode } from './game-theme.js';
import { MAX_MULTIVIEW_GAMES } from './release-capabilities.js';

const ID = /^(?:\d{1,15}|(?:thescore|fox)-\d{1,15}|[a-z][a-z0-9.-]{0,39}:[a-zA-Z0-9_-]{1,48})$/;
const LEAGUE = /^[a-z][a-z0-9.-]{0,39}$/;
const STYLE = /^[a-z][a-z0-9-]{0,79}$/;
const STYLE_IDS = new Set(SUPPORTED_SCOREBUG_STYLES.map(style => style.id));
const shortText = (value, length = 100) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, length) : '';
export const DEFAULT_LEAGUE_ID = 'nfl';
export const DEFAULT_RACING_ROWS = 6;
export const MIN_RACING_ROWS = 3;
export const MAX_RACING_ROWS = 60;
export function normalizeRacingRows(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_RACING_ROWS, Math.max(MIN_RACING_ROWS, Math.round(value)))
    : DEFAULT_RACING_ROWS;
}
export function validLeagueId(value) { return typeof value === 'string' && LEAGUE.test(value); }
export function supportedGameId(value) { return typeof value === 'string' && ID.test(value); }
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{8}$/.test(value)) return false;
  const iso = `${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,10) === iso;
}
export function leagueOfId(value) { return typeof value === 'string' && value.includes(':') ? value.slice(0, value.indexOf(':')) : 'nfl'; }
export function gameLeague(game) { return validLeagueId(game?.leagueId) ? game.leagueId : leagueOfId(game?.id); }
export function safeLogo(value) {
  if (typeof value !== 'string') return null;
  if (/^\/(?:assets\/teams|logos(?:\/[a-z0-9-]+)?)\/[a-z0-9-]+\.(?:svg|png)$/i.test(value)) return value;
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'a.espncdn.com' && !u.username && !u.password && !u.port ? u.href : null; } catch { return null; }
}
export function normalizeFavorites(value) {
  const result = [], seen = new Set();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || !validLeagueId(item.leagueId) || typeof item.teamId !== 'string' || !/^(?:\d{1,15}|[a-z][a-z0-9.-]{0,39}:[a-zA-Z0-9_-]{1,48})$/.test(item.teamId)) continue;
    if (item.leagueId === 'nfl' ? !/^\d{1,15}$/.test(item.teamId) : !item.teamId.startsWith(`${item.leagueId}:`)) continue;
    const key = `${item.leagueId}/${item.teamId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ leagueId: item.leagueId, teamId: item.teamId, name: shortText(item.name), abbreviation: shortText(item.abbreviation, 16), logo: safeLogo(item.logo), color: /^#[\da-f]{6}$/i.test(item.color || '') ? item.color : null });
    if (result.length >= 64) break;
  }
  return result;
}
export function normalizeFavoriteStyleIds(value) {
  const result = [], seen = new Set();
  for (const id of Array.isArray(value) ? value : []) {
    if (typeof id !== 'string' || !STYLE_IDS.has(id) || seen.has(id)) continue;
    seen.add(id); result.push(id);
    if (result.length === STYLE_IDS.size) break;
  }
  return result;
}
export function normalizeFavoriteLeagueIds(value) {
  const result = [], seen = new Set();
  for (const id of Array.isArray(value) ? value : []) {
    if (typeof id !== 'string' || !getSupportedLeague(id) || seen.has(id)) continue;
    seen.add(id); result.push(id);
    if (result.length === SUPPORTED_LEAGUES.length) break;
  }
  return result;
}
export function normalizeFloatingGames(value) {
  const result = [], seen = new Set();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== 'object' || !getSupportedLeague(item.leagueId)
      || !supportedGameId(item.gameId) || leagueOfId(item.gameId) !== item.leagueId) continue;
    const date = validDate(item.date) ? item.date : null;
    const key = `${item.leagueId}/${item.gameId}/${date || 'current'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ leagueId: item.leagueId, gameId: item.gameId, date });
    if (result.length === MAX_MULTIVIEW_GAMES) break;
  }
  return result;
}
export function normalizeFloatingLayout(value) {
  return value === 'stacked' ? 'stacked' : 'side-by-side';
}
export function normalizeAppearanceMode(value) {
  return ['system', 'light', 'dark'].includes(value) ? value : 'system';
}
export function normalizePreferencePatch(patch = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {};
  const result = {};
  if (Object.hasOwn(patch, 'leagueId') && validLeagueId(patch.leagueId)) result.leagueId = getSupportedLeague(patch.leagueId)?.id || DEFAULT_LEAGUE_ID;
  if (Object.hasOwn(patch, 'styleId') && typeof patch.styleId === 'string' && STYLE.test(patch.styleId)) result.styleId = DEFAULT_STYLE;
  if (Object.hasOwn(patch, 'fantasyLineup')) result.fantasyLineup = normalizeFantasyLineup(patch.fantasyLineup);
  if (Object.hasOwn(patch, 'favorites')) result.favorites = normalizeFavorites(patch.favorites).filter(item => getSupportedLeague(item.leagueId));
  if (Object.hasOwn(patch, 'favoriteStyleIds')) result.favoriteStyleIds = normalizeFavoriteStyleIds(patch.favoriteStyleIds);
  if (Object.hasOwn(patch, 'favoriteLeagueIds')) result.favoriteLeagueIds = normalizeFavoriteLeagueIds(patch.favoriteLeagueIds);
  if (Object.hasOwn(patch, 'floatingGames')) result.floatingGames = normalizeFloatingGames(patch.floatingGames);
  if (Object.hasOwn(patch, 'floatingLayout')) result.floatingLayout = normalizeFloatingLayout(patch.floatingLayout);
  if (Object.hasOwn(patch, 'gameId')) result.gameId = supportedGameId(patch.gameId) && getSupportedLeague(leagueOfId(patch.gameId)) && (!result.leagueId || patch.leagueId === leagueOfId(patch.gameId)) ? patch.gameId : null;
  if (Object.hasOwn(patch, 'date')) result.date = validDate(patch.date) ? patch.date : null;
  if (Object.hasOwn(patch, 'team')) result.team = typeof patch.team === 'string' && /^[A-Z]{2,4}$/.test(patch.team) ? patch.team : null;
  if (typeof patch.scale === 'number' && Number.isFinite(patch.scale)) result.scale = Math.min(1.8, Math.max(0.65, patch.scale));
  if (Object.hasOwn(patch, 'themeMode')) result.themeMode = normalizeThemeMode(patch.themeMode);
  if (Object.hasOwn(patch, 'themeColor')) result.themeColor = normalizeThemeColor(patch.themeColor);
  if (Object.hasOwn(patch, 'appearanceMode')) result.appearanceMode = normalizeAppearanceMode(patch.appearanceMode);
  else if (typeof patch.darkMode === 'boolean') result.appearanceMode = patch.darkMode ? 'dark' : 'light';
  if (typeof patch.racingRows === 'number' && Number.isFinite(patch.racingRows)) result.racingRows = normalizeRacingRows(patch.racingRows);
  if (['horizontal', 'vertical'].includes(patch.orientation)) result.orientation = patch.orientation;
  if (Object.hasOwn(patch,'anchor') && patch.anchor === null) result.anchor = null;
  if (/^(?:top|bottom)-(?:left|center|right)$|^middle-(?:left|right)$|^center$/.test(patch.anchor || '')) result.anchor = patch.anchor;
  for (const key of ['snapEnabled', 'locked', 'styleAuto', 'darkMode', 'autoFavoriteTeams', 'autoStartFavoriteGames', 'showTaskbarScore', 'redZoneAccent']) if (typeof patch[key] === 'boolean') result[key] = patch[key];
  if (['top', 'bottom'].includes(patch.contentAlignment)) result.contentAlignment = patch.contentAlignment;
  return result;
}
export function matchesFavorite(game, favorites) {
  const leagueId = gameLeague(game);
  const ids = new Set([game?.away?.id, game?.home?.id, ...(Array.isArray(game?.entries) ? game.entries.flatMap(e => [e.team?.id, e.athlete?.id, e.id]) : [])].filter(Boolean).map(String));
  return normalizeFavorites(favorites).some(item => item.leagueId === leagueId && ids.has(item.teamId));
}
