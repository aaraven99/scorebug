import { SUPPORTED_LEAGUES as LEAGUES, sportFor, mergeSportDetails, formatSituation, formatPeriod } from './sports.js';
import { styleOptionGroups, styleOptionLabel } from './style-favorites.js';
import { renderSportSurface, periodHeading, classificationMarkup, raceControlMarkup, competitorStatsMarkup } from './sport-view.js';
import { matchesFavorite } from './preferences-model.js';
import { initializePreferences, updatePreferences, onPreferences, selectGame, ScoreboardPoller, feedIsStale, checkedAgo, gameLabel } from './score-client.js';
import { GameDetailsPoller } from './game-details-client.js';
import { renderScorebug } from './scorebug.js';
import { gameSurfaceColor, isRedZone } from './field.js';
import { applyGameTheme, applyScorebugThemeFrame } from './game-theme.js';
import { getGameInsights } from './game-insights.js';
import { createScoreAnimations } from './score-animation.js';
import { createMultiSportEventTracker as createGameEventTracker } from './sport-events.js';
import { latestPlayText, comparisonMarkup, insightsMarkup, quarterMarkup, playsMarkup, drivesMarkup, playerStatsMarkup, gameInfoMarkup, updateMarkup } from './game-view.js';
import { observeSearchableSelects, syncSearchableSelects } from './searchable-select.js';
import { multiviewURL } from './standby-model.js';
import { leagueLogoPath } from './league-assets.js';
import { readCustomScorebugState, customScorebugTheme, listenCustomScorebugState } from './custom-scorebugs.js';
import { createAppearanceController } from './appearance.js';

const $ = (id) => document.getElementById(id);
const bridge = window.scorebugDesktop;
let preferences = await initializePreferences();
const appearance = createAppearanceController(document);
appearance.set(preferences.appearanceMode || (preferences.darkMode ? 'dark' : 'light'));
let snapshot = { data: null, error: null, loading: true };
let summaryState = { data: null, error: null, loading: false };
let currentGame = null, currentContext = null, noticeTimer, healthTimer;
let nativeFullscreen = false;
let centerStyleFavoritesKey;
let customTheme=customScorebugTheme(readCustomScorebugState());

function renderStyleOptions() {
  const key = JSON.stringify(preferences.favoriteStyleIds);
  if (key === centerStyleFavoritesKey) return;
  centerStyleFavoritesKey = key;
  const select = $('center-style-select');
  select.replaceChildren();
  for (const group of styleOptionGroups(preferences.favoriteStyleIds)) {
    const options = document.createElement('optgroup');
    options.label = group.label;
    for (const style of group.styles) options.append(new Option(styleOptionLabel(style), style.id));
    select.append(options);
  }
}
const animations = createScoreAnimations($('center-scorebug'));
const tracker = createGameEventTracker();
const text = (id, value) => { const node = $(id); if (node.textContent !== value) node.textContent = value; };
function notice(message) { text('center-notice', message); $('center-notice').hidden = false; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('center-notice').hidden = true, 6000); }
function matchedSummary(game) {
  const id = game?.detailsGameId === null ? null : game?.detailsGameId || game?.id;
  return id && summaryState.data?.gameId === id ? summaryState.data : null;
}
function selectOptions(games, selected) {
  const select = $('center-game-select'), existing = new Map([...select.options].map((option) => [option.value, option]));
  const desired = games?.length ? games.map((game) => [game.id, `${matchesFavorite(game,preferences.favorites)?'★ ':''}${gameLabel(game)}`]) : [['', snapshot.loading ? 'Finding games…' : 'No games in this schedule']];
  desired.forEach(([value, label], index) => {
    const option = existing.get(value) || new Option(label, value);
    if (option.text !== label) option.text = label;
    if (select.options[index] !== option) select.insertBefore(option, select.options[index] || null);
    existing.delete(value);
  });
  for (const option of existing.values()) option.remove();
  select.value = selected?.id || ''; select.disabled = !games?.length;
  $('center-automatic').setAttribute('aria-pressed', String(!preferences.gameId && !preferences.date));
}
function renderHealth() {
  const summary = matchedSummary(currentGame);
  const scoreDelayed = Boolean(snapshot.error || (snapshot.data && feedIsStale(snapshot.data)));
  const detailsDelayed = Boolean(summaryState.error || currentGame?.timingStale || summary?.statsStale || (summary && feedIsStale(summary)));
  text('center-health', scoreDelayed ? `Feed delayed · ${checkedAgo(snapshot.data).toLowerCase()}` : snapshot.data ? checkedAgo(snapshot.data) : 'Connecting…');
  $('center-health').classList.toggle('delayed', scoreDelayed);
  text('center-summary-status', detailsDelayed ? 'Some details are delayed. Last received totals stay visible.' : summary ? 'Game totals · updating automatically' : currentGame?.detailsGameId === null ? 'This feed does not provide a detailed box score.' : currentGame ? 'Loading game details…' : 'Choose a game to see its details.');
  $('center-summary-status').classList.toggle('delayed', detailsDelayed);
  for (const id of ['center-stats-note', 'center-players-note']) { text(id, detailsDelayed ? 'Last available totals · delayed' : id === 'center-stats-note' ? 'All reported totals' : 'All reported categories'); $(id).classList.toggle('delayed', detailsDelayed); }
  const insights = getGameInsights(currentGame, summary, { stale: scoreDelayed || currentGame?.timingStale });
  updateMarkup($('center-insights'), insightsMarkup(currentGame, insights));
  return { scoreDelayed, detailsDelayed, insights };
}
function render() {
  currentGame = selectGame(snapshot.data?.games, preferences);
  const summary = matchedSummary(currentGame);
  currentGame = mergeSportDetails(currentGame,summary);
  const game = currentGame;
  const context = `${game?.id || 'none'}:${preferences.date || 'current'}:${snapshot.data?.sourceId || 'espn-site'}`;
  if (context !== currentContext) {
    currentContext = context; tracker.reset(); animations.clear();
    for (const id of ['center-plays', 'center-comparison', 'center-scoring', 'center-drives']) $(id).scrollTop = 0;
  }
  selectOptions(snapshot.data?.games, game);
  const { scoreDelayed, insights } = renderHealth();
  const isClassification = ['race','leaderboard'].includes(game?.kind);
  const sport = sportFor(game);
  const title = game ? isClassification ? game.name || game.sessionName || 'Event' : `${game.away.name} at ${game.home.name}` : snapshot.loading ? 'Finding your game…' : 'No game selected';
  text('center-title', title);
  document.title = game ? `${gameLabel(game)} — Game center` : 'Game center — Scorebug';
  const board = game ? renderScorebug(game, { idPrefix: 'game-center', styleId:preferences.styleId, customTheme, racingRows:preferences.racingRows, orientation: 'horizontal', interactive: false, stale: scoreDelayed || game.timingStale }) : `<p class="empty-note">${snapshot.loading ? 'Connecting to the live feed…' : snapshot.error ? 'Unable to reach the feed. Reconnecting automatically.' : 'Choose Automatic to find a game.'}</p>`;
  updateMarkup($('center-scorebug'), board); animations.attach('horizontal');
  applyGameTheme(document.documentElement,game,preferences,{stale:scoreDelayed||game?.timingStale});
  const redZoneEdge=Boolean(preferences.redZoneAccent!==false&&game&&sport==='football'&&!scoreDelayed&&!game.timingStale&&isRedZone(game));
  document.body.dataset.redZone=String(redZoneEdge);
  applyScorebugThemeFrame($('center-scorebug'),game,preferences,{stale:scoreDelayed||game?.timingStale});
  const sticky=$('sticky-scorebar');
  updateMarkup($('sticky-scorebug'),game?renderScorebug(game,{idPrefix:'game-center-sticky',styleId:preferences.styleId,customTheme,racingRows:preferences.racingRows,orientation:'horizontal',interactive:false,stale:scoreDelayed||game.timingStale}):'');
  applyScorebugThemeFrame($('sticky-scorebug'),game,preferences,{stale:scoreDelayed||game?.timingStale});
  sticky.hidden=!game||window.scrollY<240;
  text('center-status', game ? [game.status, game.broadcast, game.venue].filter(Boolean).join(' · ') : 'The last received score stays visible if a feed is interrupted.');
  $('center-league-select').value = preferences.leagueId;
  renderStyleOptions();
  $('center-style-select').value = preferences.styleId;
  syncSearchableSelects();
  $('center-standby').href = multiviewURL(preferences,game);
  text('period-title',periodHeading(game));
  updateMarkup($('center-quarters'), isClassification ? `<p class="data-note">${game?.entries?.length || 0} reported competitors</p>` : quarterMarkup(game,summary));
  document.documentElement.style.setProperty('--team-surface', gameSurfaceColor(game, { stale: scoreDelayed||game?.timingStale, preferences }));
  updateMarkup($('center-field'), renderSportSurface(game, { stale: scoreDelayed||game?.timingStale, preferences }));
  text('field-title',sport==='football'?'On the field':sport==='baseball'?'On the diamond':isClassification?'Session status':'In play');
  document.querySelector('.field-key').hidden = sport!=='football';
  const offense=game&&[game.away,game.home].find(team=>team && String(team.id)===String(game.possessionTeamId));
  text('center-possession',game?.phase==='live'&&offense?`${offense.abbreviation} possession`:'');
  text('center-situation',game?.phase==='live'?formatSituation(game)||formatPeriod(game):game?.status||'Waiting for an event.');
  text('center-last-play',latestPlayText(game,summary)||(game?.state==='pre'?'Updates begin when the event starts.':'Waiting for a reported event.'));
  const drive=sport==='football'&&!summary?.statsStale&&!summary?.stale&&summary?.drives?.find(item=>item.isActive);
  text('center-current-drive',drive?`Current drive: ${drive.description||[drive.plays!=null?`${drive.plays} plays`:'',drive.yards!=null?`${drive.yards} yards`:'',drive.timeElapsed].filter(Boolean).join(' · ')}`:'');
  text('comparison-title',isClassification?'Full classification':'Team comparison');
  document.querySelector('.comparison-key').hidden=isClassification;
  updateMarkup($('center-comparison'),isClassification?classificationMarkup(game):comparisonMarkup(game,insights));
  const plays=summary?.playByPlay?.length?summary.playByPlay:summary?.eventPlays||[];
  text('plays-title',game?.kind==='race'?'Race control':sport==='golf'?'Tournament updates':'Play-by-play');
  updateMarkup($('center-plays'),game?.kind==='race'?raceControlMarkup(game):playsMarkup(plays,game));
  text('center-play-count',game?.kind==='race'?'Latest messages':plays.length?`${plays.length}${plays.length>=250?' most recent':''} reported plays · newest first${summary&&feedIsStale(summary)?' · delayed':''}`:'Updates appear when supplied');
  $('scoring-section').hidden=isClassification;
  $('drives-section').hidden=sport!=='football';
  updateMarkup($('center-scoring'),isClassification?'':playsMarkup(summary?.scoringPlays,game,{scoring:true}));
  updateMarkup($('center-drives'),sport==='football'?drivesMarkup(summary?.drives,game):'');
  text('center-drive-count',summary?.drives?.length?`${summary.drives.length} drives · newest first`:'Newest first');
  text('players-title',isClassification?'Competitor detail':'Player box score');
  updateMarkup($('center-players'),isClassification?competitorStatsMarkup(game):playerStatsMarkup(summary?.playerStats,game));
  $('insights-section').hidden=isClassification;
  updateMarkup($('center-info'), gameInfoMarkup(game, summary) || '<p class="empty-note">Game information has not been reported.</p>');
  text('center-source', [snapshot.data?.source, summary?.source && summary.source !== snapshot.data?.source ? summary.source : null].filter(Boolean).join(' · ') || 'Live data reconnects automatically.');
  if (!game || scoreDelayed || game.timingStale) { tracker.reset(); animations.clear(); return; }
  const events = tracker.update({ game, details: summary && !summary.stale && !summaryState.error ? summary : null, contextKey: context, now: Date.now() });
  if (events.length) animations.enqueue(events, game);
}

const summaries = new GameDetailsPoller({ onUpdate: (next) => { summaryState = next; render(); } });
function update() {
  render();
  summaries.setGame(currentGame?.detailsGameId === null ? null : currentGame?.detailsGameId || currentGame?.id || null,preferences.leagueId,preferences.date);
}
const poller = new ScoreboardPoller({ leagueId:preferences.leagueId, date: preferences.date, onUpdate: (next) => { snapshot = next; update(); } });
onPreferences((next) => { const old = preferences; preferences = next; appearance.set(next.appearanceMode || (next.darkMode ? 'dark' : 'light')); if (old.date !== next.date || old.leagueId !== next.leagueId) poller.setContext({date:next.date,leagueId:next.leagueId}); update(); });
listenCustomScorebugState(next=>{customTheme=customScorebugTheme(next);render();});
function choose(patch) {
  return updatePreferences(patch,{updateURL:true});
}
for(const league of LEAGUES){const option=new Option(league.name,league.id);option.dataset.logo=leagueLogoPath(league.id);$('center-league-select').add(option);}
observeSearchableSelects();
$('center-league-select').addEventListener('change',event=>choose({leagueId:event.target.value,gameId:null,date:null}));
$('center-style-select').addEventListener('change',event=>choose({styleId:event.target.value,styleAuto:false}));
$('center-game-select').addEventListener('change', (event) => choose({ gameId: event.target.value || null }));
$('center-automatic').addEventListener('click', () => choose({ gameId: null, date: null }));
$('center-refresh').addEventListener('click', () => { poller.refresh(); summaries.refresh(); });
function renderFullscreen() { const active=bridge?nativeFullscreen:Boolean(document.fullscreenElement);text('center-fullscreen',active?'Exit full screen':'Full screen');document.body.dataset.fullscreen=String(active); }
$('center-fullscreen').addEventListener('click', async () => {
  try {
    if (bridge?.setGameCenterFullscreen) { const next = await bridge.setGameCenterFullscreen(!nativeFullscreen); nativeFullscreen = Boolean(next?.fullscreen); }
    else if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else notice('Full screen is unavailable in this browser. Try Standby for a view that fits your screen.');
    renderFullscreen();
  } catch { notice('Full screen is unavailable here. Try Standby for a view that fits your screen.'); }
});
document.addEventListener('fullscreenchange', renderFullscreen);
window.addEventListener('scroll',()=>{$('sticky-scorebar').hidden=!currentGame||window.scrollY<240;},{passive:true});
if (bridge?.getGameCenterState) {
  bridge.onGameCenterState?.((state) => { nativeFullscreen = Boolean(state?.fullscreen); renderFullscreen(); });
  bridge.getGameCenterState().then((state) => { nativeFullscreen = Boolean(state?.fullscreen); renderFullscreen(); }).catch(() => {});
}
function closeCenter(event) {
  if (bridge?.closeGameCenter) { event?.preventDefault(); bridge.closeGameCenter(); }
  else if (event?.currentTarget?.id === 'center-close') location.assign('/');
}
$('center-close').addEventListener('click', closeCenter);
$('game-back').addEventListener('click', closeCenter);
function start() { summaries.start(); poller.start(); clearInterval(healthTimer); healthTimer = setInterval(() => { const wasDelayed = $('center-health').classList.contains('delayed'); const { scoreDelayed } = renderHealth(); if (wasDelayed !== scoreDelayed) render(); }, 1000); }
function stop() { poller.stop(); summaries.stop(); tracker.reset(); animations.clear(); clearInterval(healthTimer); clearTimeout(noticeTimer); }
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', (event) => { if (event.persisted) start(); });
render(); start();
