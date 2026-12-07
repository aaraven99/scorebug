import { saveUserState } from './user-state-storage.js';

export const CUSTOM_SCOREBUGS_KEY = 'scorebug.custom-scorebugs.v1';
export const MAX_CUSTOM_SCOREBUGS = 12;

export const DEFAULT_CUSTOM_SCOREBUG = Object.freeze({
  name: 'My scorebug', panelMode: 'team', awayColor: '#24394a', homeColor: '#c51636',
  backgroundColor: '#101b16', accentColor: '#d9ee91', textColor: '#fffdf0',
  shape: 'angled', font: 'blades', showLogos: true,
});

const safeText = (value, length = 40) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, length) : '';
const safeId = value => typeof value === 'string' && /^custom-[a-z0-9-]{6,52}$/.test(value) ? value : null;
const safeColor = (value, fallback) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;

export function normalizeCustomScorebug(value, index = 0) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return {
    id: safeId(value.id) || `custom-imported-${index + 1}`,
    name: safeText(value.name) || `Custom design ${index + 1}`,
    panelMode: value.panelMode === 'custom' ? 'custom' : 'team',
    awayColor: safeColor(value.awayColor, DEFAULT_CUSTOM_SCOREBUG.awayColor),
    homeColor: safeColor(value.homeColor, DEFAULT_CUSTOM_SCOREBUG.homeColor),
    backgroundColor: safeColor(value.backgroundColor, DEFAULT_CUSTOM_SCOREBUG.backgroundColor),
    accentColor: safeColor(value.accentColor, DEFAULT_CUSTOM_SCOREBUG.accentColor),
    textColor: safeColor(value.textColor, DEFAULT_CUSTOM_SCOREBUG.textColor),
    shape: ['angled', 'square', 'rounded'].includes(value.shape) ? value.shape : 'angled',
    font: ['blades', 'condensed', 'classic', 'mono'].includes(value.font) ? value.font : 'blades',
    showLogos: value.showLogos !== false,
  };
}

export function normalizeCustomScorebugState(value) {
  const list = Array.isArray(value?.designs) ? value.designs.slice(0, MAX_CUSTOM_SCOREBUGS) : [];
  const seen = new Set();
  const designs = list.flatMap((item, index) => {
    const design = normalizeCustomScorebug(item, index);
    if (!design || seen.has(design.id)) return [];
    seen.add(design.id);
    return [design];
  });
  const activeId = typeof value?.activeId === 'string' && designs.some(item => item.id === value.activeId) ? value.activeId : null;
  return { version: 1, activeId, designs };
}

export function readCustomScorebugState(storage) {
  try {
    storage ??= globalThis.localStorage;
    const raw = storage?.getItem(CUSTOM_SCOREBUGS_KEY);
    return raw ? normalizeCustomScorebugState(JSON.parse(raw)) : normalizeCustomScorebugState(null);
  } catch { return normalizeCustomScorebugState(null); }
}

export function saveCustomScorebugState(storage, value) {
  try { return saveUserState(storage, CUSTOM_SCOREBUGS_KEY, JSON.stringify(normalizeCustomScorebugState(value))); }
  catch { return false; }
}

export function createCustomScorebugId(cryptoRef = globalThis.crypto) {
  const uuid = cryptoRef?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `custom-${uuid.replace(/[^a-z0-9-]/gi, '').toLowerCase().slice(0, 52)}`;
}

export function customScorebugTheme(state) {
  const normalized = normalizeCustomScorebugState(state);
  return normalized.designs.find(item => item.id === normalized.activeId) || null;
}

export function broadcastCustomScorebugState(value) {
  const state = normalizeCustomScorebugState(value);
  try { globalThis.dispatchEvent?.(new CustomEvent('scorebug:custom-scorebugs', { detail: state })); } catch { /* A non-browser renderer can still save the designs. */ }
  try {
    const channel = new BroadcastChannel(CUSTOM_SCOREBUGS_KEY);
    channel.postMessage(state);
    channel.close();
  } catch { /* Storage persists even when this renderer has no BroadcastChannel. */ }
  return state;
}

export function listenCustomScorebugState(callback) {
  let channel = null;
  const apply = value => callback(normalizeCustomScorebugState(value));
  const custom = event => apply(event.detail);
  const storage = event => { if (event.key === CUSTOM_SCOREBUGS_KEY) apply(readCustomScorebugState()); };
  const receive = event => apply(event.data);
  globalThis.addEventListener?.('scorebug:custom-scorebugs', custom);
  globalThis.addEventListener?.('storage', storage);
  try { channel = new BroadcastChannel(CUSTOM_SCOREBUGS_KEY); channel.addEventListener('message', receive); } catch { /* Local edits still work. */ }
  return () => {
    globalThis.removeEventListener?.('scorebug:custom-scorebugs', custom);
    globalThis.removeEventListener?.('storage', storage);
    channel?.removeEventListener('message', receive); channel?.close();
  };
}
