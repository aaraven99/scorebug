import { localTeamLogo } from './team-assets.js';
import { teamPalette } from './scorebug.js';
import { resolveThemeColor } from './game-theme.js';
import { sportFor } from './sports.js';

const escape = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const aliases = { WAS: 'WSH', JAC: 'JAX', LA: 'LAR' };
const abbreviation = (value) => aliases[String(value).toUpperCase()] || String(value).toUpperCase();

/** Schematic always puts the team with possession attacking to the right.
 * This does not infer the real stadium's camera direction or player positions.
 */
export function fieldSituation(game) {
  if (!game || game.phase !== 'live' || !game.possessionTeamId || !game.fieldPosition) return null;
  const offense = [game.away, game.home].find((team) => String(team?.id) === String(game.possessionTeamId));
  if (!offense) return null;
  const defense = offense === game.away ? game.home : game.away;
  const field = String(game.fieldPosition).trim();
  let progress;
  if (/^(?:50|50\s*(?:YD|YARD)?\s*LINE|MIDFIELD)$/i.test(field)) progress = 50;
  else {
    const match = /^([A-Z]{2,4})\s*(\d{1,2})$/i.exec(field);
    if (!match || Number(match[2]) > 50) return null;
    const team = abbreviation(match[1]);
    if (team === abbreviation(offense.abbreviation)) progress = Number(match[2]);
    else if (team === abbreviation(defense.abbreviation)) progress = 100 - Number(match[2]);
    else return null;
  }
  const distanceMatch = /&\s*(\d{1,2}|GOAL)\b/i.exec(game.downDistance || '');
  const firstDown = distanceMatch ? distanceMatch[1].toUpperCase() === 'GOAL' ? 100 : Math.min(100, progress + Number(distanceMatch[1])) : null;
  return { offense, defense, progress, firstDown, label: field, downDistance: game.downDistance || '' };
}

export function gameSurfaceColor(game, options = {}) {
  const { stale = false } = options;
  const color = resolveThemeColor(game, options.preferences || options, { stale });
  if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) return '#283039';
  // Darken light team colors so the white field marks stay legible.
  const channels = color.slice(1).match(/../g).map(channel => parseInt(channel, 16));
  const scale = 128 / Math.max(128, ...channels);
  return `#${channels.map(channel => Math.round(channel * scale).toString(16).padStart(2, '0')).join('')}`;
}

export function isRedZone(game) {
  if (sportFor(game) !== 'football') return false;
  const situation = fieldSituation(game);
  return Boolean(situation && situation.progress >= 80);
}

function endZone(team, side, x) {
  const paint = teamPalette(team || {}, side);
  const logo = localTeamLogo(team);
  const center = x + 45;
  const art = logo
    ? `<image href="${escape(logo)}" x="${center - 34}" y="102" width="68" height="68" preserveAspectRatio="xMidYMid meet" opacity=".98" filter="url(#field-logo-shadow)"/>`
    : '';
  const name = escape(team?.abbreviation || '—');
  return `<g class="field-endzone" data-team="${name}" style="--endzone-color:${paint.fill};--endzone-ink:${paint.ink}"><rect x="${x}" y="1" width="90" height="318" fill="${paint.fill}"/><path d="M${x + 3} 4h84v312h-84z" fill="none" stroke="#ffffff" stroke-opacity=".52" stroke-width="2"/>${art}<text class="endzone-label" x="${center}" y="191" text-anchor="middle">${name}</text></g>`;
}

/** Crisp, scalable 100-yard field with possession and first-down markers. */
export function renderField(game, options) {
  const situation = fieldSituation(game);
  if (!situation) {
    const phase = game?.phase;
    const label = phase === 'final' ? 'FINAL' : phase === 'halftime' ? 'HALFTIME' : phase === 'scheduled' ? 'BEFORE KICKOFF' : 'FIELD POSITION';
    const message = phase === 'final' ? 'The game is over. No live field position.' : phase === 'halftime' ? 'Field position returns when play resumes.' : phase === 'scheduled' ? 'The field updates once play begins.' : 'Waiting for a reported ball position.';
    return `<div class="field-unavailable"><span>${label}</span><p>${message}</p></div>`;
  }
  const { offense, defense, progress, firstDown, label } = situation;
  const x = (yards) => 90 + 10.2 * yards;
  const yardLines = Array.from({ length: 9 }, (_, index) => {
    const yards = (index + 1) * 10, lineX = x(yards), yard = yards <= 50 ? yards : 100 - yards;
    const major = yards === 50;
    return `<g class="yard-line${major ? ' yard-line--midfield' : ''}"><path d="M${lineX} 22V298"/><text x="${lineX}" y="52" text-anchor="middle">${yard}</text><text x="${lineX}" y="282" text-anchor="middle">${yard}</text></g>`;
  }).join('');
  const hashes = Array.from({ length: 19 }, (_, index) => {
    const point = x((index + 1) * 5);
    return `<path class="yard-hash" d="M${point} 115v12m0 56v12"/>`;
  }).join('');
  const progressX = x(progress), firstDownX = firstDown === null ? null : x(firstDown);
  const homeLogo = localTeamLogo(game.home);
  const midfieldLogo = homeLogo
    ? `<circle class="midfield-mark" cx="600" cy="160" r="76"/><image class="midfield-logo" href="${escape(homeLogo)}" x="548" y="108" width="104" height="104" preserveAspectRatio="xMidYMid meet" opacity=".3" filter="url(#field-logo-shadow)"/>`
    : '';
  const offenseSide = offense === game.away ? 'away' : 'home';
  const defenseSide = offenseSide === 'away' ? 'home' : 'away';
  return `<svg class="mini-field" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 320" role="img" aria-label="${escape(`${offense.abbreviation} ball at ${label}; schematic shows offense moving right`)}" preserveAspectRatio="xMidYMid meet"><defs><filter id="field-logo-shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="2.5" result="blur"/><feFlood flood-color="#000" flood-opacity=".85"/><feComposite in2="blur" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter><pattern id="field-turf" width="204" height="276" patternUnits="userSpaceOnUse"><rect width="102" height="276" fill="#ffffff" opacity=".035"/></pattern></defs><rect class="field-turf-base" style="fill:${gameSurfaceColor(game, options)}" x="1" y="1" width="1198" height="318" rx="8"/><rect x="90" y="22" width="1020" height="276" fill="url(#field-turf)"/>${endZone(offense, offenseSide, 1)}${endZone(defense, defenseSide, 1109)}<path class="field-boundary" d="M90 22V298M1110 22V298"/>${yardLines}${hashes}${midfieldLogo}${firstDownX !== null && firstDown !== progress ? `<path class="first-down-line" d="M${firstDownX} 20V300"/>` : ''}<path class="ball-line" d="M${progressX} 20V300"/><circle class="ball-marker" cx="${progressX}" cy="160" r="13"/><path class="ball-stitch" d="M${progressX - 5} 160h10m-3-4v8"/></svg>`;
}
