export function leagueLogoPath(id) {
  const safeId = String(id || '');
  return /^[a-z0-9]+$/.test(safeId) ? `/logos/leagues/${safeId}.png` : null;
}
