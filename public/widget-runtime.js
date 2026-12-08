import { createFantasyActivity } from './fantasy-activity.js';
import { renderScorebug } from './scorebug.js';
import { initializePreferences, onPreferences, updatePreferences, isSupportedGameId, selectGame, ScoreboardPoller, feedIsStale } from './score-client.js';
import { attachDetailsHover } from './details-hover.js';
import { createGameActivity } from './game-activity.js';
import { createScoreAnimations } from './score-animation.js';
import { getLeague } from './sports.js';
import { gameLeague } from './preferences-model.js';
import { MAX_MULTIVIEW_GAMES } from './release-capabilities.js';
import { createFavoritesFeed } from './favorites.js';
import { gameLabel } from './score-client.js';
import { effectiveFloatingLayout, widgetPopupSize } from './widget-layout.js';
import { scorebugDimensions, fitScorebugWidth } from './scorebug-layout.js';
import { createStandbyFeedPool } from './standby-feeds.js';
import { normalizeCustomScorebugState, readCustomScorebugState, customScorebugTheme, listenCustomScorebugState } from './custom-scorebugs.js';
import { applyGameTheme, applyScorebugThemeFrame } from './game-theme.js';

const desktop = Boolean(window.scorebugDesktop);
if (desktop) document.body.dataset.desktop = 'true';
let preferences = await initializePreferences();
let snapshot = { data: null, error: null, loading: true };
let rendered = '';
let customState=readCustomScorebugState(),customTheme=customScorebugTheme(customState);
const root = document.getElementById('widget-root');
const toolbar = document.createElement('nav'); toolbar.className = 'widget-toolbar'; toolbar.setAttribute('aria-label', 'Scorebug controls');
const refresh = document.createElement('button'); refresh.type = 'button'; refresh.title = 'Refresh now'; refresh.setAttribute('aria-label', 'Refresh now'); refresh.textContent = '↻'; refresh.className = 'widget-refresh-button';
const settings = document.createElement('button'); settings.type = 'button'; settings.title = 'Settings'; settings.setAttribute('aria-label', 'Open scorebug settings'); settings.className = 'widget-settings-button';
settings.innerHTML = '<span class="widget-settings-label">Settings</span><svg class="widget-settings-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z" stroke="currentColor" stroke-width="1.6"/><path d="m19.1 13.9 1.4 1.1-1.7 3-1.7-.7a7.8 7.8 0 0 1-1.6.9l-.3 1.8h-3.4l-.3-1.8a7.8 7.8 0 0 1-1.6-.9l-1.7.7-1.7-3 1.4-1.1a7.2 7.2 0 0 1 0-1.8l-1.4-1.1 1.7-3 1.7.7a7.8 7.8 0 0 1 1.6-.9l.3-1.8h3.4l.3 1.8a7.8 7.8 0 0 1 1.6.9l1.7-.7 1.7 3-1.4 1.1a7.2 7.2 0 0 1 0 1.8Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const close = document.createElement('button'); close.type = 'button'; close.title = desktop ? 'Quit Scorebug' : 'Close window'; close.setAttribute('aria-label', close.title); close.textContent = '×';
const detailsButton = document.createElement('button'); detailsButton.type = 'button'; detailsButton.title = 'Stats for the team with the ball'; detailsButton.setAttribute('aria-label', 'Show team stats'); detailsButton.className = 'widget-stats-button';
detailsButton.innerHTML = '<span class="widget-stats-label">Stats</span><svg class="widget-stats-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 12V8m5 4V3m5 9V6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const gameCenter = document.createElement('button'); gameCenter.type = 'button'; gameCenter.title = 'Full-screen game view'; gameCenter.setAttribute('aria-label', 'Open full-screen game view'); gameCenter.className = 'widget-game-center-button';
gameCenter.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2H2v4m8-4h4v4M2 10v4h4m8-4v4h-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
toolbar.append(refresh, detailsButton, gameCenter, settings, close);
const layoutControls = document.createElement('div'); layoutControls.className = 'widget-layout-controls'; layoutControls.setAttribute('role', 'group'); layoutControls.setAttribute('aria-label', 'Scorebug layout');
const layoutButtons = ['horizontal', 'vertical'].map((orientation) => {
  const button = document.createElement('button'); button.type = 'button'; button.textContent = orientation === 'horizontal' ? 'Normal' : 'Side';
  button.setAttribute('aria-label', `${orientation === 'horizontal' ? 'Normal' : 'Side'} view`);
  button.addEventListener('click', () => {
    if (preferences.orientation === orientation) return;
    // Browser-created pop-outs may resize in this user gesture. A regular tab
    // may ignore it; the selected layout remains usable in its current viewport.
    if (!document.body.hasAttribute('data-pip') && window.opener) {
      const size = widgetPopupSize({ ...preferences, orientation });
      try { window.resizeTo(size.width + Math.max(0, outerWidth - innerWidth), size.height + Math.max(0, outerHeight - innerHeight)); } catch {}
    }
    detailsHover.close({ immediate: true });
    updatePreferences({ orientation }).catch(() => {});
  });
  layoutControls.append(button); return button;
});
if (!desktop) toolbar.prepend(layoutControls);
const board = document.createElement('div'); board.className = 'widget-board';
const hint = document.createElement('span'); hint.className = 'widget-hint'; hint.textContent = 'SCOREBUG / LIVE SPORTS';
root.append(toolbar, hint, board);
const floatingCards=new Map();
const floatingPool=createStandbyFeedPool({onUpdate:()=>{const slots=getFloatingSlots();if(slots.length)renderFloatingGames(slots);}});
let previousLiveFavoriteKeys=new Set();
const favoritesFeed=createFavoritesFeed({onUpdate:()=>{syncFavoriteFeeds();render();}});
function favoriteMonitoringEnabled(){return desktop&&Boolean(preferences.autoStartFavoriteGames);}
function getFloatingSlots(){
  const manual=preferences.floatingGames||[];
  if(!favoriteMonitoringEnabled())return manual.map(slot=>({...slot}));
  const automatic=favoritesFeed.result().games.slice(0,MAX_MULTIVIEW_GAMES).map(game=>({leagueId:gameLeague(game),gameId:game.id,date:null,liveGame:game,favoriteFeedDelayed:Boolean(game.favoriteFeedDelayed)}));
  const occupied=new Set(automatic.map(slot=>`${slot.leagueId}/${slot.gameId}`));
  return [...automatic,...manual.filter(slot=>!occupied.has(`${slot.leagueId}/${slot.gameId}`))].slice(0,MAX_MULTIVIEW_GAMES);
}
function syncFavoriteFeeds(){
  const enabled=favoriteMonitoringEnabled();
  favoritesFeed.sync({...preferences,favorites:enabled?preferences.favorites:[]},snapshot);
  if(enabled)favoritesFeed.start();else favoritesFeed.stop();
  const live=enabled?favoritesFeed.result().games:[];
  const freshKeys=new Set(live.filter(game=>!game.favoriteFeedDelayed).map(game=>`${gameLeague(game)}/${game.id}`));
  const activate=[...freshKeys].some(key=>!previousLiveFavoriteKeys.has(key));
  previousLiveFavoriteKeys=freshKeys;
  if(desktop)window.scorebugDesktop.syncFavoriteGames?.({count:getFloatingSlots().length,activate})?.catch(()=>{});
}
function possessingSide() { const game = selectGame(snapshot.data?.games, preferences); return ['race','leaderboard'].includes(game?.kind) ? 'comparison' : game?.possessionTeamId && game?.possessionTeamId === game?.away?.id ? 'away' : 'home'; }
const detailsHover = attachDetailsHover(board, { native: desktop, defaultSide: possessingSide });
const animations = createScoreAnimations(board);
const fantasy = createFantasyActivity({ onEvents: (events, game) => animations.enqueueFantasy(events, game) });
fantasy.setLineup(preferences.fantasyLineup);
onPreferences(next => fantasy.setLineup(next.fantasyLineup));
const activity = createGameActivity({ onEvents: (events, game) => animations.enqueue(events.filter(event => !fantasy.matches(event)), game), onReset: () => animations.clear(), onDetails: () => render() });
function updateActivity() { activity.setGame(selectGame(snapshot.data?.games, preferences), preferences.date || 'current', snapshot.data?.fetchedAt, { sourceId: snapshot.data?.sourceId, stale: snapshot.data?.stale, error: Boolean(snapshot.error) }); }
let nativeDetailsSide = null;
let nativeDetailsGameId, nativeDetailsLeagueId;
let regionFrame = null;
let boardDimensions = null;
detailsButton.addEventListener('click', () => detailsHover.open());

function fitBoard(slots=getFloatingSlots()) {
  if(slots.length){board.style.width='100%';toolbar.style.width='100%';return;}
  if (!boardDimensions) return;
  const padding = getComputedStyle(root);
  const horizontalPadding = parseFloat(padding.paddingLeft) + parseFloat(padding.paddingRight);
  const verticalPadding = parseFloat(padding.paddingTop) + parseFloat(padding.paddingBottom);
  const availableWidth = root.clientWidth - horizontalPadding;
  const availableHeight = root.clientHeight - verticalPadding;
  const maximumWidth = desktop ? availableWidth : preferences.orientation === 'vertical'
    ? widgetPopupSize(preferences).width - 16 : 900;
  // Resize the host as well as the SVG: animation typography uses its width.
  // Do not update scale or resize the window in response to a resize event.
  const width = fitScorebugWidth(boardDimensions, {availableWidth, availableHeight, maximumWidth});
  board.style.width = `${Math.max(0, width)}px`;
  toolbar.style.width = `${Math.max(0, width)}px`;
}

function renderFloatingGames(slots=getFloatingSlots()){
  // The previous single-game SVG is a direct grid child. Remove it before
  // laying out the card wrappers, or native single-to-multi transitions add
  // an extra invisible row that pushes the saved games outside the window.
  for(const child of [...board.children])if(!child.classList.contains('floating-game-card'))child.remove();
  board.dataset.multi=String(slots.length>1);board.dataset.count=String(slots.length);board.dataset.layout=effectiveFloatingLayout(preferences);
  board.classList.remove('scorebug-theme-frame');board.dataset.redZone='false';
  board.setAttribute('aria-label',slots.length>1?'Multiple floating scorebugs':'Floating scorebug');
  const wanted=new Set(slots.map(slot=>`${slot.leagueId}/${slot.gameId}/${slot.date||'current'}`));
  for(const[key,entry]of floatingCards)if(!wanted.has(key)){entry.element.remove();floatingCards.delete(key);}
  for(const[order,slot]of slots.entries()){
    const key=`${slot.leagueId}/${slot.gameId}/${slot.date||'current'}`;
    let entry=floatingCards.get(key);
    if(!entry){
      const element=document.createElement('section');element.className='floating-game-card';
      const status=document.createElement('span');status.className='floating-game-status sr-only';status.setAttribute('role','status');
      const scorebug=document.createElement('div');scorebug.className='floating-game-scorebug';
      element.append(status,scorebug);entry={element,status,scorebug,svg:''};floatingCards.set(key,entry);
    }
    entry.element.dataset.slot=String(order+1);
    const state=slot.liveGame?null:floatingPool.snapshot(slot),game=slot.liveGame||selectGame(state?.data?.games,{gameId:slot.gameId});
    const delayed=Boolean(game&&(slot.favoriteFeedDelayed||game.timingStale||state&&feedIsStale(state.data,Boolean(state.error))));
    applyScorebugThemeFrame(entry.scorebug,game,preferences,{stale:delayed||!game});
    if(game){
      const title=`${game.away?.name||game.away?.abbreviation||'Away'} at ${game.home?.name||game.home?.abbreviation||'Home'}`;
      entry.element.title=title;entry.element.setAttribute('aria-label',`${title}, ${delayed?'feed delayed':game.status||'score updated'}`);
      const orientation=slots.length===1?preferences.orientation:preferences.orientation==='vertical'?'vertical':'horizontal';
      const html=renderScorebug(game,{idPrefix:`floating-board-${order+1}`,styleId:'nfl-blades',customTheme,orientation,interactive:false,stale:delayed});
      if(entry.svg!==html){entry.scorebug.innerHTML=html;entry.svg=html;}
      entry.status.textContent=`${getLeague(slot.leagueId)?.name||slot.leagueId} · ${delayed?'Feed delayed':game.status||'Scores updating'}`;
    }else{
      const label=state?.error?'Feed unavailable · reconnecting':state?.loading?'Connecting to the saved game':'Game unavailable in this schedule';
      entry.element.title=label;entry.element.setAttribute('aria-label',`${getLeague(slot.leagueId)?.name||slot.leagueId} · ${label}`);
      entry.status.textContent=label;
      if(entry.svg!==label){entry.scorebug.replaceChildren();const empty=document.createElement('span');empty.className='floating-game-empty';empty.textContent=label;entry.scorebug.append(empty);entry.svg=label;}
    }
    board.append(entry.element);
  }
}
function updateFloatingSubscriptions(){floatingPool.setSlots(preferences.floatingGames||[]);}

function render() {
  document.body.dataset.locked = String(Boolean(preferences.locked));
  close.title=desktop&&preferences.autoStartFavoriteGames?'Hide to tray':desktop?'Quit Scorebug':'Close window';
  close.setAttribute('aria-label',close.title);
  document.body.dataset.orientation = preferences.orientation === 'vertical' ? 'vertical' : 'horizontal';
  document.body.style.setProperty('--widget-side-width', `${widgetPopupSize({ ...preferences, orientation: 'vertical' }).width - 16}px`);
  layoutButtons.forEach((button, index) => button.setAttribute('aria-pressed', String((preferences.orientation === 'vertical') === Boolean(index))));
  const topAligned = desktop && preferences.contentAlignment === 'top';
  document.body.dataset.contentAlignment = topAligned ? 'top' : 'bottom';
  const game = activity.getDisplayGame(selectGame(snapshot.data?.games, preferences));
  const delayed=Boolean(game&&(game.timingStale||feedIsStale(snapshot.data,Boolean(snapshot.error))));
  applyGameTheme(document.documentElement,game,preferences,{stale:delayed});
  const selectedLeague = getLeague(preferences.leagueId);
  boardDimensions = scorebugDimensions(game || {leagueId:preferences.leagueId, sport:selectedLeague?.sport, kind:selectedLeague?.kind}, preferences);
  const floatingSlots=getFloatingSlots();
  fitBoard(floatingSlots);
  const gameId = isSupportedGameId(game?.id) ? game.id : null;
  if (desktop && (gameId !== nativeDetailsGameId || preferences.leagueId !== nativeDetailsLeagueId)) {
    nativeDetailsGameId = gameId; nativeDetailsLeagueId = preferences.leagueId;
    const task = window.scorebugDesktop.setDetailsContext
      ? window.scorebugDesktop.setDetailsContext({gameId,leagueId:preferences.leagueId})
      : window.scorebugDesktop.setDetailsGameId?.(gameId);
    task?.catch(() => { if(nativeDetailsGameId===gameId)nativeDetailsGameId=undefined; });
  }
  if(floatingSlots.length){
    rendered='';board.classList.add('widget-multi-board');renderFloatingGames(floatingSlots);
    document.title=`${floatingSlots.length} games — Scorebug`;
    hint.textContent=`${floatingSlots.length} games / ${preferences.anchor||'floating'}`;
  }else if (game) {
    board.dataset.multi='false';board.classList.remove('widget-multi-board');
    applyScorebugThemeFrame(board,game,preferences,{stale:delayed});
    const html = renderScorebug(game, { idPrefix: 'floating', styleId: preferences.styleId, customTheme, racingRows: preferences.racingRows, orientation: preferences.orientation, statusPosition: topAligned ? 'below' : 'above', stale: delayed });
    if (rendered !== html) { board.innerHTML = html; rendered = html; }
    animations.attach(preferences.orientation);
    const side = possessingSide();
    if (desktop && side !== nativeDetailsSide) { nativeDetailsSide = side; window.scorebugDesktop.setDefaultDetailsSide?.(side); }
    const scoreTitle = `${game.away?.abbreviation || 'Away'} ${game.away?.score ?? '—'} – ${game.home?.score ?? '—'} ${game.home?.abbreviation || 'Home'} — Scorebug`;
    document.title = desktop && preferences.showTaskbarScore && navigator.platform.startsWith('Win') ? scoreTitle : `${gameLabel(game)} — Scorebug`;
    hint.textContent = `${game.away && game.home ? `${game.away.abbreviation} @ ${game.home.abbreviation}` : game.name || game.sessionName || 'Session'} / ${feedIsStale(snapshot.data, Boolean(snapshot.error)) || game.timingStale ? 'FEED DELAYED' : snapshot.data?.feedStatus === 'backup' ? 'BACKUP FEED' : 'LIVE FEED'}`;
  } else {
    rendered = '';board.dataset.multi='false';board.classList.remove('widget-multi-board');
    applyScorebugThemeFrame(board,null,preferences);
    const message = document.createElement('div'); message.className = `empty-scorebug${snapshot.error ? ' error' : ''}`;
    message.textContent = snapshot.loading ? `Connecting to ${getLeague(preferences.leagueId)?.name || 'the feed'}…` : snapshot.error ? 'Feed unavailable · reconnecting…' : preferences.gameId ? 'Selected game unavailable' : 'No events on this date';
    const help = document.createElement('small'); help.textContent = 'Hover here for settings'; message.append(help); board.replaceChildren(message);
  }
  syncNativeRegions();
}
function syncNativeRegions() {
  if(!desktop || !window.scorebugDesktop.setDetailsRegions)return;
  if(regionFrame!==null)cancelAnimationFrame(regionFrame);
  regionFrame=requestAnimationFrame(()=>{
    regionFrame=null;
    const bounds=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
    const targets=board.dataset.multi==='true'?[]:[...board.querySelectorAll('.bug-details-target[data-details-side]')].slice(0,32).map(node=>({side:node.dataset.detailsSide,...bounds(node)}));
    const panels={};
    for(const side of board.dataset.multi==='true'?[]:['away','home','comparison']){
      const group=board.querySelector(`[data-team-side="${side}"]`);
      const path=side==='comparison'?board.querySelector('.bug-situation-panel'):group?.querySelector('.bug-team-panel');
      if(path){
        const match=/^M([\d.-]+)\s+([\d.-]+)H([\d.-]+)L([\d.-]+)\s+([\d.-]+)H([\d.-]+)Z$/.exec(path.getAttribute('d')||'');
        const matrix=path.getScreenCTM();
        const points=match&&matrix?(()=>{const[,x1,y1,x2,x3,y3,x4]=match.map(Number);return [[x1,y1],[x2,y1],[x3,y3],[x4,y3]].map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(matrix);return [p.x,p.y];});})():undefined;
        panels[side]={...bounds(path),points,fill:group?.dataset.teamFill||path.getAttribute('fill'),border:group?.dataset.teamBorder||path.getAttribute('stroke'),ink:group?.dataset.teamInk};
      }
    }
    const shapes=Object.values(panels);
    let artwork=shapes.length?{x:Math.min(...shapes.map(r=>r.x)),y:Math.min(...shapes.map(r=>r.y)),width:Math.max(...shapes.map(r=>r.x+r.width))-Math.min(...shapes.map(r=>r.x)),height:Math.max(...shapes.map(r=>r.y+r.height))-Math.min(...shapes.map(r=>r.y))}:null;
    const svg=board.querySelector('svg[data-artwork-width][data-artwork-height]'), matrix=svg?.getScreenCTM();
    if(svg&&matrix){
      const width=Number(svg.dataset.artworkWidth),height=Number(svg.dataset.artworkHeight);
      if(width>0&&height>0){
        const top=new DOMPoint(0,0).matrixTransform(matrix),bottom=new DOMPoint(width,height).matrixTransform(matrix);
        artwork={x:top.x,y:top.y,width:bottom.x-top.x,height:bottom.y-top.y};
      }
    }
    window.scorebugDesktop.setDetailsRegions({targets,panels,board:artwork,viewport:{width:innerWidth,height:innerHeight},styleId:preferences.styleId,legacyBlades:preferences.styleId==='nfl-blades'&&!board.querySelector('svg')?.classList.contains('scorebug--variant')}).catch(()=>{});
  });
}
window.addEventListener('resize',()=>{
  fitBoard(getFloatingSlots());
  animations.attach(preferences.orientation);
  syncNativeRegions();
});
const poller = new ScoreboardPoller({ leagueId: preferences.leagueId, date: preferences.date, onUpdate: (next) => { snapshot = next; syncFavoriteFeeds(); render(); updateActivity(); } });
onPreferences((next) => {
  const old=preferences;preferences=next;
  if(JSON.stringify(old.floatingGames)!==JSON.stringify(next.floatingGames))updateFloatingSubscriptions();
  if(old.date!==next.date||old.leagueId!==next.leagueId)poller.setContext({date:next.date,leagueId:next.leagueId});
  syncFavoriteFeeds();
  if(!desktop&&!document.body.hasAttribute('data-pip')&&window.opener&&['orientation','scale','racingRows','leagueId','floatingGames','floatingLayout'].some(key=>old[key]!==next[key])){
    const size=widgetPopupSize(next);
    try{window.resizeTo(size.width+Math.max(0,outerWidth-innerWidth),size.height+Math.max(0,outerHeight-innerHeight));}catch{}
  }
  render();updateActivity();
});
listenCustomScorebugState(next=>{customState=normalizeCustomScorebugState(next);customTheme=customScorebugTheme(customState);render();});
refresh.addEventListener('click', () => { poller.refresh(); floatingPool.refresh(); favoritesFeed.refresh(); activity.refresh(); });
settings.addEventListener('click', () => {
  if (desktop) window.scorebugDesktop.openSettings();
  else if (window.opener && !window.opener.closed) window.opener.focus();
  else window.open(new URL('/', document.baseURI).href, '_blank', 'noopener,noreferrer');
});
gameCenter.addEventListener('click', () => {
  detailsHover.close({ immediate: true });
  if (desktop) window.scorebugDesktop.openGameCenter();
  else window.open(new URL('/game.html', document.baseURI).href, '_blank', 'noopener,noreferrer');
});
close.addEventListener('click', () => { if (desktop) window.scorebugDesktop.closeWidget(); else window.close(); });
function checkAge() { if (snapshot.data && feedIsStale(snapshot.data, Boolean(snapshot.error))) render(); }
updateFloatingSubscriptions();floatingPool.setActive(document.visibilityState!=='hidden');syncFavoriteFeeds();
render(); activity.start();fantasy.start(); poller.start();
let ageTimer = setInterval(checkAge, 1000);
document.addEventListener('visibilitychange',()=>floatingPool.setActive(document.visibilityState!=='hidden'));
window.addEventListener('pagehide', () => { poller.stop(); favoritesFeed.stop(); activity.stop();fantasy.stop();floatingPool.setActive(false); clearInterval(ageTimer); });
window.addEventListener('pageshow', (event) => {
  if (event.persisted) { activity.start();fantasy.start(); poller.start();syncFavoriteFeeds();floatingPool.setActive(document.visibilityState!=='hidden'); clearInterval(ageTimer); ageTimer = setInterval(checkAge, 1000); }
});
