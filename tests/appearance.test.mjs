import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppearanceController, resolveAppearance } from '../public/appearance.js';
import { normalizePreferencePatch } from '../public/preferences-model.js';

test('system appearance resolves from the current preference and follows operating-system changes', () => {
  assert.equal(resolveAppearance('system', true), 'dark');
  assert.equal(resolveAppearance('system', false), 'light');
  assert.equal(resolveAppearance('dark', false), 'dark');
  assert.equal(resolveAppearance('light', true), 'light');
  const listeners = new Set();
  const media = { matches: false, addEventListener: (_, callback) => listeners.add(callback), removeEventListener: (_, callback) => listeners.delete(callback) };
  const root = { dataset: {}, style: {} }, body = { dataset: {} };
  const controller = createAppearanceController({ documentElement: root, body }, media);
  controller.set('system');
  assert.equal(body.dataset.theme, 'light');
  media.matches = true;
  for (const listener of listeners) listener();
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(root.style.colorScheme, 'dark');
  controller.set('light');
  media.matches = false;
  for (const listener of listeners) listener();
  assert.equal(body.dataset.theme, 'light', 'explicit choices ignore later OS appearance changes');
  controller.destroy();
  assert.equal(listeners.size, 0);
});

test('appearance preferences migrate legacy dark mode and validate the three choices', () => {
  assert.deepEqual(normalizePreferencePatch({ darkMode: true }), { darkMode: true, appearanceMode: 'dark' });
  assert.deepEqual(normalizePreferencePatch({ darkMode: false }), { darkMode: false, appearanceMode: 'light' });
  assert.deepEqual(normalizePreferencePatch({ appearanceMode: 'system' }), { appearanceMode: 'system' });
  assert.deepEqual(normalizePreferencePatch({ appearanceMode: 'not-a-theme' }), { appearanceMode: 'system' });
});
