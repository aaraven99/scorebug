import capabilities from './release-capabilities.json' with { type: 'json' };

function freezeDeep(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const entry of Object.values(value)) freezeDeep(entry);
  return Object.freeze(value);
}

export const RELEASE_CAPABILITIES = freezeDeep(capabilities);
export const ENABLED_LEAGUE_IDS = RELEASE_CAPABILITIES.leagues;
export const ENABLED_SCOREBUG_STYLE_IDS = RELEASE_CAPABILITIES.scorebugStyles;
export const MAX_MULTIVIEW_GAMES = RELEASE_CAPABILITIES.features.multiviewGames;
export const MAX_CUSTOM_DESIGNS = RELEASE_CAPABILITIES.features.customDesigns;
