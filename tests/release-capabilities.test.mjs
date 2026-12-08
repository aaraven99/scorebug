import test from 'node:test';
import assert from 'node:assert/strict';
import capabilities from '../public/release-capabilities.json' with { type: 'json' };
import { ENABLED_LEAGUE_IDS, ENABLED_SCOREBUG_STYLE_IDS, MAX_CUSTOM_DESIGNS, MAX_MULTIVIEW_GAMES } from '../public/release-capabilities.js';
import { LEAGUES, SUPPORTED_LEAGUES, getSupportedLeague } from '../public/sports.js';
import { SCOREBUG_STYLES, SUPPORTED_SCOREBUG_STYLES } from '../public/scorebug-styles.js';
import { normalizePreferencePatch } from '../public/preferences-model.js';
import { validateSupportedLeague } from '../lib/sports.mjs';

test('the release capability model is the only public league and built-in style allowlist', () => {
  assert.deepEqual(ENABLED_LEAGUE_IDS, ['nfl', 'nba', 'cfb']);
  assert.deepEqual(ENABLED_SCOREBUG_STYLE_IDS, ['nfl-blades']);
  assert.deepEqual(SUPPORTED_LEAGUES.map(league => league.id), ENABLED_LEAGUE_IDS);
  assert.deepEqual(SUPPORTED_SCOREBUG_STYLES.map(style => style.id), ENABLED_SCOREBUG_STYLE_IDS);
  assert.equal(LEAGUES.length > ENABLED_LEAGUE_IDS.length, true, 'historical provider catalog remains available for renderer regression tests');
  assert.equal(SCOREBUG_STYLES.length > ENABLED_SCOREBUG_STYLE_IDS.length, true, 'historical style catalog remains available for renderer regression tests');
  assert.deepEqual(capabilities.platforms.nativeDesktop, ['win32']);
  assert.deepEqual(capabilities.platforms.web, ['chromium', 'webkit', 'safari', 'ios', 'ipados']);
  assert.equal(MAX_MULTIVIEW_GAMES, 4);
  assert.equal(MAX_CUSTOM_DESIGNS, 12);
});

test('active preferences and server requests reject unfinished league and style selections', () => {
  for (const id of ENABLED_LEAGUE_IDS) {
    assert.equal(getSupportedLeague(id)?.id, id);
    assert.equal(validateSupportedLeague(id), id);
  }
  for (const id of ['mlb', 'nhl', 'f1', 'epl', 'cbb']) {
    assert.equal(getSupportedLeague(id), null);
    assert.throws(() => validateSupportedLeague(id), error => error.statusCode === 400 && error.code === 'INVALID_LEAGUE');
  }
  assert.deepEqual(normalizePreferencePatch({ leagueId: 'f1', gameId: 'f1:401000001', styleId: 'f1-rounded-tower' }), {
    leagueId: 'nfl', gameId: null, styleId: 'nfl-blades',
  });
});

test('floating boards stay capped at four unique, league-scoped games', () => {
  const games = Array.from({ length: 5 }, (_, index) => ({ leagueId: 'nba', gameId: `nba:${index + 1}`, date: null }));
  const normalized = normalizePreferencePatch({ floatingGames: games }).floatingGames;
  assert.equal(normalized.length, 4);
  assert.deepEqual(normalizePreferencePatch({ floatingGames: [games[0], games[0]] }).floatingGames, [games[0]]);
  assert.deepEqual(normalizePreferencePatch({ floatingGames: [{ leagueId: 'mlb', gameId: 'mlb:1' }] }).floatingGames, []);
});
