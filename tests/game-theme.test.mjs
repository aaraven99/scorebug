import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGameTheme, darkThemeSurface, resolveThemeColor } from '../public/game-theme.js';
import { isRedZone } from '../public/field.js';
import { normalizePreferencePatch } from '../public/preferences-model.js';

function game(overrides = {}) {
  return {
    leagueId: 'nfl', sport: 'football', phase: 'live', possessionTeamId: 'away', fieldPosition: 'HME 20',
    away: { id: 'away', abbreviation: 'AWY', color: '#e31837' },
    home: { id: 'home', abbreviation: 'HME', color: '#013369' },
    ...overrides,
  };
}

test('theme mode follows possession or home, and saved custom colors override both', () => {
  const input = game();
  assert.equal(resolveThemeColor(input, { themeMode: 'possession' }), '#e31837');
  assert.equal(resolveThemeColor(input, { themeMode: 'home' }), '#013369');
  assert.equal(resolveThemeColor(input, { themeMode: 'possession' }, { stale: true }), '#013369');
  assert.equal(resolveThemeColor(input, { themeMode: 'custom', themeColor: '#22aaff' }), '#22aaff');
  assert.equal(resolveThemeColor(game({ phase: 'scheduled' }), { themeMode: 'possession' }), '#013369');
});

test('theme preferences are constrained to supported modes, hex colors, and booleans', () => {
  assert.deepEqual(normalizePreferencePatch({ themeMode: 'custom', themeColor: '#AABBCC', redZoneAccent: false }), {
    themeMode: 'custom', themeColor: '#aabbcc', redZoneAccent: false,
  });
  assert.deepEqual(normalizePreferencePatch({ themeMode: 'script', themeColor: 'url(x)' }), {
    themeMode: 'possession', themeColor: '#245e46',
  });
});

test('red-zone accent follows a reported football field position inside the opponent 20', () => {
  assert.equal(isRedZone(game({ fieldPosition: 'HME 20' })), true);
  assert.equal(isRedZone(game({ fieldPosition: 'HME 21' })), false);
  assert.equal(isRedZone(game({ fieldPosition: 'AWY 12' })), false);
  assert.equal(isRedZone(game({ fieldPosition: null })), false);
  assert.equal(isRedZone(game({ phase: 'final', fieldPosition: 'HOME 5' })), false);
  assert.equal(isRedZone(game({ leagueId: 'nba', sport: 'basketball', fieldPosition: 'HOME 5' })), false);
});

test('applied theme exposes a darkened surface color and can disable its red-zone frame', () => {
  const properties = new Map();
  const target = { style: { setProperty: (key, value) => properties.set(key, value) }, dataset: {}, classList: { add: value => { target.frame = value; } } };
  const input = game();
  applyGameTheme(target, input, { themeMode: 'home' });
  assert.equal(properties.get('--scorebug-theme-color'), '#013369');
  assert.equal(properties.get('--team-surface'), darkThemeSurface('#013369'));
  assert.equal(target.dataset.themeMode, 'home');
  applyGameTheme(target, input, { themeMode: 'custom', themeColor: '#ff0000' });
  assert.equal(properties.get('--scorebug-theme-color'), '#ff0000');
});
