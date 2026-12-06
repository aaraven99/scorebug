import { ScoreboardPoller, feedIsStale } from './score-client.js';
import { GameDetailsPoller } from './game-details-client.js';
import { createGameEventTracker } from './game-events.js';
import { fantasyBoxPoints, fantasyPlayPoints } from './fantasy-lineup.js';

const activePhases = new Set(['live', 'halftime', 'intermission']);
const supportedPlay = event => ['touchdown', 'big-play'].includes(event.kind);

export function fantasyAthletes(event, lineup) {
  if (!supportedPlay(event)) return [];
  return lineup.flatMap(player => {
    const role = event.player?.id === player.id ? 'scorer' : event.passer?.id === player.id ? 'passer' : null;
    return role ? [{ player, role }] : [];
  });
}

export function createFantasyActivity({ onEvents = () => {}, onUpdate = () => {} } = {}) {
  let lineup = [], running = false, scoreboard = null;
  const watches = new Map();
  const board = new ScoreboardPoller({ interval: 5000, onUpdate(next) { scoreboard = next; syncGames(); } });

  function report() {
    const points = new Map();
    const scheduleDelayed = feedIsStale(scoreboard?.data, Boolean(scoreboard?.error));
    for (const { details, game } of watches.values()) {
      for (const player of lineup) {
        const value = fantasyBoxPoints(details, player.id);
        if (value === null) continue;
        const week = details.gameInfo?.week;
        const previous = points.get(player.id);
        // Use the latest reported NFL week when a backup schedule spans weeks.
        if (!previous || Date.parse(game.startTime) > Date.parse(previous.startTime)) {
          points.set(player.id, { value, week, startTime: game.startTime, delayed: Boolean(scheduleDelayed || details.stale || details.statsStale) });
        }
      }
    }
    onUpdate(points, Boolean(scoreboard?.error || (points.size && scheduleDelayed)));
  }

  function process(watch) {
    if (feedIsStale(scoreboard?.data, Boolean(scoreboard?.error)) || !watch.details || feedIsStale(watch.details)) {
      watch.tracker.reset();
      return;
    }
    // Match the summary's verified ESPN ID even if a scoreboard backup uses an alias.
    const game = { ...watch.game, id: watch.id };
    const notices = watch.tracker.update({ game, details: watch.details, contextKey: scoreboard.data.sourceId });
    const events = notices.flatMap(event => fantasyAthletes(event, lineup).map(({ player, role }) => {
      const earned = fantasyPlayPoints(event, role);
      const total = watch.details.statsStale ? null : fantasyBoxPoints(watch.details, player.id);
      const week = watch.details.gameInfo?.week;
      const statDetail = [
        earned === null ? null : `+${earned} PPR`,
        total === null ? null : `${total} ${week ? `WK ${week}` : 'GAME'}`,
      ].filter(Boolean).join(' · ');
      return { ...event, id: `${event.id}:fantasy:${player.id}`, player: role === 'passer' ? event.passer : event.player, points: null, statDetail, fantasy: true };
    }));
    if (events.length) onEvents(events, game);
  }

  function syncGames() {
    if (!running) return;
    const teams = new Set(lineup.map(player => player.teamId));
    const selected = new Map();
    for (const game of scoreboard?.data?.games || []) {
      const id = game.detailsGameId === null ? null : game.detailsGameId || game.id;
      if (!/^\d{1,16}$/.test(id || '') || (!activePhases.has(game.phase) && game.phase !== 'final')) continue;
      if (teams.has(game.home?.id) || teams.has(game.away?.id)) selected.set(id, game);
    }
    for (const [id, watch] of watches) {
      if (!selected.has(id)) { watches.delete(id); watch.poller.stop(); }
    }
    for (const [id, game] of selected) {
      const existing = watches.get(id);
      if (existing) {
        existing.game = game;
        existing.poller.interval = game.phase === 'final' ? 60000 : 5000;
        process(existing);
        continue;
      }
      const watch = { id, game, details: null, tracker: createGameEventTracker() };
      watch.poller = new GameDetailsPoller({
        interval: game.phase === 'final' ? 60000 : 5000,
        onUpdate(state) {
          if (state.loading) return;
          watch.details = state.data;
          process(watch);
          report();
        }
      });
      watches.set(id, watch);
      watch.poller.setGame(id, 'nfl');
      watch.poller.start();
    }
    report();
  }

  function stopFeeds() {
    board.stop();
    for (const watch of watches.values()) watch.poller.stop();
    watches.clear();
    scoreboard = null;
  }

  return {
    setLineup(players) {
      const changed = JSON.stringify(lineup) !== JSON.stringify(players);
      if (!changed) return;
      lineup = players;
      if (!running) return;
      if (!lineup.length) { stopFeeds(); report(); return; }
      board.start();
      syncGames();
    },
    start() { running = true; if (lineup.length) board.start(); },
    stop() { running = false; stopFeeds(); },
    matches(event) { return fantasyAthletes(event, lineup).length > 0; },
  };
}
