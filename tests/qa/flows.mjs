import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { SUPPORTED_LEAGUES as LEAGUES } from '../../public/sports.js';
import { SUPPORTED_SCOREBUG_STYLES as SCOREBUG_STYLES, defaultStyleForSport } from '../../public/scorebug-styles.js';
import { eventsForSport } from '../../public/sport-events.js';
import { fixtureForLeague, scoreboardForLeague, detailsForGame, fallbackDirectory } from './fixtures.mjs';
import { runExtraFlows } from './extra-flows.mjs';
import { runDelayedReloadFlow } from './delayed-reload.mjs';
import { observeBrowserErrors, finalizeBrowserErrors } from './browser-diagnostics.mjs';

async function appView(page,view){await page.locator(`[data-app-view="${view}"]`).click();await page.waitForFunction(value=>document.querySelector(`[data-app-panel="${value}"]`)?.hidden===false&&document.querySelector(`[data-app-view="${value}"]`)?.getAttribute('aria-selected')==='true',view);}

// Instrument only long-lived global targets. DOM listeners on replaced cards are
// expected to disappear with those nodes and are not called leaks by this suite.
function installMetrics(){
  const counts=new Map(),listenerIds=new WeakMap();let nextId=1;
  const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener;
  const identity=listener=>{if(!listener||!['function','object'].includes(typeof listener))return'none';if(!listenerIds.has(listener))listenerIds.set(listener,nextId++);return listenerIds.get(listener);};
  const key=(target,type,listener,options)=>`${target===window?'window':'document'}:${type}:${identity(listener)}:${typeof options==='boolean'?options:Boolean(options?.capture)}`;
  const tracked=target=>target===window||target===document;
  EventTarget.prototype.addEventListener=function(type,listener,options){if(tracked(this))counts.set(key(this,type,listener,options),type);return add.call(this,type,listener,options);};
  EventTarget.prototype.removeEventListener=function(type,listener,options){if(tracked(this))counts.delete(key(this,type,listener,options));return remove.call(this,type,listener,options);};
  const nativeInterval=window.setInterval.bind(window),nativeClearInterval=window.clearInterval.bind(window),intervals=new Set();
  window.setInterval=(fn,delay,...rest)=>{const id=nativeInterval(fn,delay,...rest);intervals.add(id);return id;};window.clearInterval=id=>{intervals.delete(id);return nativeClearInterval(id);};
  const fetcher=window.fetch.bind(window),network={started:0,finished:0,active:0,maxActive:0,aborted:0};
  window.fetch=async(...args)=>{network.started++;network.active++;network.maxActive=Math.max(network.maxActive,network.active);try{return await fetcher(...args);}catch(error){if(error.name==='AbortError')network.aborted++;throw error;}finally{network.finished++;network.active--;}};
  window.__qaMetrics=()=>({globalListeners:counts.size,listeners:[...counts.values()].reduce((out,type)=>(out[type]=(out[type]||0)+1,out),{}),activeIntervals:intervals.size,network:{...network}});
  window.__qaAnimationEvents=[];
  for(const type of ['animationstart','animationend','animationcancel'])document.addEventListener(type,event=>{if(event.target?.classList?.contains('score-animation')&&!event.pseudoElement)window.__qaAnimationEvents.push({type,name:event.animationName,kind:event.target.dataset.kind,elapsedTime:event.elapsedTime,at:performance.now()});},true);
  window.__qaHistoryErrors=[];window.__qaHistoryCalls=[];
  const replaceState=history.replaceState.bind(history);history.replaceState=(...args)=>{window.__qaHistoryCalls.push(performance.now());try{return replaceState(...args);}catch(error){window.__qaHistoryErrors.push({name:error.name,message:error.message});throw error;}};
}

function installScreenMocks({wakeMode='success',fullscreenMode='reject'}={}){
  let originalVisibility;
  for(let target=document;target&&!originalVisibility;target=Object.getPrototypeOf(target))originalVisibility=Object.getOwnPropertyDescriptor(target,'visibilityState')?.get;
  const nativeVisibility=()=>originalVisibility?originalVisibility.call(document):'visible';
  let forcedVisibility=null,pageHidden=false,requests=0,releases=0,lastLock=null;
  const visibility=()=>pageHidden?'hidden':forcedVisibility??nativeVisibility();
  Object.defineProperty(document,'visibilityState',{configurable:true,get:visibility});
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>visibility()==='hidden'});
  // Synthetic visibility controls must not keep a real outgoing document alive.
  // WebKit dispatches visibilitychange after pagehide; a permanently "visible"
  // getter made that event restart Standby's feed pool during navigation.
  window.addEventListener('pagehide',event=>{if(event.isTrusted){pageHidden=true;forcedVisibility=null;}},true);
  window.addEventListener('pageshow',event=>{if(event.isTrusted){pageHidden=false;forcedVisibility=null;}},true);
  document.addEventListener('visibilitychange',event=>{if(event.isTrusted)forcedVisibility=null;},true);
  const wake=wakeMode==='unsupported'?undefined:{request:async()=>{
    requests++;if(wakeMode==='reject')throw new DOMException('QA browser permission rejected','NotAllowedError');
    const lock=new EventTarget();lock.released=false;lock.release=async()=>{if(!lock.released){lock.released=true;releases++;lock.dispatchEvent(new Event('release'));}};lastLock=lock;return lock;
  }};
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:wake});
  Object.defineProperty(document,'fullscreenEnabled',{configurable:true,get:()=>fullscreenMode!=='unsupported'});
  Element.prototype.requestFullscreen=async()=>{if(fullscreenMode!=='success')throw new DOMException('QA full screen rejected','NotAllowedError');Object.defineProperty(document,'fullscreenElement',{configurable:true,value:document.documentElement});document.dispatchEvent(new Event('fullscreenchange'));};
  document.exitFullscreen=async()=>{Object.defineProperty(document,'fullscreenElement',{configurable:true,value:null});document.dispatchEvent(new Event('fullscreenchange'));};
  window.__qaScreen={setVisibility(value){forcedVisibility=value;document.dispatchEvent(new Event('visibilitychange'));},release:()=>lastLock?.release(),state:()=>({requests,releases,visibility:visibility(),active:Boolean(lastLock&&!lastLock.released)})};
}

export async function runFlows({browser,engine,baseURL,passes,outDir,directories,screenshots}){
  const recoveryPNG=await readFile(new URL('../../public/app-icon.png',import.meta.url));
  const started=Date.now(),result={checks:0,assertions:0,failures:[],results:[],network:[],consoleErrors:[],pageErrors:[],directorySearches:0,dropdownSelections:0,animationEvents:0,deviceProfiles:[],directoryCoverage:LEAGUES.map(league=>({leagueId:league.id,auditedFixturePresent:Boolean(directories[league.id]),teams:directories[league.id]?.teams.length??null,coverage:directories[league.id]?.coverage??null})),elapsedMs:0};
  const equal=(actual,expected,message)=>{result.assertions++;assert.deepEqual(actual,expected,message);};
  const truth=(value,message)=>{result.assertions++;assert.ok(value,message);};
  let activePage=null;
  const check=async(id,fn)=>{const start=Date.now();result.checks++;try{await fn();result.results.push({id,passed:true,elapsedMs:Date.now()-start});if(Date.now()-start>2000)console.log(`Flow passed: ${id} (${((Date.now()-start)/1000).toFixed(1)}s)`);}catch(error){const failure={id,message:error.message,stack:error.stack,elapsedMs:Date.now()-start};result.failures.push(failure);result.results.push({...failure,passed:false});console.log(`Flow failure: ${id}: ${error.message.split('\n')[0]}`);if(activePage&&!activePage.isClosed()){try{failure.state=await activePage.evaluate(()=>({url:location.href,savedPreferences:localStorage.getItem('scorebug.preferences.v2'),historyErrors:window.__qaHistoryErrors,animationEvents:window.__qaAnimationEvents}));const file=`screenshots/failure-${result.failures.length}-${engine}.png`;await activePage.screenshot({path:`${outDir}/${file}`,fullPage:true,timeout:5000});screenshots.push({file,kind:'failure',manuallyReviewed:false});}catch{}}await writeFile(`${outDir}/failure-${result.failures.length}.json`,JSON.stringify(failure,null,2));}};
  const screenshot=async(page,name)=>{const file=`screenshots/${name}-${engine}.png`;await page.screenshot({path:`${outDir}/${file}`,fullPage:true});screenshots.push({file,kind:'user-flow',manuallyReviewed:false});};
  const prefs=page=>page.evaluate(async()=> (await import('/score-client.js')).getPreferences());
  const waitBoard=(page,selector,leagueId,styleId)=>page.waitForFunction(({selector,leagueId,styleId})=>{const svg=document.querySelector(selector);return svg?.dataset.leagueId===leagueId&&(!styleId||svg.dataset.styleId===styleId);},{selector,leagueId,styleId},{timeout:8000});
  const makeSearchAware=page=>{
    if(page.__scorebugSearchAware)return;
    page.__scorebugSearchAware=true;
    const native=page.selectOption.bind(page);
    page.selectOption=async(selector,value,...options)=>{
      const combo=page.locator(`${selector}-search`);
      if(!await combo.count())return native(selector,value,...options);
      const chosen=String(Array.isArray(value)?value[0]:value);
      const label=await page.locator(selector).locator('option').evaluateAll((items,want)=>items.find(item=>item.value===want)?.textContent?.trim()||want,chosen);
      await combo.fill(label);
      const list=page.locator(`${selector}-options [role="option"]`),values=await list.evaluateAll(items=>items.map(item=>item.dataset.value)),index=values.indexOf(chosen);
      if(index<0)throw new Error(`Searchable option ${chosen} was not found for ${selector}`);
      await list.nth(index).click();
      return [chosen];
    };
  };
  const makeContext=async({mobile=false,wakeMode,fullscreenMode}={})=>{
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:'no-preference',acceptDownloads:true});
    await context.addInitScript(installMetrics);if(wakeMode)await context.addInitScript(installScreenMocks,{wakeMode,fullscreenMode});
    await observeBrowserErrors(context,{result,baseURL});context.on('page',makeSearchAware);
    const net={requests:[],active:0,maxActive:0,teamActive:0,teamMaxActive:0,modes:{},summaryMode:'ok',expectedFailures:new Map(),expectedImageFailures:new Map(),requestFailures:[]};
    const settleRoute=async(route,action,options)=>{
      try{return await route[action](options);}
      catch(error){
        // A poll canceled by a game/league switch may reach this handler after
        // Playwright has already completed its route. That abort is expected.
        if(error.message.includes('Route is already handled'))return;
        throw error;
      }
    };
    context.on('requestfailed',request=>net.requestFailures.push({url:request.url(),errorText:request.failure()?.errorText,at:Date.now()}));
    context.on('page',page=>{page.setDefaultTimeout(6500);page.on('console',message=>{if(message.type()==='error'){const url=message.location().url||page.url(),at=Date.now(),category=at-(net.expectedFailures.get(url)??-Infinity)<15000?'injected-feed-failure':at-(net.expectedImageFailures.get(url)??-Infinity)<2000?'injected-image-failure':/^https:\/\/(?:a\.espncdn\.com|media\.formula1\.com)/.test(url)?'external-image-failure':'unexpected';result.consoleErrors.push({url,message:message.text(),category,at});}});});
    const fantasyMatch = fixtureForLeague('nfl', { directories });
    net.fantasyPlayer = { id: '990001', name: 'Fixture Receiver', teamId: fantasyMatch.away.id, position: 'WR' };
    const fantasyFact = () => ({
      id: '9000000000001', type: 'Passing Touchdown', typeId: '67', scoringPlay: true, scoringType: 'touchdown',
      scoringTeamId: fantasyMatch.away.id, offenseTeamId: fantasyMatch.away.id,
      player: net.fantasyPlayer, yardsGained: 31, wallclock: new Date().toISOString(),
      scores: { away: fantasyMatch.away.score + 6, home: fantasyMatch.home.score },
    });
    await context.route('**/api/**',async route=>{
      const url=new URL(route.request().url()),leagueId=url.searchParams.get('league')||'nfl',kind=url.pathname.slice(5),mode=net.modes[leagueId]||'ok';
      net.requests.push({kind,leagueId,date:url.searchParams.get('date'),at:Date.now(),url:url.href});net.active++;net.maxActive=Math.max(net.maxActive,net.active);
      if(kind==='teams'){net.teamActive++;net.teamMaxActive=Math.max(net.teamMaxActive,net.teamActive);}
      try{
        if(kind==='roster') {
          const teamId=url.searchParams.get('team');
          return await settleRoute(route,'fulfill',{json:{teamId,players:teamId===net.fantasyPlayer.teamId?[net.fantasyPlayer]:[]}});
        }
        if(kind==='teams'){
          await new Promise(resolve=>setTimeout(resolve,10));
          if(mode==='directory-error'){net.expectedFailures.set(url.href,Date.now());return await settleRoute(route,'fulfill',{status:503,json:{error:'QA directory unavailable'}});}
          const body=directories[leagueId]||fallbackDirectory(leagueId);return await settleRoute(route,'fulfill',{json:{...body,fetchedAt:new Date().toISOString()}});
        }
        if(mode==='network-error'){net.expectedFailures.set(url.href,Date.now());return await settleRoute(route,'abort','internetdisconnected');}
        if(mode==='error'){net.expectedFailures.set(url.href,Date.now());return await settleRoute(route,'fulfill',{status:503,json:{error:'QA forced feed failure'}});}
        if(mode==='timeout'){net.expectedFailures.set(url.href,Date.now());await new Promise(resolve=>setTimeout(resolve,10500));return await settleRoute(route,'fulfill',{status:503,json:{error:'QA response arrived after client timeout'}});}
        if(kind==='scoreboard'){
          const body=scoreboardForLeague(leagueId,{directories});
          if(mode==='fantasy' && net.fantasyTouchdown) {
            body.games[0].away.score=fantasyFact().scores.away;
            body.games[0].lastPlayDetails=fantasyFact();
          }
          if(mode==='home-possession') body.games[0].possessionTeamId=body.games[0].home.id;
          if(mode==='no-possession') body.games[0].possessionTeamId=null;
          if(mode==='external-logos') for(const side of ['away','home']){
            body.games[0][side].abbreviation=side==='away'?'QAA':'QAH';
            body.games[0][side].logo=`https://a.espncdn.com/qa-${side}.png`;
          }
          if(mode==='no-details')for(const game of body.games)game.detailsGameId=null;
          if(mode==='no-live')body.games=body.games.filter(game=>!game.isLive);
          if(mode==='empty')body.games=[];if(mode==='stale'){body.stale=true;body.feedStatus='cached';body.fetchedAt=new Date(Date.now()-90000).toISOString();}
          return await settleRoute(route,'fulfill',{json:body});
        }
        if(kind==='game'){
          if(net.summaryMode==='error'){net.expectedFailures.set(url.href,Date.now());return await settleRoute(route,'fulfill',{status:503,json:{error:'QA details unavailable'}});}
          const game=fixtureForLeague(leagueId,{directories});game.id=url.searchParams.get('id')||game.id;
          const body=detailsForGame(game);
          if (mode==='fantasy') {
            body.gameInfo.week=14;
            body.playerStats=[{key:'receiving',columns:['receptions','receivingYards','receivingTouchdowns'].map(key=>({key})),
              away:{athletes:[{player:net.fantasyPlayer,values:net.fantasyTouchdown?['2','41','1']:['1','10','0']}]},home:{athletes:[]}}];
            body.eventPlays=net.fantasyTouchdown?[fantasyFact()]:[{id:'9000000000000',type:'Rush',typeId:'5',yardsGained:2,offenseTeamId:fantasyMatch.away.id}];
          }
          if(net.summaryMode==='empty'){body.teamStats=[];body.allTeamStats=[];body.playByPlay=[];}
          return await settleRoute(route,'fulfill',{json:body});
        }
        return await settleRoute(route,'fulfill',{status:404,json:{error:'Unexpected QA API route'}});
      }finally{net.active--;if(kind==='teams')net.teamActive--;}
    });
    return {context,net};
  };

  for(let pass=1;pass<=passes;pass++){
    console.log(`Flows ${engine}: pass ${pass}/${passes}`);
    const {context,net}=await makeContext(),page=await context.newPage();makeSearchAware(page);activePage=page;
    await page.goto(baseURL);await waitBoard(page,'#scorebug-preview svg.scorebug','nfl');
    const originalMetrics=await page.evaluate(()=>window.__qaMetrics());
    await check(`p${pass}:section-navigation-and-keyboard`,async()=>{
      equal(await page.locator('#tab-watch').getAttribute('aria-selected'),'true');
      await appView(page,'styles');truth(await page.locator('[data-app-panel="styles"]').isVisible());truth(await page.locator('[data-app-panel="watch"]').isHidden());
      await page.locator('#tab-styles').focus();await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('#tab-favorites').getAttribute('aria-selected')==='true');
      truth(await page.locator('[data-app-panel="favorites"]').isVisible());
      await page.keyboard.press('End');await page.waitForFunction(()=>document.querySelector('#tab-settings').getAttribute('aria-selected')==='true');truth(await page.locator('[data-app-panel="settings"]').isVisible());
      await page.keyboard.press('Home');await page.waitForFunction(()=>document.querySelector('#tab-watch').getAttribute('aria-selected')==='true');
      truth(await page.locator('[data-app-panel="watch"]').isVisible());
    });
    await check(`p${pass}:enabled-league-and-style-selection`,async()=>{
      equal(await page.locator('#league-select option').count(),LEAGUES.length,'All supported leagues are selectable');
      equal(await page.locator('#league-select option').evaluateAll(nodes=>nodes.map(node=>node.value)),['nfl','nba','cfb'],'NFL, NBA, and college football are the only selectable leagues');
      equal(await page.locator('#game-league-select').count(),0,'The game picker has only one league selector');
      truth(await page.locator('#other-games').evaluate(node=>node.open),'League, matchup, and date choices are immediately visible');
      await page.selectOption('#league-select','nba');
      await waitBoard(page,'#scorebug-preview svg.scorebug','nba');
      await page.locator('#league-select-search').fill('NBA');await page.locator('#league-select-options [data-value="nba"]').click();await waitBoard(page,'#scorebug-preview svg.scorebug','nba');
      await appView(page,'styles');
      await page.locator('#style-select-search').fill('Blades');await page.locator('#style-select-options [data-value="nfl-blades"]').click();await waitBoard(page,'#scorebug-preview svg.scorebug','nba','nfl-blades');
      equal(await page.locator('#style-select option').evaluateAll(nodes=>nodes.map(node=>node.value)),['nfl-blades'],'Only Blades is available as a built-in style');equal(await page.locator('#style-browser-toggle,#favorite-styles').count(),0,'The one-style release removes its redundant gallery and favorites UI');
      await appView(page,'watch');
      for(const league of LEAGUES){
        await page.selectOption('#league-select',league.id);await waitBoard(page,'#scorebug-preview svg.scorebug',league.id,'nfl-blades');
        await appView(page,'styles');
        const options=await page.locator('#style-select option').evaluateAll(nodes=>nodes.map(node=>node.value));
        equal(options,['nfl-blades'],`${league.id}: Blades is the only selectable scorebug`);
        await page.selectOption('#style-select','nfl-blades');await waitBoard(page,'#scorebug-preview svg.scorebug',league.id,'nfl-blades');
        const current=await prefs(page);equal([current.leagueId,current.styleId],[league.id,'nfl-blades']);result.dropdownSelections++;
        await appView(page,'watch');
      }
      equal(await page.evaluate(()=>window.__qaHistoryErrors),[],'Rapid real dropdown changes must not exceed the browser History API limit');
    });
    await check(`p${pass}:single-style-selection-and-persistence`,async()=>{
      await appView(page,'watch');await page.selectOption('#league-select','nba');await appView(page,'styles');await page.selectOption('#style-select','nfl-blades');await waitBoard(page,'#scorebug-preview svg.scorebug','nba','nfl-blades');
      equal((await page.locator('#style-select option:checked').textContent()).trim(), 'Blades (2020–2022)');
      const before=await prefs(page);await page.selectOption('#style-select','nfl-blades');
      const next=await prefs(page);equal([next.leagueId,next.gameId,next.styleId,next.styleAuto],[before.leagueId,before.gameId,before.styleId,before.styleAuto]);
      await page.reload();await waitBoard(page,'#scorebug-preview svg.scorebug','nba','nfl-blades');await appView(page,'styles');equal((await prefs(page)).styleId,'nfl-blades');
      equal(await page.locator('#style-browser-toggle').count(),0,'No unused built-in gallery is exposed');
    });
    await check(`p${pass}:global-directory-search-and-favorites`,async()=>{
      await appView(page,'favorites');await page.locator('#favorite-editor-toggle').click();await page.locator('#favorite-search').fill('Chicago Bears');
      await page.waitForFunction(()=>document.querySelector('#favorite-directory-status')?.textContent.includes('3 of 3'),null,{timeout:20000});
      await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({autoFavoriteTeams:false});});
      const before=await prefs(page),teamRequests=net.requests.filter(request=>request.kind==='teams').length;let saved=0;
      equal(LEAGUES.filter(league=>directories[league.id]).length,LEAGUES.length,'Every league needs an audited directory fixture; tiny visual fixtures do not satisfy all-team coverage');
      for(const league of LEAGUES){
        const team=directories[league.id]?.teams[0];if(!team){truth(Boolean(directories[league.id]?.coverage),'An empty audited directory must explicitly describe its source coverage');continue;}
        await page.selectOption('#favorite-league-select',league.id);await page.locator('#favorite-search').fill(team.name);
        const button=page.locator('#favorite-results button').filter({hasText:team.name}).first();await button.waitFor();
        await button.click();await page.waitForFunction(async({leagueId,teamId})=>(await import('/score-client.js')).getPreferences().favorites.some(f=>f.leagueId===leagueId&&f.teamId===teamId),{leagueId:league.id,teamId:team.id});
        const current=await prefs(page);equal([current.leagueId,current.gameId,current.styleId],[before.leagueId,before.gameId,before.styleId]);saved++;
      }
      equal((await prefs(page)).favorites.length,saved);truth(net.teamMaxActive<=3,`Directory fetch queue exceeded three concurrent requests: ${net.teamMaxActive}`);
      equal(net.requests.filter(request=>request.kind==='teams').length,teamRequests,'Typing and filtering must not trigger a new request for every query');
      await page.selectOption('#favorite-league-select','all');await page.locator('#favorite-search').fill('Chicago Bears');truth((await page.locator('#favorite-results').innerText()).includes('Chicago Bears'),'Global search finds Bears while watching NBA');
      const allTeams=Object.values(directories).flatMap(directory=>directory.teams);truth(allTeams.length>0,'Audited directory fixtures must be present for the release gate');
      const searchResult=await page.evaluate(async teams=>{const {mergeFavoriteTeams,searchFavoriteTeams,favoriteTeamKey}=await import('/favorite-search.js');const merged=mergeFavoriteTeams(teams),failures=[];for(const team of merged)for(const scope of ['all',team.leagueId]){const found=searchFavoriteTeams(merged,team.name,{leagueId:scope,limit:100}).teams;if(!found.some(candidate=>favoriteTeamKey(candidate)===favoriteTeamKey(team)))failures.push({team:favoriteTeamKey(team),scope});}return{count:merged.length,queries:merged.length*2,failures};},allTeams);
      result.directorySearches+=searchResult.queries;equal(searchResult.failures,[],'Every audited team must be discoverable by full name globally and within its league in the actual browser search module');
      await page.reload();await waitBoard(page,'#scorebug-preview svg.scorebug','nba');equal((await prefs(page)).favorites.length,saved);
      await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({favorites:[]});});
    });
    await check(`p${pass}:favorite-leagues-dark-mode-and-other-live-leagues`,async()=>{
      const discovery=await makeContext(),browse=await discovery.context.newPage();makeSearchAware(browse);activePage=browse;
      discovery.net.modes.nba='no-live';await browse.goto(`${baseURL}?league=nba`);await waitBoard(browse,'#scorebug-preview svg.scorebug','nba');
      await browse.waitForFunction(()=>!document.querySelector('#other-live-toggle').hidden);
      await browse.locator('#favorite-current-league').click();
      await browse.waitForFunction(()=>document.querySelector('#favorite-current-league').getAttribute('aria-pressed')==='true');
      equal(JSON.parse(await browse.evaluate(()=>localStorage.getItem('scorebug.favorite-leagues.v1'))),['nba']);
      await appView(browse,'favorites');
      truth(await browse.locator('[data-favorite-league-id="nba"]').isVisible(),'Saved leagues remain available as quick picks');
      await appView(browse,'watch');
      await browse.locator('#other-live-toggle').click();
      await browse.waitForFunction(()=>document.querySelectorAll('#other-live-games .live-game').length>0);
      await browse.waitForFunction(()=>document.querySelector('#other-live-message').textContent.includes('across other leagues'));
      const feeds=discovery.net.requests.filter(request=>request.kind==='scoreboard'&&request.leagueId!=='nba');
      equal(new Set(feeds.map(request=>request.leagueId)).size,LEAGUES.length-1,'Expansion checks every other supported league');
      truth(feeds.every(request=>request.leagueId!=='nba'),'Expansion leaves the empty selected league out of the secondary feed');
      const liveRow=browse.locator('#other-live-games .live-game').first();await liveRow.click();
      await browse.waitForFunction(()=>{const p=JSON.parse(localStorage.getItem('scorebug.preferences.v2')||'{}');return p.leagueId!=='nba'&&p.gameId;});
      const picked=await prefs(browse);equal(picked.leagueId,picked.gameId.includes(':')?picked.gameId.split(':')[0]:'nfl','Choosing a cross-league game updates its league and pinned game together');
      await appView(browse,'favorites');await browse.locator('[data-favorite-league-id="nba"]').click();await appView(browse,'watch');await waitBoard(browse,'#scorebug-preview svg.scorebug','nba');
      await appView(browse,'settings');
      await browse.locator('#appearance-mode-select').selectOption('dark');await browse.waitForFunction(()=>document.body.dataset.theme==='dark');
      equal((await prefs(browse)).appearanceMode,'dark');
      await browse.locator('#theme-mode-select').selectOption('home');equal((await prefs(browse)).themeMode,'home','Home colors can be selected as the theme');
      await browse.locator('#theme-mode-select').selectOption('custom');await browse.locator('#theme-color-input').fill('#123456');
      await browse.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--scorebug-theme-color').trim()==='#123456');
      equal((await prefs(browse)).themeColor,'#123456','Custom theme colors apply to the live preview');
      await browse.locator('#red-zone-accent-toggle').uncheck();equal((await prefs(browse)).redZoneAccent,false,'Red-zone edge can be turned off');
      await browse.reload();await waitBoard(browse,'#scorebug-preview svg.scorebug','nba');
      await appView(browse,'settings');await browse.waitForFunction(()=>document.body.dataset.theme==='dark'&&document.querySelector('#appearance-mode-select').value==='dark');
      equal((await prefs(browse)).themeMode,'custom','Theme choice survives a reload');equal((await prefs(browse)).themeColor,'#123456');equal((await prefs(browse)).redZoneAccent,false);
      if(pass===1)await screenshot(browse,'settings-dark-mode');
      await appView(browse,'watch');if(pass===1)await screenshot(browse,'custom-scorebug-theme');
      const redZone=await browse.evaluate(async()=>{
        const [{renderScorebug},{applyScorebugThemeFrame},{isRedZone}]=await Promise.all([import('/scorebug.js'),import('/game-theme.js'),import('/field.js')]);
        const game={id:'401700998',leagueId:'nfl',sport:'football',phase:'live',away:{id:'3',abbreviation:'AWY',name:'Away',color:'#e31837',score:14},home:{id:'8',abbreviation:'HME',name:'Home',color:'#013369',score:10},possessionTeamId:'3',period:4,clock:'3:20',downDistance:'1st & 10',fieldPosition:'HME 20'};
        const root=document.querySelector('#scorebug-preview');root.innerHTML=renderScorebug(game,{idPrefix:'qa-red-zone',styleId:'nfl-blades'});
        applyScorebugThemeFrame(root,game,{themeMode:'custom',themeColor:'#123456',redZoneAccent:true},{redZone:isRedZone(game)});
        return {active:root.dataset.redZone==='true',redGradient:getComputedStyle(root,'::before').backgroundImage.includes('#c41f2d')};
      });
      truth(!redZone.active&&!redZone.redGradient,'A reported opponent-20 field position never adds a red-zone treatment around a scorebug');if(pass===1)await screenshot(browse,'scorebug-without-red-zone-frame');
      await browse.reload();await waitBoard(browse,'#scorebug-preview svg.scorebug','nba');await appView(browse,'settings');
      await browse.locator('#theme-mode-select').selectOption('possession');await browse.locator('#red-zone-accent-toggle').check();
      await browse.locator('#auto-favorite-teams-toggle').uncheck();equal((await prefs(browse)).autoFavoriteTeams,false);await browse.locator('#auto-favorite-teams-toggle').check();equal((await prefs(browse)).autoFavoriteTeams,true);
      await browse.locator('#appearance-mode-select').selectOption('light');await browse.waitForFunction(()=>document.body.dataset.theme==='light');
      await discovery.context.close();activePage=page;
    });
    await check(`p${pass}:favorite-team-auto-start-setting`,async()=>{
      const live=scoreboardForLeague('nfl',{directories}).games.find(game=>game.phase==='live'||game.isLive);
      truth(Boolean(live),'The deterministic NFL fixture includes a live game');
      const favorite=live.home;
      const run=async(enabled)=>{
        const isolated=await makeContext(),follow=await isolated.context.newPage();makeSearchAware(follow);isolated.net.modes.nba='no-live';
        await follow.addInitScript(saved=>localStorage.setItem('scorebug.preferences.v2',JSON.stringify(saved)),{leagueId:'nba',gameId:null,date:null,styleId:'nfl-blades',favorites:[{leagueId:'nfl',teamId:favorite.id,name:favorite.name,abbreviation:favorite.abbreviation}],autoFavoriteTeams:enabled});
        activePage=follow;await follow.goto(`${baseURL}?league=nba`);
        if(enabled){await follow.waitForFunction(()=>{const p=JSON.parse(localStorage.getItem('scorebug.preferences.v2')||'{}');return p.leagueId==='nfl'&&Boolean(p.gameId);},null,{timeout:12000});await waitBoard(follow,'#scorebug-preview svg.scorebug','nfl');truth((await prefs(follow)).autoFavoriteTeams,'A live favorited team starts its scorebug automatically');}
        else{await waitBoard(follow,'#scorebug-preview svg.scorebug','nba');await follow.waitForTimeout(700);equal((await prefs(follow)).leagueId,'nba','Turning automatic favorite-game switching off keeps the selected league');equal((await prefs(follow)).autoFavoriteTeams,false);truth(!(await follow.locator('#selection-mode').innerText()).startsWith('Automatically following your live favorite:'),'Disabled auto-follow never claims it is following a favorite game');}
        await isolated.context.close();
      };
      await run(true);await run(false);
    });
    await check(`p${pass}:popout-shared-style-side-rows-and-game-center`,async()=>{
      await appView(page,'watch');await page.selectOption('#league-select','nba');await appView(page,'styles');await page.selectOption('#style-select','nfl-blades');await appView(page,'settings');await page.locator('button[data-orientation="vertical"]').click();await appView(page,'watch');
      const popupPromise=context.waitForEvent('page');await page.locator('#clean-button').click();const popup=await popupPromise;await popup.waitForLoadState('domcontentloaded');await waitBoard(popup,'svg.scorebug','nba','nfl-blades');equal(await popup.locator('svg.scorebug').getAttribute('data-orientation'),'vertical');
      equal((await popup.locator('.widget-settings-button').textContent()).trim(),'Settings','The floating widget uses a quiet text Settings control');truth(await popup.locator('.widget-settings-button').isVisible());
      await page.selectOption('#league-select','nfl');await waitBoard(popup,'svg.scorebug','nfl','nfl-blades');
      await popup.reload();await waitBoard(popup,'svg.scorebug','nfl','nfl-blades');equal(await popup.locator('svg.scorebug').getAttribute('data-orientation'),'vertical');
      const centerPromise=context.waitForEvent('page');await page.locator('#game-center-button').click();const center=await centerPromise;activePage=center;await center.waitForLoadState('domcontentloaded');await waitBoard(center,'#center-scorebug svg','nfl');
      const edgeCue=await center.evaluate(()=>{const style=document.createElement('style');style.textContent='body::after{transition:none!important}';document.head.append(style);document.body.dataset.redZone='true';const frame=document.querySelector('#center-scorebug'),result={opacity:Number(getComputedStyle(document.body,'::after').opacity),scorebugRedZone:frame.dataset.redZone,scorebugGradient:getComputedStyle(frame,'::before').backgroundImage};delete document.body.dataset.redZone;style.remove();return result;});
      truth(edgeCue.opacity>.8&&edgeCue.scorebugRedZone==='false',`Game Center can show the red gradient only at the viewport edge (opacity ${edgeCue.opacity}; scorebug red-zone ${String(edgeCue.scorebugRedZone)}; frame ${edgeCue.scorebugGradient})`);await center.evaluate(()=>delete document.body.dataset.redZone);
      const fieldColor=()=>center.locator('.mini-field .field-turf-base').evaluate(node=>node.getAttribute('style').slice(5));
      await center.locator('.mini-field').waitFor();
      const football=fixtureForLeague('nfl',{directories});
      await center.waitForFunction(abbreviation=>document.querySelector('.mini-field')?.getAttribute('aria-label')?.startsWith(`${abbreviation} ball at`),football.away.abbreviation,{timeout:12000});
      await center.waitForFunction(()=>!document.querySelector('#center-health')?.classList.contains('delayed'),null,{timeout:12000});
      const awayColor=await fieldColor();
      net.modes.nfl='home-possession';const homePossessionResponse=center.waitForResponse(response=>{const url=new URL(response.url());return response.ok()&&url.pathname==='/api/scoreboard'&&(url.searchParams.get('league')||'nfl')==='nfl';},{timeout:12000});await center.locator('#center-refresh').click();
      const refreshedFootball=await(await homePossessionResponse).json();equal(refreshedFootball.games?.[0]?.possessionTeamId,football.home.id,'The refreshed fixture reports home possession');
      await center.waitForFunction(abbreviation=>document.querySelector('.mini-field')?.getAttribute('aria-label')?.startsWith(`${abbreviation} ball at`),football.home.abbreviation,{timeout:12000});
      await center.waitForFunction(()=>!document.querySelector('#center-health')?.classList.contains('delayed'),null,{timeout:12000});
      await center.waitForFunction(color=>document.querySelector('.mini-field .field-turf-base')?.getAttribute('style')?.slice(5)!==color,awayColor,{timeout:12000});
      const homeColor=await fieldColor();truth(homeColor && awayColor!==homeColor);
      net.modes.nfl='no-possession';await center.locator('#center-refresh').click();
      await center.locator('.field-unavailable').waitFor();
      equal(await center.locator('#center-field').evaluate(node=>getComputedStyle(node).getPropertyValue('--team-surface').trim()),homeColor);
      net.modes.nfl='ok';
      await center.selectOption('#center-league-select','nba');await waitBoard(center,'#center-scorebug svg','nba');await center.waitForFunction(()=>document.querySelector('#center-comparison').textContent.includes('Three-point percentage'));truth(!(await center.locator('#center-comparison').innerText()).includes('Total yards'),'Basketball details must not contain football yardage');
      const gameCenterContrast=await center.evaluate(()=>{
        document.documentElement.dataset.theme='light';document.body.dataset.theme='light';
        const luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(Number).map(channel=>channel>1?channel/255:channel).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4).reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0);
        return[...document.querySelectorAll('#center-insights .metric-drivers,#center-insights .estimate-drivers,#center-plays .play-position,#center-plays .play-score,#center-info .officials strong')].filter(node=>node.textContent.trim()).map(node=>{
          const surface=node.closest('.game-section'),foreground=luminance(getComputedStyle(node).color),background=luminance(getComputedStyle(surface).backgroundColor);
          return{selector:node.className,ratio:(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05)};
        });
      });
      truth(gameCenterContrast.length>0,'The live NBA fixture includes Game Center explanatory text for contrast verification');
      truth(gameCenterContrast.every(item=>item.ratio>=4.5),`Game Center secondary text meets WCAG AA in light mode: ${JSON.stringify(gameCenterContrast)}`);
      await center.selectOption('#center-league-select','nfl');await waitBoard(center,'#center-scorebug svg','nfl');
      await center.waitForSelector('#center-field .mini-field');
      const field=await center.locator('#center-field .mini-field').evaluate(node=>({viewBox:node.getAttribute('viewBox'),width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,logos:[...node.querySelectorAll('image')].map(image=>image.getAttribute('href'))}));
      equal(field.viewBox,'0 0 1200 320','Game Center uses the high-resolution, scalable field drawing');truth(field.width>300&&field.height>70,'The detailed field remains readable at desktop size');equal(field.logos.length,3,'The field includes both end-zone marks and a home-team midfield mark');truth(field.logos.every(path=>path.startsWith('/logos/')),'NFL field logos use bundled, high-quality team artwork');
      if(pass===1)await screenshot(center,'game-center-field-detail');
      const animation=await center.locator('#center-scorebug .score-animation').evaluate(node=>{
        document.body.dataset.fullscreen='true';node.hidden=false;node.dataset.kind='touchdown';node.style.setProperty('--event-color','#a71930');
        node.innerHTML='<div class="score-animation-content"><div class="score-animation-art"><span class="score-animation-crest-fallback">SF</span></div><div class="score-animation-copy"><div class="score-animation-meta"><span class="score-animation-detail">SF · +6</span></div><strong class="score-animation-title">TOUCHDOWN</strong><span class="score-animation-team-name">San Francisco 49ers</span></div></div>';
        node.classList.add('is-playing');const box=node.getBoundingClientRect();return {top:box.top,left:box.left,right:box.right,width:box.width,height:box.height,viewportWidth:innerWidth,viewportHeight:innerHeight};
      });
      truth(animation.top>=0&&animation.top<24,'Fullscreen celebrations stay above the game center content');truth(animation.width<=720&&animation.width<animation.viewportWidth,'Fullscreen celebrations remain a compact, centered banner');truth(animation.height<=100&&animation.height<animation.viewportHeight/4,'Fullscreen celebrations keep their natural banner height instead of filling the screen');truth(animation.left>=0&&animation.right<=animation.viewportWidth,'Fullscreen celebration remains entirely on screen');
      if(pass===1){await center.waitForTimeout(350);await screenshot(center,'game-center-fullscreen-touchdown');}
      await center.evaluate(()=>{const node=document.querySelector('#center-scorebug .score-animation');node.hidden=true;node.classList.remove('is-playing');node.replaceChildren();delete document.body.dataset.fullscreen;});
      await center.selectOption('#center-league-select','nba');await waitBoard(center,'#center-scorebug svg','nba');
      for(let repetition=0;repetition<2;repetition++)for(const style of SCOREBUG_STYLES){await center.selectOption('#center-style-select',style.id);result.gameCenterDropdownSelections=(result.gameCenterDropdownSelections||0)+1;}
      await center.selectOption('#center-style-select','nfl-blades');await waitBoard(center,'#center-scorebug svg','nba','nfl-blades');await center.reload();await waitBoard(center,'#center-scorebug svg','nba','nfl-blades');await waitBoard(page,'#scorebug-preview svg','nba','nfl-blades');await waitBoard(popup,'svg.scorebug','nba','nfl-blades');
      equal(await center.evaluate(()=>window.__qaHistoryErrors),[],'Game Center shares the bounded URL updater');
      if(pass===1)await screenshot(center,'game-center-basketball');await center.close();await popup.close();await appView(page,'settings');await page.locator('button[data-orientation="horizontal"]').click();await appView(page,'watch');
    });
    await check(`p${pass}:all-sport-demo-entry-and-exit`,async()=>{
      await appView(page,'watch');truth(await page.locator('#demo-play').isHidden(),'Animation demos are removed from Watch');
      const testedSports=new Set();
      for(const league of LEAGUES){if(testedSports.has(league.sport))continue;testedSports.add(league.sport);
        await page.selectOption('#league-select',league.id);await waitBoard(page,'#scorebug-preview svg',league.id);await appView(page,'styles');truth(await page.locator('#style-animation-preview').isVisible()&&await page.locator('#demo-play').isVisible(),'Animation demos live in Styles');
        await waitBoard(page,'#style-animation-preview svg.scorebug',league.id,'nfl-blades');
        const options=await page.locator('#demo-event option').evaluateAll(nodes=>nodes.map(node=>node.value));equal(options,eventsForSport(league.sport).map(event=>event.kind));
        const events=eventsForSport(league.sport);await page.evaluate(()=>{window.__qaAnimationEvents=[];});
        for(const [index,event]of events.entries()){
          if(index===0){await page.selectOption('#demo-event',event.kind);await page.locator('#demo-play').click();}
          const overlay=page.locator('#style-animation-preview .score-animation');await overlay.waitFor({state:'visible'});await page.waitForFunction(kind=>document.querySelector('#style-animation-preview .score-animation')?.dataset.kind===kind,event.kind);
          equal(await overlay.locator('.score-animation-title').innerText(),event.title);equal(await overlay.getAttribute('data-demo'),'true');
          if(event.kind==='touchdown'){
            const colorTreatment=await overlay.evaluate(node=>{const style=getComputedStyle(node),rail=getComputedStyle(node,'::before'),mark=getComputedStyle(node.querySelector('.score-animation-art'));return{eventColor:node.style.getPropertyValue('--event-color'),background:style.backgroundImage,border:style.borderTopColor,railWidth:parseFloat(rail.width),railBackground:rail.backgroundImage,markBorder:mark.borderTopColor};});
            truth(/^#[\da-f]{6}$/i.test(colorTreatment.eventColor),'Touchdown color comes from the scoring team');
            truth(colorTreatment.background.startsWith('linear-gradient(')&&colorTreatment.border!=='rgba(255, 255, 255, 0.15)','Touchdown banner has a team-tinted background and border');
            truth(colorTreatment.railWidth>=7&&colorTreatment.railBackground!=='none'&&colorTreatment.markBorder!=='rgba(255, 255, 255, 0.28)','Touchdown has a visible team-color rail and mark ring');
            if(pass===1&&league.id==='nfl')await screenshot(page,'touchdown-animation');
          }
          if(event.scope==='session'){truth(await page.locator('#demo-competitor-control').isHidden(),'Session events hide driver selector');equal(await overlay.locator('.score-animation-player-name,.score-animation-team-name,.score-animation-player-photo').count(),0);}
          await page.waitForFunction(kind=>window.__qaAnimationEvents.some(event=>event.kind===kind&&event.type==='animationend'&&event.name==='score-enter'),event.kind);
          // Queue the next demo through the real UI. Switching to a different
          // sample game would remove/reinsert the host and cancel its CSS timeline.
          const next=events[index+1];if(next){await page.selectOption('#demo-event',next.kind);await page.locator('#demo-play').click();}
          await page.waitForFunction(kind=>window.__qaAnimationEvents.some(event=>event.kind===kind&&event.type==='animationstart'&&event.name==='score-exit'),event.kind,{timeout:5000});
          await page.waitForFunction(kind=>window.__qaAnimationEvents.some(event=>event.kind===kind&&event.type==='animationend'&&event.name==='score-exit'),event.kind,{timeout:5000});
          truth(await page.evaluate(kind=>window.__qaAnimationEvents.some(event=>event.kind===kind&&event.type==='animationend'&&event.name==='score-exit'&&event.elapsedTime>=.25),event.kind),'Every demo must complete its actual260ms CSS exit');
          if(!next)await overlay.waitFor({state:'hidden'});result.animationEvents++;
        }
        await appView(page,'watch');
      }
      // Natural expiry is checked separately, with the original 3s hold intact.
      await appView(page,'watch');await page.selectOption('#league-select','nfl');await appView(page,'styles');await page.selectOption('#demo-event','touchdown');await page.evaluate(()=>{window.__qaAnimationEvents=[];});await page.locator('#demo-play').click();await page.locator('#style-animation-preview .score-animation').waitFor({state:'visible'});await page.waitForFunction(()=>window.__qaAnimationEvents.some(event=>event.type==='animationstart'&&event.name==='score-exit'),null,{timeout:5000});await page.locator('#style-animation-preview .score-animation').waitFor({state:'hidden'});truth(await page.evaluate(()=>window.__qaAnimationEvents.some(event=>event.type==='animationend'&&event.name==='score-exit')),'Natural expiry completes the exit animation');await appView(page,'watch');
    });
    await check(`p${pass}:score-feed-failure-stale-reconnect`,async()=>{
      await page.selectOption('#league-select','nba');await waitBoard(page,'#scorebug-preview svg','nba');const before=await page.locator('#scorebug-preview svg .variant-score').allTextContents();
      net.modes.nba='error';await page.locator('#refresh-button').click();await page.waitForFunction(()=>!document.querySelector('#feed-error').hidden);equal(await page.locator('#scorebug-preview svg .variant-score').allTextContents(),before);truth((await page.locator('#scorebug-preview').innerText()).includes('DELAYED'),'The retained scoreboard is labelled delayed');
      net.modes.nba='ok';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.querySelector('#feed-error').hidden);await waitBoard(page,'#scorebug-preview svg','nba');
      net.modes.nba='stale';await page.locator('#refresh-button').click();await page.waitForFunction(()=>document.querySelector('#scorebug-preview').textContent.includes('DELAYED'));equal(await page.locator('#scorebug-preview svg .variant-score').allTextContents(),before);
      net.modes.nba='ok';await page.locator('#refresh-button').click();await page.waitForFunction(()=>!document.querySelector('#scorebug-preview').textContent.includes('DELAYED'));
      net.modes.nba='network-error';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>!document.querySelector('#feed-error').hidden);equal(await page.locator('#scorebug-preview svg .variant-score').allTextContents(),before);net.modes.nba='ok';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.querySelector('#feed-error').hidden);
      const abortedBefore=(await page.evaluate(()=>window.__qaMetrics())).network.aborted;net.modes.nba='timeout';await page.locator('#refresh-button').click();await page.waitForFunction(()=>!document.querySelector('#feed-error').hidden,null,{timeout:13000});equal(await page.locator('#scorebug-preview svg .variant-score').allTextContents(),before);truth((await page.evaluate(()=>window.__qaMetrics())).network.aborted>abortedBefore,'A hung feed is aborted at the real client request deadline');net.modes.nba='ok';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.querySelector('#feed-error').hidden);
      const jsErrorsBefore=await page.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.qa.native-errors.v1')||'[]').length);
      for(let cycle=0;cycle<3;cycle++){
        net.modes.nba='error';await page.locator('#refresh-button').click();await page.waitForFunction(()=>!document.querySelector('#feed-error').hidden);
        net.modes.nba='ok';await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.querySelector('#feed-error').hidden);
      }
      equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.qa.native-errors.v1')||'[]').length),jsErrorsBefore,'Repeated delayed-feed failures and reconnects do not cause uncaught JavaScript errors');
    });
    await check(`p${pass}:global-poller-listener-lifecycle`,async()=>{
      await page.selectOption('#league-select','nfl');await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({favorites:[],racingRows:6,orientation:'horizontal'});});
      const baseline=await page.evaluate(()=>window.__qaMetrics());
      for(let cycle=0;cycle<3;cycle++){await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));await page.waitForTimeout(40);const hidden=await page.evaluate(()=>window.__qaMetrics());equal(hidden.network.active,0,'Pagehide aborts active feed requests');await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await waitBoard(page,'#scorebug-preview svg','nfl');}
      const after=await page.evaluate(()=>window.__qaMetrics());equal(after.listeners,baseline.listeners,'Repeated stop/start must not add global poller listeners');equal(after.activeIntervals,baseline.activeIntervals,'Repeated stop/start must not leak interval timers');
      result.network.push({pass,kind:'main',requests:net.requests.length,maxActive:net.maxActive,teamMaxActive:net.teamMaxActive,before:originalMetrics,baseline,after});
    });
    result.extraFlows??=[];result.extraFlows.push({pass,...await runExtraFlows({page,context,net,pass,engine,check,equal,truth,prefs,waitBoard,screenshot,directories})});
    await context.close();

    const fantasy=await makeContext(), lineupPage=await fantasy.context.newPage();activePage=lineupPage;
    fantasy.net.modes.nfl='fantasy';
    await check(`p${pass}:saved-fantasy-lineup-cross-game-touchdown-and-points`,async()=>{
      await lineupPage.goto(`${baseURL}?league=nba`);await waitBoard(lineupPage,'#scorebug-preview svg','nba','nfl-blades');
      await appView(lineupPage,'favorites');
      await lineupPage.selectOption('#fantasy-team',fantasy.net.fantasyPlayer.teamId);
      await lineupPage.locator('#fantasy-player option[value="990001"]').waitFor({state:'attached'});
      await lineupPage.selectOption('#fantasy-player','990001');
      await lineupPage.locator('#fantasy-add').click();
      await lineupPage.waitForFunction(()=>document.querySelector('#fantasy-lineup li > span')?.textContent==='2 PPR · Week 14');
      await lineupPage.reload();await waitBoard(lineupPage,'#scorebug-preview svg','nba','nfl-blades');
      await appView(lineupPage,'favorites');
      await lineupPage.waitForFunction(()=>document.querySelector('#fantasy-lineup')?.textContent.includes('Fixture Receiver'));
      await lineupPage.waitForFunction(()=>document.querySelector('#fantasy-lineup li > span')?.textContent==='2 PPR · Week 14');
      await appView(lineupPage,'watch');
      fantasy.net.fantasyTouchdown=true;
      const alert=lineupPage.locator('.score-animation[data-kind="touchdown"]');
      await alert.waitFor({state:'visible',timeout:12000});
      const text=await alert.innerText();
      truth(text.includes('FANTASY')&&text.includes('Fixture Receiver')&&text.includes('+10.1 PPR'),'A lineup player in another game earns a named touchdown animation');
      await appView(lineupPage,'favorites');
      await lineupPage.waitForFunction(()=>document.querySelector('#fantasy-lineup')?.textContent.includes('12.1 PPR · Week 14'));
      if(pass===1)await screenshot(lineupPage,'fantasy-lineup');
      await lineupPage.getByRole('button',{name:'Remove Fixture Receiver from the fantasy lineup'}).click();
      await lineupPage.waitForFunction(()=>document.querySelector('#fantasy-lineup')?.children.length===0);
    });
    await fantasy.context.close();

    const delayed=await makeContext(),delayedPage=await delayed.context.newPage();activePage=delayedPage;
    // Use a scoreboard-only feed for the held response. The outgoing page can
    // render its changing game ID without starting requests from a document
    // WebKit is already navigating away from. Game detail polling is exercised
    // independently in the Game Center and feed-recovery workflows.
    delayed.net.modes.nba='no-details';
    result.delayedReloads??=[];result.delayedReloads.push(await runDelayedReloadFlow({page:delayedPage,context:delayed.context,baseURL,pass,engine,check,equal,truth,prefs,waitBoard}));
    result.network.push({pass,kind:'delayed-reload',requests:delayed.net.requests.length,maxActive:delayed.net.maxActive,teamMaxActive:delayed.net.teamMaxActive});
    await delayed.context.close();

    const imageTest=await makeContext(),imagePage=await imageTest.context.newPage();activePage=imagePage;
    imageTest.net.modes.nba='external-logos';
    let imageMode='error';const imageGame=fixtureForLeague('nba',{directories}),imageURLs=new Set(['https://a.espncdn.com/qa-away.png','https://a.espncdn.com/qa-home.png']);
    imageGame.away.abbreviation='QAA';imageGame.home.abbreviation='QAH';
    await imageTest.context.route(url=>imageURLs.has(url.href),async route=>{
      if(imageMode==='error'){imageTest.net.expectedImageFailures.set(route.request().url(),Date.now());return route.abort('failed');}
      // The app icon is a PNG load fixture, not evidence about an external crest.
      return route.fulfill({contentType:'image/png',headers:{'cache-control':'no-store'},body:recoveryPNG});
    });
    await imagePage.goto(`${baseURL}/widget.html?league=nba&style=nfl-blades`);await waitBoard(imagePage,'svg.scorebug','nba','nfl-blades');
    await check(`p${pass}:failed-svg-logos-fallback-and-recovery`,async()=>{
      await imagePage.waitForFunction(()=>document.querySelectorAll('svg.scorebug image[data-image-state="error"][display="none"]').length===2);
      equal(await imagePage.locator('.bug-team-logo-fallback-label').allTextContents(),[imageGame.away.abbreviation,imageGame.home.abbreviation]);
      equal(await imagePage.locator('svg.scorebug .variant-score').allTextContents(),[String(imageGame.away.score),String(imageGame.home.score)],'Image failure cannot replace the score');
      const labels=await imagePage.locator('.bug-team-logo-fallback-label').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return{width:r.width,height:r.height,fill:getComputedStyle(node).fill};}));
      for(const label of labels)truth(label.width>0&&label.height>0&&label.fill==='rgb(255, 255, 255)','Fallback is a visible readable label');
      if(pass===1)await screenshot(imagePage,'external-logo-fallback');
      imageMode='loaded';const successfulResponses=[...imageURLs].map(url=>imagePage.waitForResponse(response=>response.url()===url&&response.status()===200));await imagePage.reload();await Promise.all(successfulResponses);await waitBoard(imagePage,'svg.scorebug','nba','nfl-blades');
      const decoded=await imagePage.evaluate(async urls=>Promise.all(urls.map(async src=>{const image=new Image();image.src=src;await image.decode();return{width:image.naturalWidth,height:image.naturalHeight};})),[...imageURLs]);for(const image of decoded)truth(image.width>0&&image.height>0,'Successful provider-format PNG response actually decodes');
      equal(await imagePage.locator('svg.scorebug image:not([display="none"])').count(),2,'Fresh successful render displays both SVG images');
      equal(await imagePage.locator('[data-scorebug-image-fallback]').count(),0,'A fresh successful render restores visible images without stale labels');
      result.imageRecovery??=[];result.imageRecovery.push({pass,failedURLs:[...imageURLs],fallbackLabels:labels.length,recoveredImages:2,successfulAsset:'App icon PNG load fixture; bundled team artwork is verified separately'});
    });await imageTest.context.close();

    const partial=await makeContext(),searchPage=await partial.context.newPage();activePage=searchPage;partial.net.modes.nba='directory-error';
    await searchPage.goto(baseURL);await waitBoard(searchPage,'#scorebug-preview svg','nfl');
    await check(`p${pass}:partial-global-directory-failure-and-retry`,async()=>{
      await appView(searchPage,'favorites');await searchPage.locator('#favorite-editor-toggle').click();await searchPage.locator('#favorite-search').fill('Chicago Bears');await searchPage.locator('#favorite-retry').waitFor({state:'visible',timeout:20000});truth((await searchPage.locator('#favorite-results').innerText()).includes('Chicago Bears'),'A failed league directory does not remove teams available from other leagues');
      const before=partial.net.requests.filter(request=>request.kind==='teams').length;partial.net.modes.nba='ok';await searchPage.locator('#favorite-retry').click();await searchPage.waitForFunction(()=>document.querySelector('#favorite-directory-status').textContent.includes('2 of 3'));equal(partial.net.requests.filter(request=>request.kind==='teams').length-before,1,'Retry only reloads the failed league');
      const team=(directories.nba||fallbackDirectory('nba')).teams[0];await searchPage.locator('#favorite-search').fill(team.name);truth((await searchPage.locator('#favorite-results').innerText()).includes(team.name));equal((await prefs(searchPage)).leagueId,'nfl','Global search/retry cannot change the watched league');
    });await partial.context.close();

    const navigation=await makeContext(),navigationPage=await navigation.context.newPage();activePage=navigationPage;
    const otherSlot={id:'slot-b',leagueId:'nba',gameId:'nba:qa2',date:'20261102',styleId:'nfl-blades',racingRows:11};
    await navigation.context.addInitScript(({otherSlot})=>{
      if(location.protocol!=='http:'||localStorage.getItem('scorebug.qa.navigation-seeded'))return;
      localStorage.setItem('scorebug.qa.navigation-seeded','true');
      localStorage.setItem('scorebug.preferences.v2',JSON.stringify({leagueId:'nba',gameId:'nba:qa2',date:'20261101',styleId:'nfl-blades',styleAuto:false,racingRows:6,favorites:[{leagueId:'nfl',teamId:'3',name:'Chicago Bears'}]}));
      localStorage.setItem('scorebug.standby.v1',JSON.stringify({version:1,dimmed:true,slots:[{id:'slot-a',leagueId:'nba',gameId:'nba:qa1',date:null,styleId:'nfl-blades',racingRows:22},otherSlot]}));
    },{otherSlot});
    await navigationPage.goto(`${baseURL}/standby.html`);await waitBoard(navigationPage,'.standby-card:first-child svg.scorebug','nba','nfl-blades');
    await check(`p${pass}:standby-game-center-current-context-roundtrip`,async()=>{
      const details=navigationPage.locator('.slot-details').first(),detailsURL=new URL(await details.getAttribute('href'),baseURL);
      equal(detailsURL.searchParams.get('date'),'');equal(detailsURL.searchParams.get('rows'),'22');
      const start=navigation.net.requests.length;await details.click();await waitBoard(navigationPage,'#center-scorebug svg','nba','nfl-blades');
      const current=await prefs(navigationPage);equal([current.date,current.gameId,current.racingRows],[null,'nba:qa1',22],'A current Standby card cannot inherit the main view’s saved historical date');
      truth(navigation.net.requests.slice(start).filter(request=>request.kind==='scoreboard').every(request=>request.date===null),'Game Center requests the current schedule');
      equal(new URL(await navigationPage.locator('#center-standby').getAttribute('href'),baseURL).searchParams.get('game'),'nba:qa1','A live game link carries the actual selected game');
      await navigationPage.evaluate(({otherSlot})=>localStorage.setItem('scorebug.standby.v1',JSON.stringify({version:1,dimmed:true,slots:[{id:'slot-a',leagueId:'nba',gameId:'nba:qa2',date:'20261101',styleId:'nfl-blades',racingRows:6},otherSlot]})),{otherSlot});
      navigation.net.modes.nba='empty';await navigationPage.locator('#center-automatic').click();await navigationPage.locator('#center-refresh').click();await navigationPage.waitForFunction(()=>document.querySelector('#center-scorebug .empty-note'));
      const url=new URL(await navigationPage.locator('#center-standby').getAttribute('href'),baseURL);equal(url.pathname,'/standby.html');equal(url.search,'');
      const main=await navigationPage.evaluate(()=>localStorage.getItem('scorebug.preferences.v2'));await navigationPage.locator('#center-standby').click();await navigationPage.locator('.standby-card').first().waitFor();
      const board=await navigationPage.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.standby.v1')));equal([board.slots[0].date,board.slots[0].gameId,board.slots[0].racingRows],['20261101','nba:qa2',6]);equal(board.slots[1],otherSlot,'Opening Multiview without a selected game preserves other cards');equal(board.dimmed,true);
      equal(await navigationPage.evaluate(()=>localStorage.getItem('scorebug.preferences.v2')),main,'Returning to Standby does not alter the main preferences');
      truth(!new URL(navigationPage.url()).searchParams.has('rows'),'Consumed seed rows cannot overwrite later card edits on reload');
    });await navigation.context.close();

    const multiview=await makeContext(), watch=await multiview.context.newPage();activePage=watch;
    await check(`p${pass}:watch-adds-two-games-without-replacing-the-first`,async()=>{
      await watch.goto(`${baseURL}?league=nfl&game=401700000`);
      await waitBoard(watch,'#scorebug-preview svg','nfl','nfl-blades');
      await watch.locator('#multiview-add').click();
      await waitBoard(watch,'.standby-card:first-child svg','nfl','nfl-blades');
      await watch.goto(`${baseURL}?league=nba&game=nba:qa2`);
      await waitBoard(watch,'#scorebug-preview svg','nba','nfl-blades');
      await watch.locator('#multiview-add').click();
      await waitBoard(watch,'.standby-card:nth-child(2) svg','nba','nfl-blades');
      const games=()=>watch.locator('.standby-card svg.scorebug').evaluateAll(boards=>boards.map(board=>board.dataset.gameId));
      equal(await games(),['401700000','nba:qa2']);
      if(pass===1)await screenshot(watch,'multiview-nfl-nba');
      await watch.reload();
      await watch.locator('.standby-card:nth-child(2) svg').waitFor();
      equal(await games(),['401700000','nba:qa2']);
      await watch.goto(`${baseURL}/standby.html?add=1&league=nba&game=nba:qa2`);
      equal(await watch.locator('.standby-card').count(),2,'Adding a pinned game twice keeps one card');
    });
    await multiview.context.close();

    const mobile=await makeContext({mobile:true,wakeMode:'success',fullscreenMode:'reject'});
    const seededPreferences=JSON.stringify({leagueId:'nfl',gameId:'401700000',styleId:'nfl-blades',styleAuto:false,racingRows:22,scale:1.25,orientation:'vertical',appearanceMode:'light',favorites:[{leagueId:'nfl',teamId:'3',name:'Chicago Bears',abbreviation:'CHI'}]});
    await mobile.context.addInitScript(value=>{if(location.protocol==='http:'&&!localStorage.getItem('scorebug.preferences.v2'))localStorage.setItem('scorebug.preferences.v2',value);},seededPreferences);
    const phone=await mobile.context.newPage();activePage=phone;
    await phone.goto(`${baseURL}/standby.html?league=nba&style=nfl-blades&game=nba:qa1`);await waitBoard(phone,'.standby-scorebug svg','nba','nfl-blades');
    result.deviceProfiles.push({pass,engine,viewport:{width:390,height:844},touch:true});
    await check(`p${pass}:standby-independent-slots-and-save`,async()=>{
      truth(!(new URL(phone.url()).searchParams.has('game')),'Seed URL is consumed after initial selection');
      for(let index=1;index<4;index++){await phone.locator('#standby-add').click();await phone.locator('#slot-dialog').waitFor({state:'visible'});await phone.selectOption('#slot-league','nba');await phone.selectOption('#slot-game',index%2?'nba:qa2':'nba:qa1');await phone.selectOption('#slot-style',SCOREBUG_STYLES[0].id);await phone.locator('#slot-done').click();}
      equal(await phone.locator('.standby-card').count(),4);truth(await phone.locator('#standby-add').isDisabled(),'Maximum four cards');
      const state=await phone.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.standby.v1')));equal(state.slots.map(slot=>slot.gameId),['nba:qa1','nba:qa2','nba:qa1','nba:qa2']);equal([...new Set(state.slots.map(slot=>slot.styleId))],['nfl-blades']);
      await phone.reload();await phone.waitForFunction(()=>document.querySelectorAll('.standby-scorebug svg').length===4);equal((await phone.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.standby.v1')))).slots,state.slots);
      equal(await phone.evaluate(()=>localStorage.getItem('scorebug.preferences.v2')),seededPreferences,'Standby choices must not replace saved main-view preferences');
      await phone.waitForFunction(()=>document.documentElement.dataset.theme==='light');
      const footerContrast=await phone.locator('.slot-play').first().evaluate(node=>{
        const parse=value=>value.match(/[\d.]+/g).slice(0,3).map(Number);
        const luminance=color=>parse(color).map(channel=>channel/255).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4).reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0);
        const foreground=luminance(getComputedStyle(node).color),background=luminance(getComputedStyle(node.closest('.standby-card')).backgroundColor);
        return(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05);
      });
      truth(footerContrast>=4.5,`Light Multiview play text meets WCAG AA contrast (${footerContrast.toFixed(2)}:1)`);
      await phone.locator('.slot-configure').nth(3).click();await phone.locator('#slot-remove').click();equal(await phone.locator('.standby-card').count(),3);
      await phone.locator('#standby-add').click();await phone.selectOption('#slot-league','nba');await phone.locator('#slot-done').click();equal(await phone.locator('.standby-card').count(),4);
    });
    await check(`p${pass}:standby-phone-layout-hide-and-keyboard`,async()=>{
      for(const size of [{width:390,height:844},{width:844,height:390},{width:320,height:568},{width:568,height:320}]){
        await phone.setViewportSize(size);await phone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        if(size.width<size.height){
          const controls=await phone.locator('.standby-card .slot-heading,.standby-card .slot-footer,.standby-card .slot-details').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect(),c=node.closest('.standby-card').getBoundingClientRect();return{className:node.className,x:r.x,y:r.y,right:r.right,bottom:r.bottom,card:{x:c.x,y:c.y,right:c.right,bottom:c.bottom}};}));
          equal(controls.length,12);for(const bounds of controls)truth(bounds.x>=bounds.card.x-1&&bounds.right<=bounds.card.right+1&&bounds.y>=bounds.card.y-1&&bounds.bottom<=bounds.card.bottom+1,`Visible portrait control must fit its card at ${size.width}px: ${JSON.stringify(bounds)}`);
          if(pass===1)await screenshot(phone,`standby-controls-${size.width}x${size.height}`);
        }
        await phone.locator('#standby-controls-toggle').click();await phone.waitForFunction(()=>document.body.dataset.controls==='hidden');
        const bounds=await phone.locator('.standby-scorebug svg').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect(),card=node.closest('.standby-card').getBoundingClientRect();return{width:r.width,height:r.height,x:r.x,y:r.y,right:r.right,bottom:r.bottom,card:{x:card.x,y:card.y,right:card.right,bottom:card.bottom}};}));
        equal(bounds.length,4);for(const box of bounds){truth(box.width>0&&box.height>0,'Every slot has a rendered board');truth(box.x>=-1&&box.right<=size.width+1&&(size.width<size.height||box.y>=-1&&box.bottom<=size.height+1),`Hidden-controls scorebug exceeds horizontal or landscape viewport at ${size.width}×${size.height}: ${JSON.stringify(box)}`);truth(box.x>=box.card.x-1&&box.right<=box.card.right+1&&box.y>=box.card.y-1&&box.bottom<=box.card.bottom+1,'Scorebug fits inside its card; short portrait layouts may scroll vertically');}
        if(pass===1)await screenshot(phone,`standby-${size.width}x${size.height}`);await phone.keyboard.press('Escape');equal(await phone.locator('body').getAttribute('data-controls'),'visible');
      }
      await phone.setViewportSize({width:844,height:390});await phone.locator('#standby-dim').click();equal(await phone.locator('body').getAttribute('data-dimmed'),'true');await phone.reload();await phone.waitForFunction(()=>document.querySelectorAll('.standby-scorebug svg').length===4);equal(await phone.locator('body').getAttribute('data-dimmed'),'true');
    });
    await check(`p${pass}:standby-pooled-network-and-lifecycle`,async()=>{
      const count=()=>mobile.net.requests.filter(request=>request.kind==='scoreboard').length;
      const before=count();await phone.waitForTimeout(4500);const activeDelta=count()-before;truth(activeDelta>=2&&activeDelta<=3,`Four same-league cards should share a single 2s poll; received ${activeDelta} in 4.5s`);
      const baseline=await phone.evaluate(()=>window.__qaMetrics());
      for(let cycle=0;cycle<3;cycle++){
        await phone.evaluate(()=>window.__qaScreen.setVisibility('hidden'));await phone.waitForTimeout(80);const stopped=count();await phone.waitForTimeout(2150);equal(count(),stopped,'Hidden Standby must stop scoreboard requests');equal((await phone.evaluate(()=>window.__qaMetrics())).network.active,0);
        await phone.evaluate(()=>window.__qaScreen.setVisibility('visible'));await phone.waitForTimeout(80);truth(count()>stopped,'Visibility resume requests immediately');
      }
      await phone.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));await phone.waitForTimeout(80);const stopped=count();await phone.waitForTimeout(2150);equal(count(),stopped,'Pagehide stops feed pools');await phone.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await phone.waitForTimeout(80);truth(count()>stopped,'Pageshow restarts the feed pool');
      const after=await phone.evaluate(()=>window.__qaMetrics());equal(after.listeners,baseline.listeners,'Visibility cycles must not leak listeners');equal(after.activeIntervals,baseline.activeIntervals,'Visibility cycles must not leak timers');result.network.push({pass,kind:'standby',pooledRequestsIn4500ms:activeDelta,baseline,after,totalRequests:count()});
    });
    await check(`p${pass}:standby-wake-lock-release-resume-and-fullscreen-fallback`,async()=>{
      await phone.locator('#standby-awake').click();await phone.waitForFunction(()=>document.querySelector('#standby-awake').getAttribute('aria-pressed')==='true');equal((await phone.evaluate(()=>window.__qaScreen.state())).requests,1);
      await phone.evaluate(()=>window.__qaScreen.setVisibility('hidden'));await phone.waitForFunction(()=>document.querySelector('#standby-awake-status').textContent.includes('paused'));equal((await phone.evaluate(()=>window.__qaScreen.state())).active,false);
      await phone.evaluate(()=>window.__qaScreen.setVisibility('visible'));await phone.waitForFunction(()=>document.querySelector('#standby-awake').getAttribute('aria-pressed')==='true');equal((await phone.evaluate(()=>window.__qaScreen.state())).requests,2);
      await phone.evaluate(()=>window.__qaScreen.release());await phone.waitForFunction(()=>document.querySelector('#standby-awake-status').textContent.includes('released'));await phone.locator('#standby-awake').click();await phone.waitForFunction(()=>document.querySelector('#standby-awake').getAttribute('aria-pressed')==='true');
      await phone.locator('#standby-fullscreen').click();truth((await phone.locator('#standby-screen-status').innerText()).includes('Add to Home Screen'),'Blocked fullscreen gives actionable iPhone fallback');truth(await phone.locator('#standby-help').isVisible());
      await phone.locator('#standby-awake').click();equal((await phone.evaluate(()=>window.__qaScreen.state())).active,false);
    });
    await check(`p${pass}:standby-retains-score-on-failure-and-recovers`,async()=>{
      const gameIds=await phone.locator('.standby-scorebug svg').evaluateAll(nodes=>nodes.map(node=>node.dataset.gameId));mobile.net.modes.nba='error';await phone.locator('#standby-refresh').click();await phone.waitForFunction(()=>[...document.querySelectorAll('.slot-phase')].every(node=>node.textContent==='DELAYED'));equal(await phone.locator('.standby-scorebug svg').evaluateAll(nodes=>nodes.map(node=>node.dataset.gameId)),gameIds);mobile.net.modes.nba='ok';await phone.locator('#standby-refresh').click();await phone.waitForFunction(()=>![...document.querySelectorAll('.slot-phase')].some(node=>node.textContent==='DELAYED'));
    });
    await mobile.context.close();

    for(const mode of ['unsupported','reject']){
      const attempt=await makeContext({mobile:true,wakeMode:mode,fullscreenMode:'unsupported'}),fallback=await attempt.context.newPage();activePage=fallback;attempt.net.modes.nfl=mode==='unsupported'?'empty':'error';
      await fallback.goto(`${baseURL}/standby.html`);
      await check(`p${pass}:standby-${mode}-permissions-and-initial-${mode==='unsupported'?'empty':'failure'}`,async()=>{
        await fallback.locator('.slot-empty').waitFor();equal(await fallback.locator('.standby-scorebug svg').count(),0,'No invented score while the first feed is empty or unavailable');
        if(mode==='unsupported')truth(await fallback.locator('#standby-awake').isDisabled(),'Unsupported wake lock is disabled');else{await fallback.locator('#standby-awake').click();await fallback.waitForFunction(()=>document.querySelector('#standby-awake-status').textContent.includes('could not'));equal(await fallback.locator('#standby-awake').getAttribute('aria-pressed'),'false');}
        await fallback.locator('#standby-fullscreen').click();truth((await fallback.locator('#standby-screen-status').innerText()).includes('unavailable'));
        attempt.net.modes.nfl='ok';await fallback.locator('#standby-refresh').click();await waitBoard(fallback,'.standby-scorebug svg','nfl');
      });await attempt.context.close();
    }
    console.log(`Flows ${engine}: pass ${pass} complete; ${result.checks} checks, ${result.assertions} assertions, ${result.failures.length} failures.`);
  }
  finalizeBrowserErrors(result,{engine,baseURL});
  const unexpectedConsole=result.consoleErrors.filter(error=>error.category==='unexpected');if(unexpectedConsole.length)result.failures.push({id:'unexpected-console-errors',message:JSON.stringify(unexpectedConsole)});
  result.elapsedMs=Date.now()-started;return result;
}
