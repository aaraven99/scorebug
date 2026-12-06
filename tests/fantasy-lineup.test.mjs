import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeGameDetails } from '../lib/details.mjs';
import { normalizeFantasyRoster } from '../api/roster.js';
import { fantasyAthletes } from '../public/fantasy-activity.js';
import { fantasyBoxPoints, fantasyPlayPoints, normalizeFantasyLineup } from '../public/fantasy-lineup.js';

const summary = normalizeGameDetails(JSON.parse(readFileSync(new URL('./fixtures/espn-rich-v130.json', import.meta.url))).summary);

test('PPR totals use player IDs and reported ESPN box scores', () => {
  const passing = summary.playerStats.find(group => group.key === 'passing');
  const player = passing.away.athletes[0].player;
  assert.ok(Number.isFinite(fantasyBoxPoints(summary, player.id)));
  const synthetic = { playerStats: [
    { key: 'passing', columns: [{ key: 'passingYards' }, { key: 'passingTouchdowns' }, { key: 'interceptions' }],
      away: { athletes: [{ player, values: ['250', '2', '1'] }] } },
    { key: 'rushing', columns: [{ key: 'rushingYards' }, { key: 'rushingTouchdowns' }],
      away: { athletes: [{ player, values: ['10', '0'] }] } },
  ] };
  assert.equal(fantasyBoxPoints(synthetic, player.id), 17);
  assert.equal(fantasyBoxPoints(synthetic, '999999999'), null);
});

test('a passing play uses separate receiver and quarterback scoring without guessing yardage', () => {
  const play = summary.playByPlay.find(play => play.typeId === '67' && play.passer?.id && play.player?.id && play.yardsGained === 31);
  assert.ok(play, 'The recorded ESPN touchdown has an unambiguous passer and scorer');
  const event = { ...play, playType: 'pass', kind: 'touchdown' };
  const selected = fantasyAthletes(event, [play.player, play.passer]);
  assert.deepEqual(selected.map(item => item.role), ['scorer', 'passer']);
  assert.equal(fantasyPlayPoints(event, 'scorer'), 10.1);
  assert.equal(fantasyPlayPoints(event, 'passer'), 5.24);
  assert.equal(fantasyPlayPoints({ ...event, yardsGained: null }, 'scorer'), null);
  assert.deepEqual(fantasyAthletes({ ...event, kind: 'score' }, [play.player]), []);
});

test('lineups are bounded and roster results are verified against the requested NFL team', () => {
  const team = { id: '21', abbreviation: 'PHI' };
  const athlete = { id: '123', fullName: 'Test Receiver', position: { abbreviation: 'WR' } };
  const payload = { team: { id: '21' }, athletes: [{ items: [athlete, { ...athlete, id: '456', position: { abbreviation: 'OT' } }] }] };
  const roster = normalizeFantasyRoster(payload, team);
  assert.deepEqual(normalizeFantasyLineup([...roster, ...roster]), [{ id: '123', name: 'Test Receiver', position: 'WR', teamId: '21' }]);
  assert.throws(() => normalizeFantasyRoster(payload, { id: '2' }), /Unexpected roster/);
});
