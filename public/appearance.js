const isAppearanceMode = value => ['system', 'light', 'dark'].includes(value);

export function resolveAppearance(mode, systemDark = false) {
  if (!isAppearanceMode(mode) || mode === 'system') return systemDark ? 'dark' : 'light';
  return mode;
}

/** Apply one appearance choice consistently to a page and follow OS changes in system mode. */
export function createAppearanceController(documentRef = globalThis.document, mediaRef = globalThis.matchMedia?.('(prefers-color-scheme: dark)')) {
  let mode = 'system';
  const render = () => {
    const theme = resolveAppearance(mode, Boolean(mediaRef?.matches));
    const root = documentRef?.documentElement;
    const body = documentRef?.body;
    for (const element of [root, body]) {
      if (!element) continue;
      element.dataset.appearanceMode = mode;
      element.dataset.theme = theme;
    }
    if (root) root.style.colorScheme = theme;
  };
  const onSystemChange = () => { if (mode === 'system') render(); };
  mediaRef?.addEventListener?.('change', onSystemChange);
  return {
    set(value) { mode = isAppearanceMode(value) ? value : 'system'; render(); return mode; },
    destroy() { mediaRef?.removeEventListener?.('change', onSystemChange); },
  };
}
