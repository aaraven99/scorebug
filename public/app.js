import { mountFantasyEditor } from './fantasy-editor.js';
import { createFantasyActivity } from './fantasy-activity.js';
import { renderScorebug } from './scorebug.js';
import { getScorebugStyle, DEFAULT_STYLE, styleDescription } from './scorebug-styles.js';
import { referenceForLeague } from './sport-fixtures.js';
import { SUPPORTED_LEAGUES, getSupportedLeague as getLeague, normalizeLeague, sportFor } from './sports.js';
import { leagueLogoPath } from './league-assets.js';
import { normalizeFavorites, normalizeFavoriteStyleIds, normalizeFavoriteLeagueIds, gameLeague, normalizeRacingRows, MIN_RACING_ROWS, MAX_RACING_ROWS } from './preferences-model.js';
import { toggleFavoriteStyleIds, styleOptionGroups, styleOptionLabel, filterScorebugStyles } from './style-favorites.js';
import { localTeamLogo } from './team-assets.js';
import { attachDetailsHover } from './details-hover.js';
import { createGameActivity } from './game-activity.js';
import { createScoreAnimations } from './score-animation.js';
import { eventsForSport, selectSportDemoPlayer, isSessionEvent } from './sport-events.js';
import { mountDesktopUpdates } from './desktop-updates.js';
import { createLiveGameList } from './live-games.js';
import { createFavoritesFeed } from './favorites.js';
import { createAllLeagueLiveFeed } from './live-leagues.js';
import { createFavoriteDirectoryStore, favoriteFromTeam, favoriteSearchKey, favoriteTeamKey, searchFavoriteTeams } from './favorite-search.js';
import { multiviewURL } from './standby-model.js';
import { DEFAULT_CUSTOM_SCOREBUG, normalizeCustomScorebugState, readCustomScorebugState, saveCustomScorebugState, createCustomScorebugId, customScorebugTheme, broadcastCustomScorebugState, listenCustomScorebugState, MAX_CUSTOM_SCOREBUGS } from './custom-scorebugs.js';
import { widgetPopupSize } from './widget-layout.js';
import { observeSearchableSelects, syncSearchableSelects } from './searchable-select.js';
import { initializePreferences, getPreferences, updatePreferences, onPreferences, selectGame, activeGames, ScoreboardPoller, feedIsStale, checkedAgo, gameLabel } from './score-client.js';
import { applyGameTheme, applyScorebugThemeFrame } from './game-theme.js';

const $ = id => document.getElementById(id);
const desktop = Boolean(window.scorebugDesktop);
let activeAppView='watch';
function setActiveView(view,{focus=false}={}){
  if(!['watch','styles','favorites','settings'].includes(view))return;
  activeAppView=view;
  for(const button of document.querySelectorAll('[data-app-view]')){
    const selected=button.dataset.appView===view;
    button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
  }
  for(const panel of document.querySelectorAll('[data-app-panel]'))panel.hidden=panel.dataset.appPanel!==view;
  if(view!=='styles')closeStyleBrowser();
  if(view==='styles')renderStyleGallery();
  if(view==='favorites'&&$('favorite-editor').open)startFavoriteSearch();
  if(focus)document.querySelector(`[data-app-view="${view}"]`)?.focus();
}
function closeStyleBrowser({restoreFocus=false}={}){
  const panel=$('style-browser'),toggle=$('style-browser-toggle');
  if(!panel||panel.hidden)return;
  panel.hidden=true;toggle.setAttribute('aria-expanded','false');
  if(restoreFocus)toggle.focus({preventScroll:true});
}
let preferences = await initializePreferences();
if (!getLeague(preferences.leagueId)) preferences = await updatePreferences({leagueId:'nfl',gameId:null});
let customStorage=null;try{customStorage=localStorage;}catch{}
let customState=readCustomScorebugState(customStorage),customTheme=customScorebugTheme(customState),customDraft=null;
listenCustomScorebugState(next=>{customState=next;customTheme=customScorebugTheme(next);renderDesigner();renderPreview();});
let snapshot = {data:null,error:null,loading:true}, currentSnapshot=snapshot, datedSnapshot=snapshot;
let reference=false, demoReference=false, demoSequence=0, previewContext=null, pipWindow=null, toastTimer, renderedSvg='', lastFavorites='', galleryKey='';
let favoriteStylesKey=null, favoriteLeaguesKey=null, galleryFavoritesKey='', styleFavoriteWrite=Promise.resolve(), leagueFavoriteWrite=Promise.resolve();
let autoFavoriteSelection=null, autoFavoritePaused=false;
let directory=[], directoryLeague=null, favoriteLeague='all', favoriteAdding=false, favoriteResultsKey='', favoriteCoverageKey='', favoriteGlobalStarted=false;
const directoryStore=createFavoriteDirectoryStore({onChange:directoryChanged,leagues:SUPPORTED_LEAGUES});
const directoryController={abort:()=>directoryStore.stop()};
const animations=createScoreAnimations($('scorebug-preview'));
const fantasyEditor = mountFantasyEditor($('fantasy-editor'), fantasyLineup => updatePreferences({ fantasyLineup }));
const fantasy = createFantasyActivity({
  onUpdate: (points, error) => fantasyEditor.setPoints(points, error),
  onEvents: (events, game) => { if (!desktop) animations.enqueueFantasy(events, game); },
});
fantasyEditor.setLineup(preferences.fantasyLineup);
fantasy.setLineup(preferences.fantasyLineup);
onPreferences(next => {
  fantasy.setLineup(next.fantasyLineup);
  fantasyEditor.setLineup(next.fantasyLineup);
});
const activity=createGameActivity({onEvents:(events,game)=>animations.enqueue(desktop ? events : events.filter(event => !fantasy.matches(event)),game),onReset:()=>animations.clear(),onDetails:()=>{renderPreview();renderHealth();}});
const league=()=>getLeague(preferences.leagueId)||getLeague('nfl');
const sampleGame=()=>referenceForLeague(preferences.leagueId,directoryLeague===preferences.leagueId?directory:[]);
const label=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
const race=game=>['race','leaderboard'].includes(game?.kind);
const titleOf=game=>race(game)?game.name||game.sessionName||'Event':`${game?.away?.name||'Away'} at ${game?.home?.name||'Home'}`;
const shortTitle=game=>race(game)?game.name||game.sessionName||'Event':`${game?.away?.abbreviation||'Away'} at ${game?.home?.abbreviation||'Home'}`;
function toast(message){label('toast',message);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,6500);}
function phaseLabel(game){return game?.isLive?'LIVE':({halftime:'HALFTIME',intermission:'BREAK',final:'FINAL',scheduled:'UPCOMING',delayed:'DELAYED',postponed:'POSTPONED',suspended:'SUSPENDED',canceled:'CANCELED'}[game?.phase]||league().name);}
function updateActivity(){activity.setGame(reference?null:selectGame(snapshot.data?.games,preferences),preferences.date||'current',snapshot.data?.fetchedAt,{sourceId:snapshot.data?.sourceId,stale:snapshot.data?.stale,error:Boolean(snapshot.error)});}
function floatingSize(){return widgetPopupSize(preferences);}
function resizeFloatingWindow(){if(!pipWindow||pipWindow.closed)return;try{const size=floatingSize();pipWindow.resizeTo(size.width,size.height);}catch{}}
function changeSelection(patch, { automatic = false } = {}){
  if(!automatic)autoFavoriteSelection=null;
  autoFavoritePaused=!automatic;
  reference=false;demoReference=false;animations.clearDemo();
  if(patch.leagueId && patch.leagueId!==preferences.leagueId){patch={gameId:null,date:null,...(preferences.styleAuto!==false?{styleId:DEFAULT_STYLE}:{}),...patch};previewDetails.close({immediate:true});}
  return updatePreferences(patch,{updateURL:true});
}
function chooseStyle(styleId){
  previewDetails.close({immediate:true});
  return updatePreferences({styleId,styleAuto:false},{updateURL:true});
}
function toggleStyleFavorite(styleId, remove=false){
  // Serialize rapid clicks, and update only the saved-style list. Watching a
  // game, previewing a sample, and choosing a style are independent actions.
  styleFavoriteWrite=styleFavoriteWrite.then(async()=>{
    const current=normalizeFavoriteStyleIds(getPreferences().favoriteStyleIds);
    const favoriteStyleIds=remove?current.filter(id=>id!==styleId):toggleFavoriteStyleIds(current,styleId);
    await updatePreferences({favoriteStyleIds});
    label('style-favorites-status',`${getScorebugStyle(styleId).name} ${favoriteStyleIds.includes(styleId)?'saved to':'removed from'} your favorite styles.`);
  }).catch(()=>toast('Could not save your favorite styles. Please try again.'));
}
const starIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.78 5.64L21 9.55l-4.5 4.39 1.06 6.2L12 17.21l-5.56 2.93 1.06-6.2L3 9.55l6.22-.91Z"/></svg>';
function favoriteStyleButton(style,saved){
  const button=document.createElement('button');button.type='button';button.className='style-favorite-button';button.innerHTML=starIcon;
  setFavoriteStyleButton(button,style,saved);button.addEventListener('click',()=>toggleStyleFavorite(style.id));return button;
}
function setFavoriteStyleButton(button,style,saved){
  button.setAttribute('aria-pressed',String(saved));button.setAttribute('aria-label',`Favorite ${style.name} style`);
  button.title=`${saved?'Remove':'Add'} ${style.name} ${saved?'from':'to'} favorite styles`;
}
function setFavoriteLeagueButton(button, item, saved){
  button.setAttribute('aria-pressed',String(saved));
  button.setAttribute('aria-label',`${saved?'Remove':'Add'} ${item.name} ${saved?'from':'to'} favorite leagues`);
  button.title=`${saved?'Remove':'Add'} ${item.name} ${saved?'from':'to'} favorite leagues`;
}
function toggleFavoriteLeague(){
  leagueFavoriteWrite=leagueFavoriteWrite.then(async()=>{
    const item=league(),ids=normalizeFavoriteLeagueIds(getPreferences().favoriteLeagueIds),saved=ids.includes(item.id);
    const favoriteLeagueIds=saved?ids.filter(id=>id!==item.id):[...ids,item.id];
    await updatePreferences({favoriteLeagueIds});
    label('league-favorites-status',`${item.name} ${saved?'removed from':'added to'} favorite leagues.`);
  }).catch(()=>toast('Could not save this favorite league. Please try again.'));
}
function renderFavoriteLeagues(){
  const ids=normalizeFavoriteLeagueIds(preferences.favoriteLeagueIds),key=JSON.stringify(ids),selected=league();
  const current=$('favorite-current-league');if(!current.firstChild)current.innerHTML=starIcon;setFavoriteLeagueButton(current,selected,ids.includes(selected.id));
  const root=$('favorite-league-picks');
  if(key!==favoriteLeaguesKey){
    favoriteLeaguesKey=key;
    const focusedId=document.activeElement?.dataset.favoriteLeagueId;
    root.replaceChildren();
    for(const id of ids){
      const item=getLeague(id);if(!item)continue;
      const button=document.createElement('button');button.type='button';button.className='favorite-league-pick';button.dataset.favoriteLeagueId=id;button.textContent=item.name;
      button.addEventListener('click',()=>changeSelection({leagueId:id,gameId:null,date:null}));root.append(button);
    }
    $('favorite-leagues-empty').hidden=ids.length>0;
    if(focusedId)root.querySelector(`[data-favorite-league-id="${CSS.escape(focusedId)}"]`)?.focus({preventScroll:true});
  }
  for(const button of root.querySelectorAll('[data-favorite-league-id]'))button.setAttribute('aria-pressed',String(button.dataset.favoriteLeagueId===selected.id));
}
function renderStyleFavorites(){
  const ids=normalizeFavoriteStyleIds(preferences.favoriteStyleIds),key=JSON.stringify(ids),selected=getScorebugStyle(preferences.styleId);
  const current=$('favorite-current-style');if(!current.firstChild)current.innerHTML=starIcon;setFavoriteStyleButton(current,selected,ids.includes(selected.id));
  if(key!==favoriteStylesKey){
    favoriteStylesKey=key;
    const select=$('style-select');select.replaceChildren();
    for(const group of styleOptionGroups(ids)){
      const optgroup=document.createElement('optgroup');optgroup.label=group.label;optgroup.dataset.styleGroup=group.id;
      for(const style of group.styles)optgroup.append(new Option(styleOptionLabel(style),style.id));select.append(optgroup);
    }
    const root=$('favorite-style-picks'),active=document.activeElement,wasFocused=root.contains(active),focusedStyle=active?.closest('[data-style-id]')?.dataset.styleId;
    const oldIndex=[...root.children].findIndex(chip=>chip.dataset.styleId===focusedStyle),removing=active?.hasAttribute('data-remove-style');root.replaceChildren();
    for(const id of ids){
      const style=getScorebugStyle(id),chip=document.createElement('span');chip.className='favorite-style-chip';chip.dataset.styleId=id;
      const pick=document.createElement('button');pick.type='button';pick.className='favorite-style-pick';pick.dataset.pickStyle=id;pick.textContent=`${style.name} · ${style.era}`;pick.setAttribute('aria-label',`Use ${style.name} (${style.era}) style`);pick.addEventListener('click',()=>chooseStyle(id));
      const remove=document.createElement('button');remove.type='button';remove.className='favorite-style-remove';remove.dataset.removeStyle=id;remove.textContent='×';remove.setAttribute('aria-label',`Remove ${style.name} from favorite styles`);remove.addEventListener('click',()=>toggleStyleFavorite(id,true));
      chip.append(pick,remove);root.append(chip);
    }
    $('favorite-styles-empty').hidden=ids.length>0;
    if(wasFocused){
      const chip=[...root.children].find(item=>item.dataset.styleId===focusedStyle)||root.children[Math.min(Math.max(0,oldIndex),root.children.length-1)];
      (chip?.querySelector(removing?'[data-remove-style]':'[data-pick-style]')||current).focus({preventScroll:true});
    }
  }
  for(const button of $('favorite-style-picks').querySelectorAll('[data-pick-style]')){
    const active=button.dataset.pickStyle===selected.id;button.setAttribute('aria-pressed',String(active));button.parentElement.dataset.selected=String(active);
  }
}
function readCustomDesignForm(id=customState.activeId||createCustomScorebugId()){
  return normalizeCustomScorebugState({designs:[{
    ...DEFAULT_CUSTOM_SCOREBUG,id,name:$('custom-design-name').value,
    panelMode:$('custom-panel-mode').value,awayColor:$('custom-away-color').value,homeColor:$('custom-home-color').value,
    backgroundColor:$('custom-background-color').value,accentColor:$('custom-accent-color').value,textColor:$('custom-text-color').value,
    shape:$('custom-shape').value,font:$('custom-font').value,showLogos:$('custom-show-logos').checked,
  }]}).designs[0];
}
function applyCustomDesignForm(value){
  const design=value||DEFAULT_CUSTOM_SCOREBUG;
  $('custom-design-name').value=design.name;$('custom-panel-mode').value=design.panelMode;
  $('custom-away-color').value=design.awayColor;$('custom-home-color').value=design.homeColor;
  $('custom-background-color').value=design.backgroundColor;$('custom-accent-color').value=design.accentColor;$('custom-text-color').value=design.textColor;
  $('custom-shape').value=design.shape;$('custom-font').value=design.font;$('custom-show-logos').checked=design.showLogos;
  $('custom-away-color').disabled=design.panelMode!=='custom';$('custom-home-color').disabled=design.panelMode!=='custom';
}
function renderCustomPreview(value=readCustomDesignForm()){
  $('custom-design-preview').innerHTML=renderScorebug(sampleGame(),{idPrefix:'custom-preview',styleId:DEFAULT_STYLE,customTheme:value,orientation:'horizontal',interactive:false,demo:true});
}
function renderDesigner(){
  customState=normalizeCustomScorebugState(customState);
  const select=$('custom-design-select'),selected=customState.designs.find(item=>item.id===customState.activeId)||null;
  const previous=select.value;select.replaceChildren(new Option('Blades · Original',''));
  for(const design of customState.designs)select.add(new Option(design.name,design.id));
  select.value=customState.activeId&&customState.designs.some(item=>item.id===customState.activeId)?customState.activeId:previous&&customState.designs.some(item=>item.id===previous)?previous:'';
  customState.activeId=select.value||null;customTheme=customScorebugTheme(customState);
  applyCustomDesignForm(selected?.id===customState.activeId?selected:null);
  label('custom-design-count',`${customState.designs.length} saved`);
  $('custom-design-create').disabled=customState.designs.length>=MAX_CUSTOM_SCOREBUGS;
  $('custom-design-save').disabled=!customState.activeId;$('custom-design-delete').hidden=!customState.activeId;$('custom-design-export').disabled=!customState.activeId;
  renderCustomPreview(selected?.id===customState.activeId?selected:null);
}
function persistCustomDesigns(message){
  customState=normalizeCustomScorebugState(customState);customTheme=customScorebugTheme(customState);
  if(!saveCustomScorebugState(customStorage,customState))label('custom-design-status','Could not save on this device. Check storage space and try again.');
  else label('custom-design-status',message);
  broadcastCustomScorebugState(customState);renderDesigner();renderPreview();
}
function createCustomDesign(){
  if(customState.designs.length>=MAX_CUSTOM_SCOREBUGS){label('custom-design-status',`You can save up to ${MAX_CUSTOM_SCOREBUGS} designs.`);return;}
  const design=readCustomDesignForm();customState={...customState,activeId:design.id,designs:[...customState.designs,design]};persistCustomDesigns(`Saved “${design.name}”.`);
}
function saveCustomDesign(){
  if(!customState.activeId)return;
  const design=readCustomDesignForm(customState.activeId);customState={...customState,designs:customState.designs.map(item=>item.id===design.id?design:item)};persistCustomDesigns(`Saved changes to “${design.name}”.`);
}
function deleteCustomDesign(){
  const design=customState.designs.find(item=>item.id===customState.activeId);if(!design)return;
  customState={...customState,activeId:null,designs:customState.designs.filter(item=>item.id!==design.id)};persistCustomDesigns(`Deleted “${design.name}”. Blades is active again.`);
}
function exportCustomDesign(){
  const design=customState.designs.find(item=>item.id===customState.activeId);if(!design)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,design},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=`${design.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'scorebug-design'}.json`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  label('custom-design-status',`Exported “${design.name}” as a shareable JSON file.`);
}
async function importCustomDesign(file){
  if(!file)return;
  if(file.size>32768){label('custom-design-status','That file is too large to be a scorebug design.');return;}
  if(customState.designs.length>=MAX_CUSTOM_SCOREBUGS){label('custom-design-status',`Delete a saved design first. You can save up to ${MAX_CUSTOM_SCOREBUGS}.`);return;}
  try{
    const record=JSON.parse(await file.text()),imported=normalizeCustomScorebugState({designs:[record?.design||record]}).designs[0];
    if(!imported)throw new Error('Invalid design');
    const design={...imported,id:createCustomScorebugId()};customState={...customState,activeId:design.id,designs:[...customState.designs,design]};
    persistCustomDesigns(`Imported “${design.name}”.`);
  }catch{label('custom-design-status','Could not read that file. Import a Scorebug design JSON file.');}
}
const chooseGame=game=>changeSelection({leagueId:gameLeague(game),gameId:game.id,date:null});
const liveList=createLiveGameList($('live-games'),{onChoose:chooseGame,onFocusedGameRemoved:()=>$('other-games').querySelector('summary').focus({preventScroll:true})});
const otherLiveList=createLiveGameList($('other-live-games'),{onChoose:chooseGame,onFocusedGameRemoved:()=>$('other-live-toggle').focus({preventScroll:true})});
const favoriteList=createLiveGameList($('favorite-games'),{onChoose:chooseGame,onFocusedGameRemoved:()=>$('favorite-editor').querySelector('summary').focus({preventScroll:true})});
const favoritesFeed=createFavoritesFeed({onUpdate:()=>renderFavorites()});
let otherLiveExpanded=false;
const allLeagueLiveFeed=createAllLeagueLiveFeed({leagues:SUPPORTED_LEAGUES,onUpdate:()=>renderOtherLiveGames()});
function renderOtherLiveGames(){
  if(!otherLiveExpanded)return;
  const value=allLeagueLiveFeed.result(preferences.favoriteLeagueIds);
  otherLiveList.render(value.games,{selectedId:preferences.gameId,showLeague:true});
  label('other-live-message',value.loading?`Checking ${value.checked} of ${value.total} other leagues…${value.games.length?` Found ${value.games.length} live so far.`:''}`:
    value.games.length?`${value.games.length} live ${value.games.length===1?'game or event':'games and events'} across other leagues.${value.unavailable?` ${value.unavailable} feeds could not be checked.`:''}`:
    `No live games found in the other ${value.checked} leagues.${value.unavailable?` ${value.unavailable} feeds could not be checked.`:''}`);
}
function setOtherLiveExpanded(expanded){
  otherLiveExpanded=expanded;
  const button=$('other-live-toggle');button.setAttribute('aria-expanded',String(expanded));button.textContent=expanded?'Hide games in other leagues':'Show live games in other leagues';
  $('other-live-panel').hidden=!expanded;
  if(expanded)allLeagueLiveFeed.start(preferences.leagueId);else allLeagueLiveFeed.stop();
  renderOtherLiveGames();
}
function renderFavorites(){
  const favorites=normalizeFavorites(preferences.favorites), encoded=JSON.stringify(favorites);
  if(encoded!==lastFavorites){
    lastFavorites=encoded;const root=$('favorite-chips');root.replaceChildren();
    for(const item of favorites){
      const chip=document.createElement('span');chip.className='favorite-chip';
      // Decorative logos must not hold up page load or move the Remove button.
      if(item.logo){const img=document.createElement('img');img.loading='lazy';img.width=19;img.height=19;img.src=item.logo;img.alt='';img.addEventListener('error',()=>img.style.visibility='hidden',{once:true});chip.append(img);}
      chip.append(document.createTextNode(item.name||item.abbreviation||item.teamId));
      const small=document.createElement('small');small.textContent=getLeague(item.leagueId)?.name||item.leagueId;chip.append(small);
      const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label',`Remove ${item.name||item.teamId} from favorites`);remove.addEventListener('click',()=>{updatePreferences({favorites:preferences.favorites.filter(v=>!(v.leagueId===item.leagueId&&v.teamId===item.teamId))});$('favorite-editor').querySelector('summary').focus({preventScroll:true});});chip.append(remove);root.append(chip);
    }
    renderDirectory();
  }
  const {games,unavailable,pending}=favoritesFeed.result();
  if(preferences.autoFavoriteTeams!==false&&!autoFavoritePaused&&!preferences.date&&(!preferences.gameId||preferences.gameId===autoFavoriteSelection)){
    const next=games.find(game=>game.phase==='live'&&!game.favoriteFeedDelayed);
    if(next&&next.id!==autoFavoriteSelection){autoFavoriteSelection=next.id;updatePreferences({leagueId:gameLeague(next),gameId:next.id,date:null}).catch(()=>{autoFavoriteSelection=null;});}
  }
  if(autoFavoriteSelection&&preferences.gameId===autoFavoriteSelection&&!feedIsStale(currentSnapshot.data,Boolean(currentSnapshot.error))){
    const followed=selectGame(currentSnapshot.data?.games,preferences);
    if(followed?.phase==='final'){autoFavoriteSelection=null;updatePreferences({gameId:null,date:null}).catch(()=>{});}
  }
  favoriteList.render(games,{selectedId:preferences.gameId,showLeague:true});
  label('favorites-count',favorites.length?`${favorites.length} saved`: '');
  label('favorites-count-watch',favorites.length?`${games.length} playing now`: '');
  label('favorites-message',!favorites.length?'Add your teams for a shortcut when they’re playing.':games.length?'Your live favorites. These games also remain in their league’s Live now list.':pending?'Checking your favorite teams…':unavailable?'Some favorite feeds are delayed. Reconnecting automatically.':'None of your favorites are playing live right now.');
}
function favoriteMatches(){
  const query=$('favorite-search').value;
  return searchFavoriteTeams(directoryStore.teams(),query,{leagueId:favoriteLeague,preferredLeagueId:preferences.leagueId,limit:favoriteSearchKey(query)?20:8});
}
function renderDirectory(){
  const query=$('favorite-search').value,hasQuery=Boolean(favoriteSearchKey(query)),matches=favoriteMatches();
  const progress=directoryStore.progress(favoriteLeague==='all'?undefined:[favoriteLeague]),busy=progress.loading+progress.queued>0;
  const name=favoriteLeague==='all'?'all sports':getLeague(favoriteLeague)?.name||favoriteLeague;
  const root=$('favorite-results'),saved=new Set(normalizeFavorites(preferences.favorites).map(item=>`${item.leagueId}/${item.teamId}`));
  const key=JSON.stringify([favoriteLeague,query,favoriteAdding,matches.teams.map(team=>[favoriteTeamKey(team),team.name,team.abbreviation,team.logo,saved.has(favoriteTeamKey(team))])]);
  if(root&&key!==favoriteResultsKey){
    favoriteResultsKey=key;
    const focusKey=root.contains(document.activeElement)?document.activeElement.dataset.favoriteKey:null;
    root.replaceChildren();
    for(const team of matches.teams){
      const item=document.createElement('li'),button=document.createElement('button'),teamKey=favoriteTeamKey(team),alreadySaved=saved.has(teamKey);
      button.type='button';button.className='favorite-result';button.dataset.favoriteKey=teamKey;button.disabled=alreadySaved||favoriteAdding;
      button.setAttribute('aria-label',`${alreadySaved?'Saved':'Add'} ${team.name} (${getLeague(team.leagueId)?.name||team.leagueId})${alreadySaved?'':' to favorites'}`);
      const logo=localTeamLogo(team);if(logo){const image=document.createElement('img');image.src=logo;image.alt='';image.addEventListener('error',()=>image.hidden=true,{once:true});button.append(image);}
      const title=document.createElement('span');title.className='favorite-result-name';title.textContent=team.name;button.append(title);
      const leagueName=document.createElement('span');leagueName.className='favorite-result-league';leagueName.textContent=getLeague(team.leagueId)?.name||team.leagueId;button.append(leagueName);
      const action=document.createElement('span');action.className='favorite-result-action';action.textContent=alreadySaved?'Saved':'Add';button.append(action);
      button.addEventListener('click',()=>addFavoriteTeam(team));item.append(button);root.append(item);
    }
    if(focusKey){const next=[...root.querySelectorAll('button')].find(button=>button.dataset.favoriteKey===focusKey&&!button.disabled);(next||$('favorite-search')).focus({preventScroll:true});}
  }
  root?.setAttribute('aria-busy',String(busy));
  const allSaved=matches.total>0&&matches.total===matches.teams.length&&matches.teams.every(team=>saved.has(favoriteTeamKey(team)));
  let status;
  if(matches.total){
    status=hasQuery?`${matches.total} ${matches.total===1?'match':'matches'}. ${matches.total>matches.teams.length?`Showing the first ${matches.teams.length}. `:''}${allSaved?'Already in your favorites.':'Choose a team to add it.'}`
      :`Showing ${matches.teams.length} of ${matches.total}${favoriteLeague==='all'?'':` ${name}`} teams or competitors. Type a name to narrow the list.`;
  }else if(busy)status='No matches yet. Keep typing; results will appear as the directories load.';
  else if(progress.failed||progress.missing||progress.retryable)status='No matches in the loaded directories. Some leagues are still unavailable; try loading them again below.';
  else if(hasQuery)status=`No matches in the available ${favoriteLeague==='all'?'team and competitor directories':name+' directory'}. Try a shorter name or another spelling.`;
  else status=`The ${name} feed has not supplied any teams or competitors for its current coverage.`;
  if(busy)status+=` Loading directories: ${progress.loaded} of ${progress.total} leagues available.`;
  else if(favoriteGlobalStarted&&favoriteLeague==='all')status+=` ${progress.loaded} of ${progress.total} league directories loaded.`;
  if(matches.total&&progress.failed)status+=` ${progress.failed} ${progress.failed===1?'league could':'leagues could'} not refresh; any cached teams remain searchable.`;
  if(progress.partial)status+=' Some directories have limited coverage; see search coverage below.';
  if(!favoriteGlobalStarted&&favoriteLeague==='all')status+=' Open this section to search every supported league automatically.';
  label('favorite-directory-status',status);
  const retry=$('favorite-retry');if(retry){retry.hidden=busy||(!progress.failed&&!progress.missing&&!progress.retryable);retry.textContent=favoriteLeague==='all'?'Retry missing league directories':`Retry ${name} directory`;}
  renderFavoriteCoverage();
}
function renderFavoriteCoverage(){
  const root=$('favorite-coverage'),summary=$('favorite-coverage-summary'),list=$('favorite-coverage-list');
  if(!root||!summary||!list)return;
  root.hidden=!favoriteGlobalStarted;
  const progress=directoryStore.progress();
  summary.textContent=`Search coverage: ${progress.loaded} of ${progress.total} leagues loaded${progress.failed?` · ${progress.failed} unavailable`:''}`;
  const key=JSON.stringify(progress.leagues.map(state=>[state.leagueId,state.teams.length,state.loading,state.queued,Boolean(state.error),state.loadedAt,state.stale,state.fromCache,state.coverage]));
  if(key===favoriteCoverageKey)return;favoriteCoverageKey=key;list.replaceChildren();
  for(const state of progress.leagues){
    const item=document.createElement('li'),name=getLeague(state.leagueId)?.name||state.leagueId;
    let status=state.loading?'Loading…':state.queued?'Waiting to load…':state.error?state.loadedAt===null?'Unavailable; retry to check this league.':`${state.teams.length} cached entries; refresh unavailable.`
      :state.loadedAt===null?'Not loaded yet.':`${state.teams.length} ${state.coverage?.scope==='event'?'reported event entrants':'teams or competitors'}${state.stale?' · delayed source':state.fromCache?' · saved directory':''}.`;
    if(state.coverage?.message&&!state.loading&&!state.queued)status+=` ${state.coverage.message}`;
    item.textContent=`${name}: ${status}`;item.dataset.leagueId=state.leagueId;list.append(item);
  }
}
function directoryChanged(id){
  const current=directoryStore.get(preferences.leagueId);directory=current.teams;directoryLeague=current.loadedAt===null?null:preferences.leagueId;
  renderDirectory();
  if(id===preferences.leagueId){if(reference||demoReference)renderPreview();galleryKey='';renderStyleGallery();}
}
function loadDirectory(id=preferences.leagueId,options={}){
  const pending=directoryStore.load(id,{priority:true,...options});directoryChanged(id);return pending;
}
function startFavoriteSearch(options={}){
  favoriteGlobalStarted=true;
  const pending=directoryStore.loadAll({priorityId:favoriteLeague==='all'?preferences.leagueId:favoriteLeague,...options});
  renderDirectory();return pending;
}
async function addFavoriteTeam(team){
  if(favoriteAdding)return;
  const favorites=normalizeFavorites(preferences.favorites);
  if(favorites.some(item=>item.leagueId===team.leagueId&&item.teamId===team.id)){toast('That team is already in your favorites.');return;}
  if(favorites.length>=64){toast('You can save up to 64 favorites. Remove one to add another.');return;}
  const item=favoriteFromTeam(team);
  if(!item)return;
  favoriteAdding=true;renderDirectory();
  try{await updatePreferences({favorites:[...favorites,item]});toast(`${team.name} added to favorites.`);$('favorite-search').focus({preventScroll:true});}
  finally{favoriteAdding=false;renderDirectory();}
}
function renderLiveGames(){
  const games=activeGames(currentSnapshot.data?.games),delayed=Boolean(currentSnapshot.error||(currentSnapshot.data&&feedIsStale(currentSnapshot.data)));
  const selected=preferences.gameId||!preferences.date?selectGame(currentSnapshot.data?.games,preferences):null;
  liveList.render(games,{selectedId:selected?.id,delayed});
  label('live-games-count',currentSnapshot.data?`${games.length} ${league().kind==='match'?(games.length===1?'game':'games'):(games.length===1?'session':'sessions')}`:'');
  label('live-games-message',!currentSnapshot.data?currentSnapshot.error?'Unable to check live events. Reconnecting…':'Looking for live events…':delayed?'Feed delayed. Showing the last received events while we reconnect.':games.length?`Live in ${league().name}. Choose an event to keep watching it.`:`No ${league().name} events are live right now. Open Other games for the schedule and results.`);
  $('live-games-message').className=`live-games-message${delayed?' delayed':''}`;
  const canSearchOther=Boolean(currentSnapshot.data&&!currentSnapshot.error&&!feedIsStale(currentSnapshot.data)&&games.length===0);
  $('other-live-toggle').hidden=!canSearchOther;
  if(!canSearchOther&&otherLiveExpanded)setOtherLiveExpanded(false);
  const automatic=(!preferences.gameId&&!preferences.date)||preferences.gameId===autoFavoriteSelection,pinned=preferences.gameId?selectGame(snapshot.data?.games,preferences):null;
  const followingFavorite=preferences.gameId===autoFavoriteSelection&&Boolean(pinned);
  $('follow-live').setAttribute('aria-pressed',String(automatic));
  label('selection-mode',followingFavorite?`Automatically following your live favorite: ${shortTitle(pinned)}.`:automatic?'Automatic follows a live favorite in this league first, then another active game.':pinned?`Pinned to ${shortTitle(pinned)}. Choose Automatic to follow live games again.`:preferences.gameId?'Your selected event stays pinned. Choose Automatic to follow live games again.':'Browsing a date. Live now still shows the current events.');
  favoritesFeed.sync(preferences,currentSnapshot);renderFavorites();
}
let demoSport=null,demoGame=null;
function renderDemoControls(game,sample){
  const matchup=game||sampleGame(),sport=sportFor(matchup),select=$('demo-team');
  const key=`${matchup.id}:${(matchup.entries||[]).map(entry=>entry.id).join(',')}`;
  if(demoGame!==key){const old=select.value;select.replaceChildren();if(race(matchup)){for(const entry of (matchup.entries||[]).slice(0,24))select.add(new Option(entry.athlete?.name||entry.name||entry.team?.name||'Competitor',entry.id||entry.athlete?.id||entry.team?.id));if(!select.options.length)select.add(new Option('Session','session'));}else{for(const side of ['away','home'])select.add(new Option(`${side==='away'?'Away':'Home'} · ${matchup[side].abbreviation}`,side));}if([...select.options].some(o=>o.value===old))select.value=old;demoGame=key;}
  if(demoSport!==sport){const control=$('demo-event');control.replaceChildren();for(const spec of eventsForSport(sport))control.add(new Option(spec.title.toLowerCase().replace(/^./,v=>v.toUpperCase()),spec.kind));demoSport=sport;}
  const sessionEvent=isSessionEvent($('demo-event').value,sport);
  $('demo-competitor-control').hidden=sessionEvent;select.disabled=sessionEvent;
  label('demo-competitor-label',sport==='racing'?'Driver':race(matchup)?'Competitor':'Team');
  label('demo-status',`Preview only — live scores stay unchanged.${sample||!game?' Sample data is being shown.':''}`);
}
function renderRacingControls(game){
  const enabled=league().sport==='racing';$('racing-row-controls').hidden=!enabled;
  if(!enabled)return;
  const count=game?.entries?.length||0,rows=normalizeRacingRows(preferences.racingRows);
  const maximum=Math.min(MAX_RACING_ROWS,Math.max(20,count||22,rows));
  $('racing-rows').min=String(MIN_RACING_ROWS);$('racing-rows').max=String(maximum);$('racing-rows').value=String(rows);
  label('racing-rows-value',`${rows} rows`);
  label('racing-rows-note',count?`${Math.min(count,rows)} of ${count} drivers shown. Slide right to show the full field.`:'Show the front runners or expand to the full field. Drivers appear when the feed reports them.');
}
function coverageText(){
  const data=snapshot.data;
  const active=activity.getDisplayGame(selectGame(data?.games,preferences));
  const coverage=active?.coverage||data?.coverage;
  if(typeof coverage==='string')return coverage;
  const note=coverage?.note||coverage?.message||coverage?.description||data?.coverageNote;
  if(note)return `${active?.timingStale?'Timing delayed. ':''}${String(note)}`;
  if(league().id==='f1')return 'Practice, qualifying, sprint and race sessions are listed when scheduled. Public timing may be delayed; gaps, tyres and flags appear only when reported. Genuine live OpenF1 timing requires a configured paid account.';
  return '';
}
function renderHealth(){
  const stale=snapshot.data&&feedIsStale(snapshot.data,Boolean(snapshot.error));
  label('checked-at',snapshot.error||stale?`Reconnecting · ${checkedAgo(snapshot.data).toLowerCase()}`:snapshot.data?.feedStatus==='backup'?`Backup feed · ${checkedAgo(snapshot.data).toLowerCase()}`:checkedAgo(snapshot.data));
  $('feed-health').querySelector('.health-dot').className=`health-dot${snapshot.error||stale?' error':snapshot.data?'':' pending'}`;
  label('coverage-note',coverageText());
  if(stale)renderPreview();
}
function renderPreview(){
  const selected=selectGame(snapshot.data?.games,preferences);if(selected)demoReference=false;
  const sample=reference||demoReference,game=sample?sampleGame():activity.getDisplayGame(selected);
  const delayed=!sample&&(feedIsStale(snapshot.data,Boolean(snapshot.error))||game?.timingStale);
  applyGameTheme(document.documentElement,game,preferences,{stale:delayed});
  const selectedStyle=getScorebugStyle(preferences.styleId);label('preview-style-name',customTheme?.name||`${selectedStyle.name} · ${selectedStyle.era}`);
  const context=`${sample?'sample':'live'}:${game?.id||'none'}:${preferences.date||'current'}:${preferences.styleId}:${customTheme?.id||''}`;
  if(context!==previewContext){previewContext=context;animations.clearDemo();}
  const root=$('scorebug-preview');
  applyScorebugThemeFrame(root,game,preferences,{stale:delayed});
  if(game){
    const html=renderScorebug(game,{idPrefix:'preview',styleId:preferences.styleId,customTheme,racingRows:preferences.racingRows,orientation:preferences.orientation,demo:sample,stale:delayed});
    if(html!==renderedSvg){root.innerHTML=html;renderedSvg=html;}animations.attach(preferences.orientation);
    label('game-title',titleOf(game));label('phase-badge',sample?'SAMPLE':phaseLabel(game));
    $('phase-badge').className=`status-pill${!sample&&game.isLive?' live':''}${!sample&&feedIsStale(snapshot.data,Boolean(snapshot.error))?' error':''}`;
  }else{
    renderedSvg='';root.replaceChildren();const node=document.createElement('div');node.className=`empty-scorebug${snapshot.error?' error':''}`;node.textContent=snapshot.loading?`Connecting to ${league().name}`:snapshot.error?'Unable to reach the score feed':preferences.gameId?'This event is not in the selected schedule':`No ${league().name} events for this date`;root.append(node);
    label('game-title',snapshot.loading?'Finding your game…':'Choose an event above');label('phase-badge',snapshot.error?'OFFLINE':snapshot.loading?'CONNECTING':'NO EVENT');$('phase-badge').className=`status-pill${snapshot.error?' error':''}`;
  }
  label('preview-caption',sample?'Sample data · preview only':race(game)?'Hover the timing area for standings and session details.':'Hover a logo or timeout marks for team stats; hover the middle to compare.');
  $('reference-note').hidden=!sample;$('reference-toggle').setAttribute('aria-pressed',String(sample));label('reference-toggle',sample?'Back to live':'Sample matchup');
  renderDemoControls(game,sample);
  renderRacingControls(game);
}
function renderGames(){
  const games=snapshot.data?.games||[],current=selectGame(games,preferences),select=$('game-select'),options=new Map([...select.options].map(option=>[option.value,option]));
  const desired=games.length?games.map(game=>[game.id,`${gameLabel(game)} · ${phaseLabel(game)}`]):[['',snapshot.loading?'Loading events…':'No events available — try another date']];
  desired.forEach(([value,text],index)=>{const option=options.get(value)||new Option(text,value);if(option.text!==text)option.text=text;if(select.options[index]!==option)select.insertBefore(option,select.options[index]||null);options.delete(value);});for(const option of options.values())option.remove();select.disabled=!games.length;select.value=current?.id||'';
  label('games-count',games.length?`${games.length} EVENTS`:league().name);
  $('multiview-add').hidden=!current;
  if(current) $('multiview-add').href=multiviewURL(preferences,current);
  const floatingButton=$('floating-board-add');
  floatingButton.hidden=!current;
  const floatingGames=preferences.floatingGames||[];
  const alreadyFloating=Boolean(current&&floatingGames.some(item=>item.leagueId===preferences.leagueId&&item.gameId===current.id&&item.date===(preferences.date||null)));
  floatingButton.disabled=Boolean(current&&!alreadyFloating&&floatingGames.length>=4);
  floatingButton.textContent=alreadyFloating?'Remove from floating view':floatingGames.length>=4?'Floating view full':'Add to floating view';
  floatingButton.title=alreadyFloating?'Remove this game from the snapped scorebug':floatingGames.length>=4?'Remove a game before adding another':'Show this game in the snapped scorebug';
  const delayed=snapshot.data&&feedIsStale(snapshot.data,Boolean(snapshot.error));$('feed-error').hidden=!snapshot.error&&!delayed;label('feed-error',snapshot.error||delayed?'Reconnecting automatically. The last received data stays visible and is marked as delayed.':'');
  const teams=$('match-teams');teams.replaceChildren();
  if(current){
    if(race(current))teams.append(document.createTextNode(titleOf(current)));
    else for(const [index,team] of [current.away,current.home].entries()){
      if(index){const versus=document.createElement('span');versus.className='versus';versus.textContent='AT';teams.append(versus);}
      const el=document.createElement('span');el.className='team';const logoPath=localTeamLogo(team);if(logoPath){const logo=document.createElement('img');logo.src=logoPath;logo.alt='';logo.width=31;logo.height=31;logo.addEventListener('error',()=>logo.hidden=true,{once:true});el.append(logo);}el.append(document.createTextNode(team.abbreviation));teams.append(el);
    }
    const time=new Date(current.startTime||'');label('match-meta',[Number.isFinite(time.getTime())?time.toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):null,current.broadcast,current.venue].filter(Boolean).join(' · '));
    label('last-play',current.lastPlay||(current.state==='pre'?'The scorebug will update automatically when the event starts.':current.status||'Waiting for the next update.'));
    document.title=`${gameLabel(current)} — Scorebug`;
  }else{teams.textContent='Choose an event or use Automatic.';label('match-meta','Choose an event or a different date.');label('last-play',snapshot.loading?'Waiting for the feed…':'No event information available.');document.title='Scorebug — Live sports, your way';}
}
function renderStyleGallery(){
  if($('style-browser').hidden)return;
  const query=$('style-search').value.trim(),all=$('all-styles').checked,favoritesOnly=$('favorite-styles-only').checked,ids=normalizeFavoriteStyleIds(preferences.favoriteStyleIds);
  const key=JSON.stringify([preferences.leagueId,preferences.styleId,query,all,favoritesOnly]),savedKey=JSON.stringify(ids);
  if(key===galleryKey&&savedKey===galleryFavoritesKey)return;
  if(key===galleryKey&&!favoritesOnly){
    galleryFavoritesKey=savedKey;
    for(const card of $('style-gallery').querySelectorAll('.style-card'))setFavoriteStyleButton(card.querySelector('[data-style-action="favorite"]'),getScorebugStyle(card.dataset.styleId),ids.includes(card.dataset.styleId));
    return;
  }
  galleryKey=key;galleryFavoritesKey=savedKey;
  const game=sampleGame(),root=$('style-gallery'),active=document.activeElement,focusedCard=active?.closest('.style-card');
  const wasFocused=root.contains(active),focusedStyle=focusedCard?.dataset.styleId,action=active?.dataset.styleAction,oldIndex=[...root.children].indexOf(focusedCard);root.replaceChildren();
  const styles=filterScorebugStyles({favoriteStyleIds:ids,favoritesOnly,allSports:all,sport:league().sport,query});
  for(const style of styles){
    const card=document.createElement('div');card.className='style-card';card.dataset.styleId=style.id;card.dataset.selected=String(style.id===preferences.styleId);
    const button=document.createElement('button');button.type='button';button.className='style-card-select';button.dataset.styleAction='choose';button.setAttribute('aria-pressed',String(style.id===preferences.styleId));button.setAttribute('aria-label',`Use ${style.name} style`);
    const preview=document.createElement('div');preview.className='style-card-preview';preview.setAttribute('aria-hidden','true');preview.innerHTML=renderScorebug(game,{idPrefix:`card-${style.id}`,styleId:style.id,orientation:'horizontal',interactive:false});
    const title=document.createElement('strong');title.textContent=style.name;const subtitle=document.createElement('small');subtitle.textContent=style.era;subtitle.hidden=favoritesOnly;
    button.append(preview,title);button.addEventListener('click',()=>chooseStyle(style.id));
    const footer=document.createElement('div');footer.className='style-card-footer';const star=favoriteStyleButton(style,ids.includes(style.id));star.dataset.styleAction='favorite';footer.append(subtitle,star);card.append(button,footer);root.append(card);
  }
  if(!styles.length){
    const empty=document.createElement('div');empty.className='style-gallery-empty';
    const title=document.createElement('strong'),copy=document.createElement('p'),reset=document.createElement('button');reset.type='button';reset.className='secondary-button';
    const noFavorites=favoritesOnly&&!ids.length;title.textContent=noFavorites?'No favorite styles yet.':favoritesOnly?'No favorite styles match.':'No styles match.';
    copy.textContent=noFavorites?'Star a look beside the selector or on any style card. It will be saved here.':'Try a different search, or include styles from all sports.';
    reset.textContent=noFavorites?'Browse all styles':'Clear filters';reset.addEventListener('click',()=>{$('style-search').value='';$('all-styles').checked=true;if(noFavorites)$('favorite-styles-only').checked=false;renderStyleGallery();$('style-search').focus({preventScroll:true});});
    empty.append(title,copy,reset);root.append(empty);
  }
  if(wasFocused){
    const card=[...root.querySelectorAll('.style-card')].find(item=>item.dataset.styleId===focusedStyle)||root.querySelectorAll('.style-card')[Math.min(Math.max(0,oldIndex),styles.length-1)];
    (card?.querySelector(`[data-style-action="${action==='favorite'?'favorite':'choose'}"]`)||$('favorite-styles-only')).focus({preventScroll:true});
  }
}
function renderPreferences(){
  const scale=Number(preferences.scale)||1,vertical=preferences.orientation==='vertical';$('size-range').value=String(scale);label('size-value',`${Math.round(scale*100)}%`);
  $('floating-layout-select').value=preferences.floatingLayout==='stacked'?'stacked':'side-by-side';$('floating-layout-select').disabled=vertical;$('floating-layout-note').hidden=!vertical;
  for(const button of $('browser-layout-controls').querySelectorAll('button[data-orientation]'))button.setAttribute('aria-pressed',String(button.dataset.orientation===(vertical?'vertical':'horizontal')));
  $('scorebug-preview').style.width=`${(vertical?144:520)*scale}px`;$('preview-stage').dataset.orientation=vertical?'vertical':'horizontal';
  $('date-input').value=preferences.date?`${preferences.date.slice(0,4)}-${preferences.date.slice(4,6)}-${preferences.date.slice(6,8)}`:'';$('snap-checkbox').checked=preferences.snapEnabled!==false;$('lock-checkbox').checked=Boolean(preferences.locked);
  for(const button of $('anchor-grid').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.anchor===preferences.anchor));
  renderStyleFavorites();renderFavoriteLeagues();$('league-select').value=preferences.leagueId;$('game-league-select').value=preferences.leagueId;$('style-select').value=getScorebugStyle(preferences.styleId)?.id||'nfl-blades';
  syncSearchableSelects();
  $('dark-mode-toggle').checked=Boolean(preferences.darkMode);document.body.dataset.theme=preferences.darkMode?'dark':'light';
  $('theme-mode-select').value=preferences.themeMode||'possession';$('theme-color-input').value=preferences.themeColor||'#245e46';$('theme-color-control').hidden=preferences.themeMode!=='custom';$('red-zone-accent-toggle').checked=preferences.redZoneAccent!==false;
  $('auto-favorite-teams-toggle').checked=preferences.autoFavoriteTeams!==false;
  $('auto-start-favorite-games-option').hidden=!desktop;$('auto-start-favorite-games-note').hidden=!desktop;$('auto-start-favorite-games-toggle').checked=Boolean(preferences.autoStartFavoriteGames);
  $('taskbar-score-toggle').checked=Boolean(preferences.showTaskbarScore);
  label('style-note',styleDescription(preferences.styleId,sampleGame())||'The selected look uses the current sport’s scores and information.');renderStyleGallery();renderOtherLiveGames();
}
function renderSelectedFeed(state){snapshot=state;renderPreview();renderGames();renderLiveGames();renderHealth();updateActivity();}
const poller=new ScoreboardPoller({leagueId:preferences.leagueId,date:null,onUpdate:state=>{currentSnapshot=state;if(!preferences.date)renderSelectedFeed(state);else renderLiveGames();}});
const datedPoller=new ScoreboardPoller({leagueId:preferences.leagueId,date:preferences.date,onUpdate:state=>{datedSnapshot=state;if(preferences.date)renderSelectedFeed(state);}});
onPreferences(next=>{
  const old=preferences,leagueChanged=old.leagueId!==next.leagueId,sizeChanged=old.orientation!==next.orientation||old.scale!==next.scale||old.racingRows!==next.racingRows||old.floatingLayout!==next.floatingLayout||leagueChanged||JSON.stringify(old.floatingGames)!==JSON.stringify(next.floatingGames);preferences=next;
  if(leagueChanged||old.date!==next.date||old.gameId!==next.gameId){demoReference=false;animations.clearDemo();previewDetails.close({immediate:true});}
  if(leagueChanged){reference=false;directory=[];directoryLeague=null;currentSnapshot={data:null,error:null,loading:true};datedSnapshot=currentSnapshot;snapshot=currentSnapshot;poller.setContext({leagueId:next.leagueId,date:null});loadDirectory();}
  if(leagueChanged||old.date!==next.date){
    if(next.date){snapshot=datedPoller.leagueId===next.leagueId&&datedPoller.date===next.date?datedSnapshot:{data:null,error:null,loading:true};datedPoller.setContext({leagueId:next.leagueId,date:next.date});datedPoller.start();}
    else{datedPoller.stop();snapshot=currentSnapshot;}$('other-games').open=Boolean(next.date);
  }
  renderPreferences();renderPreview();renderGames();renderLiveGames();renderHealth();updateActivity();if(sizeChanged)resizeFloatingWindow();
});
const previewDetails=attachDetailsHover($('scorebug-preview'),{enabled:()=>!reference&&!demoReference});
function addLeagueOptions(select){
  for(const group of [{label:"Leagues",leagues:SUPPORTED_LEAGUES}]){
    const optgroup=document.createElement('optgroup');optgroup.label=group.label;optgroup.dataset.leagueGroup=group.id;
    for(const item of group.leagues){const option=new Option(item.name,item.id);option.dataset.logo=leagueLogoPath(item.id);optgroup.append(option);}select.append(optgroup);
  }
}
addLeagueOptions($('league-select'));addLeagueOptions($('game-league-select'));
const appTabs=$('tab-watch').closest('[role="tablist"]');
appTabs.addEventListener('click',event=>{const tab=event.target.closest('[data-app-view]');if(tab)setActiveView(tab.dataset.appView);});
appTabs.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  const tabs=[...appTabs.querySelectorAll('[data-app-view]')],index=tabs.indexOf(event.target.closest('[data-app-view]'));
  if(index<0)return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
  setActiveView(tabs[next].dataset.appView,{focus:true});
});
document.querySelectorAll('[data-settings-link]').forEach(link=>link.addEventListener('click',event=>{
  event.preventDefault();setActiveView('settings');
  requestAnimationFrame(()=>$(link.dataset.settingsLink==='downloads'?'desktop-banner':'help')?.scrollIntoView({block:'start'}));
}));
$('league-select').addEventListener('change',event=>changeSelection({leagueId:normalizeLeague(event.target.value),gameId:null,date:null}));
$('game-league-select').addEventListener('change',event=>changeSelection({leagueId:normalizeLeague(event.target.value),gameId:null,date:null}));
$('favorite-current-league').addEventListener('click',toggleFavoriteLeague);
$('dark-mode-toggle').addEventListener('change',event=>updatePreferences({darkMode:event.target.checked}));
$('theme-mode-select').addEventListener('change',event=>updatePreferences({themeMode:event.target.value}));
$('theme-color-input').addEventListener('input',event=>updatePreferences({themeColor:event.target.value}));
$('red-zone-accent-toggle').addEventListener('change',event=>updatePreferences({redZoneAccent:event.target.checked}));
$('auto-favorite-teams-toggle').addEventListener('change',event=>{autoFavoritePaused=false;autoFavoriteSelection=null;updatePreferences({autoFavoriteTeams:event.target.checked});});
$('auto-start-favorite-games-toggle').addEventListener('change',event=>updatePreferences({autoStartFavoriteGames:event.target.checked}));
$('taskbar-score-toggle').addEventListener('change',event=>updatePreferences({showTaskbarScore:event.target.checked}));
$('style-select').addEventListener('change',event=>chooseStyle(event.target.value));
$('custom-design-select').addEventListener('change',event=>{
  customState={...customState,activeId:event.target.value||null};persistCustomDesigns(event.target.value?'Applied your saved custom design.':'Blades is active.');
});
$('custom-design-create').addEventListener('click',createCustomDesign);
$('custom-design-save').addEventListener('click',saveCustomDesign);
$('custom-design-delete').addEventListener('click',deleteCustomDesign);
$('custom-design-export').addEventListener('click',exportCustomDesign);
$('custom-design-import-button').addEventListener('click',()=>$('custom-design-import').click());
$('custom-design-import').addEventListener('change',event=>{void importCustomDesign(event.target.files?.[0]);event.target.value='';});
for(const input of document.querySelectorAll('#custom-design-name,#custom-panel-mode,#custom-away-color,#custom-home-color,#custom-background-color,#custom-accent-color,#custom-text-color,#custom-shape,#custom-font,#custom-show-logos')){
  input.addEventListener('input',()=>renderCustomPreview(readCustomDesignForm(customState.activeId||createCustomScorebugId())));
  input.addEventListener('change',()=>{applyCustomDesignForm(readCustomDesignForm(customState.activeId||createCustomScorebugId()));renderCustomPreview(readCustomDesignForm(customState.activeId||createCustomScorebugId()));});
}
$('favorite-current-style').addEventListener('click',()=>toggleStyleFavorite(getScorebugStyle(preferences.styleId).id));
$('style-browser-toggle').addEventListener('click',()=>{
  const open=$('style-browser').hidden;
  $('style-browser').hidden=!open;$('style-browser-toggle').setAttribute('aria-expanded',String(open));
  if(open){renderStyleGallery();$('style-browser-close').focus({preventScroll:true});}
});
$('style-browser-close').addEventListener('click',()=>closeStyleBrowser({restoreFocus:true}));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('style-browser').hidden)closeStyleBrowser({restoreFocus:true});});
$('style-search').addEventListener('input',renderStyleGallery);$('all-styles').addEventListener('change',renderStyleGallery);$('favorite-styles-only').addEventListener('change',renderStyleGallery);
$('favorite-search').addEventListener('focus',()=>startFavoriteSearch());
$('favorite-search').addEventListener('input',()=>{if(!favoriteGlobalStarted)startFavoriteSearch();renderDirectory();});
$('favorite-search').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){const team=favoriteMatches().enterTeam;if(team){event.preventDefault();if(favoriteLeague==='all'&&directoryStore.progress().missing){toast('More leagues are still missing. Use the Add button to choose the team shown.');return;}addFavoriteTeam(team);}}});
const favoriteLeagueSelect=$('favorite-league-select');
if(favoriteLeagueSelect){addLeagueOptions(favoriteLeagueSelect);favoriteLeagueSelect.value=favoriteLeague;favoriteLeagueSelect.addEventListener('change',()=>{favoriteLeague=getLeague(favoriteLeagueSelect.value)?favoriteLeagueSelect.value:'all';startFavoriteSearch();});}
$('favorite-retry')?.addEventListener('click',()=>favoriteLeague==='all'?startFavoriteSearch({retryOnly:true}):loadDirectory(favoriteLeague,{force:true}));
$('favorite-editor').addEventListener('toggle',()=>{if($('favorite-editor').open)startFavoriteSearch();});
$('favorite-editor').addEventListener('toggle',()=>$('favorite-editor-toggle').setAttribute('aria-expanded',String($('favorite-editor').open)));
$('favorite-editor-toggle').addEventListener('click',()=>{
  $('favorite-editor').open=!$('favorite-editor').open;
  $('favorite-editor-toggle').setAttribute('aria-expanded',String($('favorite-editor').open));
  if($('favorite-editor').open){startFavoriteSearch();$('favorite-search').focus({preventScroll:true});}
});
$('follow-live').addEventListener('click',()=>{autoFavoriteSelection=null;changeSelection({gameId:null,date:null},{automatic:true});});
$('other-live-toggle').addEventListener('click',()=>setOtherLiveExpanded(!otherLiveExpanded));
$('game-select').addEventListener('change',event=>changeSelection({gameId:event.target.value||null}));
$('date-input').addEventListener('change',event=>changeSelection({date:event.target.value.replaceAll('-','')||null,gameId:null}));
$('week-button').addEventListener('click',()=>changeSelection({date:null,gameId:null}));
$('size-range').addEventListener('input',event=>updatePreferences({scale:Number(event.target.value)}));
$('racing-rows').addEventListener('input',event=>{previewDetails.close({immediate:true});updatePreferences({racingRows:Number(event.target.value)});});
$('browser-layout-controls').addEventListener('click',event=>{const button=event.target.closest('button[data-orientation]');if(desktop||!button)return;previewDetails.close();updatePreferences({orientation:button.dataset.orientation==='vertical'?'vertical':'horizontal'});});
$('floating-layout-select').addEventListener('change',event=>updatePreferences({floatingLayout:event.target.value==='stacked'?'stacked':'side-by-side'}));
$('reference-toggle').addEventListener('click',()=>{reference=!(reference||demoReference);demoReference=false;animations.clearDemo();previewDetails.close();renderPreview();updateActivity();});
$('demo-event').addEventListener('change',()=>renderDemoControls(reference||demoReference?sampleGame():activity.getDisplayGame(selectGame(snapshot.data?.games,preferences)),reference||demoReference));
$('demo-play').addEventListener('click',()=>{
  const selected=selectGame(snapshot.data?.games,preferences);if(!selected&&!reference)demoReference=true;renderPreview();previewDetails.close();
  const game=reference||demoReference?sampleGame():activity.getDisplayGame(selected),sport=sportFor(game),spec=eventsForSport(sport).find(event=>event.kind===$('demo-event').value)||eventsForSport(sport)[0];
  const side=$('demo-team').value==='home'?'home':'away',entry=race(game)?game.entries?.find(entry=>(entry.id||entry.athlete?.id||entry.team?.id)===$('demo-team').value):null;
  const sessionEvent=isSessionEvent(spec,sport);
  const teamId=sessionEvent?null:race(game)?entry?.team?.id||entry?.athlete?.id||entry?.id||null:game[side].id,details=activity.getDetails();
  const player=sessionEvent?null:race(game)?entry?.athlete||(entry?.name?{id:entry.id,name:entry.name,headshot:entry.headshot}:null):details?.gameId===(game.detailsGameId||game.id)?selectSportDemoPlayer(details,teamId,spec.kind,sport):null;
  animations.demo({id:`demo:${++demoSequence}`,gameId:game.id,teamId,detail:'Animation preview only.',playId:null,period:null,clock:null,yardsGained:spec.kind==='big-play'?25:null,player,...spec,statDetail:spec.kind==='three-pointer'?'3PT 42.9% · sample':''},game);
});
$('refresh-button').addEventListener('click',()=>{poller.refresh();if(preferences.date)datedPoller.refresh();favoritesFeed.refresh();if(otherLiveExpanded)allLeagueLiveFeed.refresh();activity.refresh();});
$('snap-checkbox').addEventListener('change',event=>updatePreferences({snapEnabled:event.target.checked}));$('lock-checkbox').addEventListener('change',event=>updatePreferences({locked:event.target.checked}));
$('anchor-grid').addEventListener('click',event=>{const button=event.target.closest('button[data-anchor]');if(button)updatePreferences({anchor:button.dataset.anchor});});
function viewURL(path){const url=new URL(path,location.href);url.searchParams.set('league',preferences.leagueId);url.searchParams.set('style',preferences.styleId);url.searchParams.set('rows',String(normalizeRacingRows(preferences.racingRows)));if(preferences.gameId)url.searchParams.set('game',preferences.gameId);if(preferences.date)url.searchParams.set('date',preferences.date);return url;}
$('clean-button').addEventListener('click',()=>{if(desktop){updatePreferences({anchor:preferences.anchor||'bottom-center'});toast('The desktop scorebug is ready. Drag it to an edge to snap.');}else window.open(viewURL('/widget.html').href,'_blank','noopener,noreferrer');});
$('game-center-button').addEventListener('click',async()=>{previewDetails.close();if(desktop){try{await window.scorebugDesktop.openGameCenter();}catch{toast('The game center could not open. Try again from the scorebug menu.');}}else window.open(viewURL('/game.html').href,'_blank','noopener,noreferrer');});
async function floatWidget() {
  if (desktop) { await updatePreferences({ anchor: 'bottom-center' }); toast('Scorebug snapped to the bottom center.'); return; }
  if (pipWindow && !pipWindow.closed) { pipWindow.focus(); return; }
  if (!window.documentPictureInPicture?.requestWindow) {
    const size = floatingSize();
    const popup = window.open(viewURL('/widget.html').href, 'scorebug-overlay', `popup,width=${size.width},height=${size.height}`);
    toast(popup ? 'Pin this window with PowerToys: Win + Ctrl + T. The desktop app supports snapping.' : 'Popup blocked. Use Clean view, then pin it with PowerToys.');
    return;
  }
  try {
    // Must stay directly inside the user gesture. PiP owns its own runtime/timers.
    pipWindow = await window.documentPictureInPicture.requestWindow(floatingSize());
    pipWindow.scorebugInitialPreferences = getPreferences();
    const doc = pipWindow.document;
    doc.documentElement.lang = 'en'; doc.title = 'Scorebug — Live sports';
    const base = doc.createElement('base'); base.href = `${location.origin}/`; doc.head.append(base);
    for (const path of ['/widget.css', '/scorebug.css']) { const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = new URL(path, location.origin).href; doc.head.append(link); }
    doc.body.className = 'widget-page'; doc.body.dataset.pip = 'true';
    const main = doc.createElement('main'); main.id = 'widget-root'; main.className = 'widget-root'; main.setAttribute('aria-label', 'Floating sports scoreboard'); doc.body.append(main);
    const script = doc.createElement('script'); script.type = 'module'; script.src = new URL('/widget-runtime.js', location.origin).href; doc.body.append(script);
    $('float-button-label').textContent = 'Scorebug is floating';
    pipWindow.addEventListener('pagehide', () => { pipWindow = null; $('float-button-label').textContent = 'Float in browser'; }, { once: true });
    toast('Drag the floating scorebug wherever you want. Keep this tab open.');
  } catch (error) { console.warn('Picture-in-Picture:', error.message); toast('The browser could not open a floating window. Try Clean view + PowerToys, or the desktop app.'); }
}
$('float-button').addEventListener('click', floatWidget);
$('floating-board-add').addEventListener('click',async()=>{
  const current=selectGame(snapshot.data?.games,preferences);if(!current)return;
  const item={leagueId:preferences.leagueId,gameId:current.id,date:preferences.date||null};
  const index=(preferences.floatingGames||[]).findIndex(value=>value.leagueId===item.leagueId&&value.gameId===item.gameId&&value.date===item.date);
  const floatingGames=[...(preferences.floatingGames||[])];
  if(index>=0){floatingGames.splice(index,1);toast(`Removed ${shortTitle(current)} from the floating view.`);}
  else if(floatingGames.length<4){floatingGames.push(item);toast(`Added ${shortTitle(current)} to the floating view.`);}
  else{toast('The floating view holds four games. Remove one before adding another.');return;}
  await updatePreferences({floatingGames});
});
if (desktop) {
  setActiveView('settings');
  document.body.dataset.mode = 'desktop';
  if ($('page-title')) $('page-title').textContent = 'Scorebug settings';
  $('desktop-controls').hidden = false; $('desktop-banner').hidden = true;
  $('browser-layout-controls').hidden = true;
  $('mode-label').textContent = /Mac/.test(navigator.platform) ? 'Mac app' : 'Windows app'; $('float-button-label').textContent = 'Snap to bottom center';
  $('floating-copy').textContent = 'Transparent and always on top. Drop at a side to turn vertical; top and bottom stay horizontal.';
  $('floating-hint').textContent = 'Hover the scorebug for controls, or right-click it for the full menu. Close this settings window to keep watching.';
  $('clean-button').hidden = true;
  if(navigator.platform.startsWith('Win')){
    document.querySelector('[data-settings-link="downloads"]')?.setAttribute('hidden','');
  }
} else if (!window.documentPictureInPicture?.requestWindow) {
  $('float-button-label').textContent = 'Open mini window';
  $('floating-hint').textContent = 'Pin it with PowerToys: Win + Ctrl + T. For automatic snapping, use the desktop app.';
}
if (!desktop) $('mode-label').textContent = 'Browser window';
observeSearchableSelects();
$('taskbar-score-option').hidden=!(desktop&&navigator.platform.startsWith('Win'));

const updateToast=$('desktop-update-toast');
const updateToastRestart=$('desktop-update-toast-restart');
const updateToastDownload=$('desktop-update-toast-download');
const updateToastLater=$('desktop-update-toast-later');
let promptedUpdateVersion=null, updateToastExitTimer=null;
function hideUpdateToast(){
  if(updateToast.hidden)return;
  clearTimeout(updateToastExitTimer);
  updateToast.classList.remove('is-open');
  updateToast.classList.add('is-closing');
  updateToastExitTimer=setTimeout(()=>{updateToast.hidden=true;updateToast.classList.remove('is-closing');},180);
}
function showUpdateToast(value){
  const version=typeof value?.availableVersion==='string'&&/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(value.availableVersion)?value.availableVersion:null;
  if(!desktop||!version||!['installed','manual-mac'].includes(value.mode)||promptedUpdateVersion===version)return;
  promptedUpdateVersion=version;
  clearTimeout(updateToastExitTimer);
  const mac=value.mode==='manual-mac';
  $('desktop-update-toast-title').textContent=`Scorebug ${version} is ready`;
  $('desktop-update-toast-message').textContent=mac
    ?'Download the update and replace Scorebug in Applications. Your saved preferences carry over.'
    :'Restart Scorebug now, or finish watching and install when you quit. Your saved preferences carry over.';
  updateToastRestart.hidden=mac;
  updateToastDownload.hidden=!mac;
  if(mac){
    const trustedDownload=/^https:\/\/github\.com\/aaraven99\/scorebug\/releases\/latest\/download\/Scorebug-Mac-(?:Apple-Silicon|Intel)\.dmg$/.test(value.downloadURL||'');
    updateToastDownload.href=trustedDownload?value.downloadURL:'https://github.com/aaraven99/scorebug/releases/latest';
  }
  updateToast.hidden=false;
  updateToast.classList.remove('is-closing','is-open');
  requestAnimationFrame(()=>{if(!updateToast.hidden)updateToast.classList.add('is-open');});
}
let unsubscribeUpdatePrompt=()=>{};
function mountUpdatePrompt(){
  unsubscribeUpdatePrompt();
  unsubscribeUpdatePrompt=window.scorebugDesktop?.onUpdatePrompt?.(showUpdateToast)||(()=>{});
}
updateToastRestart.addEventListener('click',()=>{hideUpdateToast();$('update-restart').click();});
updateToastLater.addEventListener('click',hideUpdateToast);
updateToastDownload.addEventListener('click',hideUpdateToast);
mountUpdatePrompt();
let disposeUpdates=mountDesktopUpdates($('desktop-updates'),window.scorebugDesktop);
$('other-games').open=Boolean(preferences.date);
renderDesigner();renderPreferences();renderLiveGames();renderDirectory();loadDirectory();activity.start();fantasy.start();favoritesFeed.start();poller.start();if(preferences.date)datedPoller.start();
let healthTimer=setInterval(()=>{renderHealth();renderFavorites();},1000);
window.addEventListener('pagehide',()=>{poller.stop();datedPoller.stop();favoritesFeed.stop();allLeagueLiveFeed.stop();activity.stop();fantasy.stop();directoryController?.abort();clearInterval(healthTimer);disposeUpdates();unsubscribeUpdatePrompt();clearTimeout(updateToastExitTimer);});
window.addEventListener('pageshow',event=>{if(event.persisted){disposeUpdates=mountDesktopUpdates($('desktop-updates'),window.scorebugDesktop);mountUpdatePrompt();activity.start();fantasy.start();favoritesFeed.start();poller.start();if(preferences.date)datedPoller.start();if(otherLiveExpanded)allLeagueLiveFeed.start(preferences.leagueId);if(favoriteGlobalStarted||$('favorite-editor').open)startFavoriteSearch();else loadDirectory();clearInterval(healthTimer);healthTimer=setInterval(()=>{renderHealth();renderFavorites();},1000);}});
