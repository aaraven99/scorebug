import { sportFor } from './sports.js';

export const DEFAULT_THEME_MODE = 'possession';
export const DEFAULT_THEME_COLOR = '#245e46';
const HEX_COLOR = /^#[\da-f]{6}$/i;

export function normalizeThemeMode(value) {
  return ['possession', 'home', 'custom'].includes(value) ? value : DEFAULT_THEME_MODE;
}

export function normalizeThemeColor(value) {
  return typeof value === 'string' && HEX_COLOR.test(value) ? value.toLowerCase() : DEFAULT_THEME_COLOR;
}

function teamColor(team) {
  return typeof team?.color === 'string' && HEX_COLOR.test(team.color) ? team.color : null;
}

export function resolveThemeColor(game, preferences = {}, { stale = false } = {}) {
  const mode = normalizeThemeMode(preferences.themeMode);
  if (mode === 'custom') return normalizeThemeColor(preferences.themeColor);
  const possessionTeam = !stale && game?.phase === 'live' && game?.possessionTeamId
    ? [game.away, game.home].find(team => String(team?.id) === String(game.possessionTeamId))
    : null;
  const selected = mode === 'home' ? game?.home : possessionTeam || game?.home;
  return teamColor(selected) || DEFAULT_THEME_COLOR;
}

export function darkThemeSurface(color) {
  if (!HEX_COLOR.test(color || '')) return '#283039';
  const channels = color.slice(1).match(/../g).map(channel => parseInt(channel, 16));
  const scale = 128 / Math.max(128, ...channels);
  return `#${channels.map(channel => Math.round(channel * scale).toString(16).padStart(2, '0')).join('')}`;
}

export function applyGameTheme(target, game, preferences = {}, { stale = false } = {}) {
  if (!target) return;
  const color = resolveThemeColor(game, preferences, { stale });
  target.style.setProperty('--scorebug-theme-color', color);
  target.style.setProperty('--theme-accent', darkThemeSurface(color));
  target.style.setProperty('--team-surface', darkThemeSurface(color));
  target.dataset.themeMode = normalizeThemeMode(preferences.themeMode);
}

export function applyScorebugThemeFrame(target, game, preferences = {}, options = {}) {
  if (!target) return;
  applyGameTheme(target, game, preferences, options);
  target.classList.add('scorebug-theme-frame');
  const redZone = sportFor(game) === 'football'
    && preferences.redZoneAccent !== false
    && !options.stale
    && Boolean(options.redZone);
  target.dataset.redZone = String(redZone);
}
