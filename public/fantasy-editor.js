import { FAVORITE_TEAM_INDEX } from './favorite-team-index.js';
import { MAX_FANTASY_PLAYERS, normalizeFantasyLineup } from './fantasy-lineup.js';

export function mountFantasyEditor(root, save) {
  const $ = id => root.querySelector(`#${id}`);
  const team = $('fantasy-team'), picker = $('fantasy-player'), search = $('fantasy-search');
  const retry = $('fantasy-retry');
  const add = $('fantasy-add'), status = $('fantasy-status'), list = $('fantasy-lineup');
  const teams = FAVORITE_TEAM_INDEX.filter(team => team.leagueId === 'nfl').sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(teams.map(team => [team.id, team.abbreviation]));
  for (const entry of teams) team.add(new Option(entry.name, entry.id));
  let lineup = [], roster = [], points = new Map(), request, busy = false;

  function renderChoices() {
    const names = search.value.trim().toLowerCase(), previous = picker.value;
    const available = roster.filter(player => player.name.toLowerCase().includes(names) && !lineup.some(saved => saved.id === player.id));
    picker.replaceChildren(new Option(available.length ? 'Choose a player' : 'No matching players', ''));
    for (const player of available) picker.add(new Option(`${player.name} · ${player.position}`, player.id));
    picker.value = available.some(player => player.id === previous) ? previous : '';
    add.disabled = !picker.value || busy || lineup.length >= MAX_FANTASY_PLAYERS;
  }
  function renderLineup() {
    const focused = document.activeElement?.dataset.fantasyRemove;
    list.replaceChildren();
    $('fantasy-count').textContent = `${lineup.length} of ${MAX_FANTASY_PLAYERS}`;
    $('fantasy-empty').hidden = lineup.length !== 0;
    for (const player of lineup) {
      const item = document.createElement('li'), identity = document.createElement('div'), name = document.createElement('strong'), meta = document.createElement('small');
      name.textContent = player.name;
      meta.textContent = `${player.position} · ${byId.get(player.teamId) || 'NFL'}`;
      identity.append(name, meta);
      const value = document.createElement('span'), result = points.get(player.id);
      value.textContent = result ? `${result.value} PPR · ${result.week ? `Week ${result.week}` : 'This game'}${result.delayed ? ' · Delayed' : ''}` : 'Points unavailable';
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'text-button';
      remove.textContent = 'Remove'; remove.setAttribute('aria-label', `Remove ${player.name} from the fantasy lineup`);
      remove.dataset.fantasyRemove = player.id; remove.disabled = busy;
      remove.addEventListener('click', () => persist(lineup.filter(saved => saved.id !== player.id)));
      item.append(identity, value, remove); list.append(item);
    }
    if (focused) (list.querySelector(`[data-fantasy-remove="${focused}"]`) || team).focus();
  }
  async function persist(next) {
    if (busy) return;
    busy = true; add.disabled = true;
    try { await save(next); status.textContent = 'Lineup saved.'; }
    catch { status.textContent = 'Your lineup could not be saved.'; }
    finally { busy = false; renderChoices(); renderLineup(); }
  }
  async function loadTeam() {
    request?.abort(); retry.hidden = true; roster = []; search.value = ''; renderChoices();
    const id = team.value;
    if (!id) { status.textContent = ''; return; }
    const controller = new AbortController();
    request = controller; status.textContent = 'Loading ESPN roster…';
    const timeout = setTimeout(() => controller.abort(), 8500);
    try {
      const response = await fetch(`/api/roster?team=${encodeURIComponent(id)}`, { signal: controller.signal });
      const result = await response.json();
      if (!response.ok || result.teamId !== id || !Array.isArray(result.players)) throw Error('Roster unavailable');
      if (request !== controller || team.value !== id) return;
      // The API only returns players from this verified team roster.
      roster = result.players.flatMap(player => normalizeFantasyLineup([player])).filter(player => player.teamId === id);
      status.textContent = roster.length ? '' : 'ESPN hasn’t reported any eligible players for this team.';
    } catch {
      if (request === controller && team.value === id) { status.textContent = 'ESPN roster unavailable.'; retry.hidden = false; }
    } finally {
      clearTimeout(timeout);
      if (request === controller) renderChoices();
    }
  }
  team.addEventListener('change', loadTeam);
  retry.addEventListener('click', loadTeam);
  search.addEventListener('input', renderChoices);
  picker.addEventListener('change', renderChoices);
  add.addEventListener('click', () => {
    const player = roster.find(player => player.id === picker.value);
    if (player && lineup.length < MAX_FANTASY_PLAYERS && !lineup.some(saved => saved.id === player.id)) persist([...lineup, player]);
  });
  return {
    setLineup(players) { lineup = players; renderChoices(); renderLineup(); },
    setPoints(value, error) {
      points = value; renderLineup();
      $('fantasy-feed-status').hidden = !error;
    },
  };
}
