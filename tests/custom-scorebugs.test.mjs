import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_SCOREBUGS_KEY, DEFAULT_CUSTOM_SCOREBUG, MAX_CUSTOM_SCOREBUGS,
  normalizeCustomScorebug, normalizeCustomScorebugState, readCustomScorebugState,
  saveCustomScorebugState, customScorebugTheme,
} from '../public/custom-scorebugs.js';
import { renderScorebug } from '../public/scorebug.js';
import { referenceForLeague } from '../public/sport-fixtures.js';

function storageMock(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test('custom designs sanitize fields and cap saved designs at twelve', () => {
  const state = normalizeCustomScorebugState({
    activeId: 'custom-good-id',
    designs: Array.from({ length: MAX_CUSTOM_SCOREBUGS + 3 }, (_, index) => ({
      id: index === 0 ? 'custom-good-id' : `custom-design-${index}`, name: index === 0 ? '<script>\nX' : `Design ${index}`,
      awayColor: 'url(javascript:alert(1))', homeColor: '#ABCDEF', shape: 'unknown', font: 'remote',
    })),
  });
  assert.equal(state.designs.length, MAX_CUSTOM_SCOREBUGS);
  assert.equal(state.designs[0].name, '<script>X');
  assert.equal(state.designs[0].awayColor, DEFAULT_CUSTOM_SCOREBUG.awayColor);
  assert.equal(state.designs[0].homeColor, '#abcdef');
  assert.equal(state.designs[0].shape, 'angled');
  assert.equal(state.designs[0].font, 'blades');
  assert.equal(state.activeId, 'custom-good-id');
  const duplicate = normalizeCustomScorebugState({ designs: [{ id: 'custom-repeat1' }, { id: 'custom-repeat1' }] });
  assert.equal(duplicate.designs.length, 1);
});

test('custom design state saves, reloads, and handles denied storage', () => {
  const storage = storageMock();
  const state = normalizeCustomScorebugState({
    activeId: 'custom-philly1',
    designs: [{ id: 'custom-philly1', name: 'Midnight Green', panelMode: 'custom', homeColor: '#004c45' }],
  });
  assert.equal(saveCustomScorebugState(storage, state), true);
  assert.equal(storage.values.has(CUSTOM_SCOREBUGS_KEY), true);
  assert.deepEqual(readCustomScorebugState(storage), state);
  assert.equal(customScorebugTheme(state).name, 'Midnight Green');
  assert.equal(readCustomScorebugState({ getItem() { throw new Error('blocked'); } }).designs.length, 0);
  assert.equal(saveCustomScorebugState({ setItem() { throw new Error('blocked'); } }, state), false);
});

test('custom design safely restyles Blades and removes team logos on request', () => {
  const game = referenceForLeague('nfl');
  const theme = normalizeCustomScorebug({
    id: 'custom-midnight', name: 'Midnight Green', panelMode: 'custom',
    awayColor: '#102030', homeColor: '#004c45', backgroundColor: '#101b16',
    accentColor: '#d9ee91', textColor: '#fffdf0', shape: 'rounded', font: 'mono', showLogos: false,
  });
  const svg = renderScorebug(game, { idPrefix: 'custom-test', styleId: 'nfl-blades', customTheme: theme });
  assert.match(svg, /data-custom-scorebug="custom-midnight"/);
  assert.match(svg, /fill:#004c45!important/);
  assert.match(svg, /clip-path:inset\(0 round 10px\)/);
  assert.match(svg, /font-family:"Scorebug Roboto Mono",monospace/);
  assert.equal((svg.match(/class="bug-abbreviation custom-team-mark"/g) || []).length, 2);
  assert.doesNotMatch(svg, /class="bug-team-logo/);
  const hostile = renderScorebug(game, { idPrefix: 'custom-safe', styleId: 'nfl-blades', customTheme: { ...theme, name: '</style><script>alert(1)</script>' } });
  assert.doesNotMatch(hostile, /<script>alert\(1\)<\/script>/);
});
