import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFloatingGames, normalizePreferencePatch } from '../public/preferences-model.js';

test('floating scorebug games are supported, unique, dated, and capped at four', () => {
  const games = normalizeFloatingGames([
    { leagueId: 'nfl', gameId: '401700001' },
    { leagueId: 'nba', gameId: 'nba:401700002', date: '20261206' },
    { leagueId: 'cfb', gameId: 'cfb:401700003' },
    { leagueId: 'nfl', gameId: '401700001', date: '20261206' },
    { leagueId: 'nfl', gameId: '401700001' },
    { leagueId: 'mlb', gameId: 'mlb:401700004' },
    { leagueId: 'nba', gameId: 'cfb:401700005' },
  ]);
  assert.deepEqual(games, [
    { leagueId: 'nfl', gameId: '401700001', date: null },
    { leagueId: 'nba', gameId: 'nba:401700002', date: '20261206' },
    { leagueId: 'cfb', gameId: 'cfb:401700003', date: null },
    { leagueId: 'nfl', gameId: '401700001', date: '20261206' },
  ]);
  assert.deepEqual(normalizePreferencePatch({ floatingGames: games }).floatingGames, games);
});

test('invalid floating game lists normalize to an empty saved board', () => {
  assert.deepEqual(normalizeFloatingGames('bad'), []);
  assert.deepEqual(normalizeFloatingGames([{ leagueId: 'cfb', gameId: '401700001' }, { leagueId: 'nfl', gameId: 'bad:id' }]), []);
  assert.deepEqual(normalizePreferencePatch({ floatingGames: null }), { floatingGames: [] });
});
