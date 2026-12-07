import { SUPPORTED_SCOREBUG_STYLES as SCOREBUG_STYLES } from '../../public/scorebug-styles.js';
import { FAVORITE_TEAM_INDEX } from '../../public/favorite-team-index.js';
import { localTeamLogo } from '../../public/team-assets.js';
import { MULTISPORT_LOGO_ARTWORK } from '../../public/team-logo-artwork.js';
import { fixtureForLeague } from './fixtures.mjs';

const appView=async(page,view)=>{await page.locator(`[data-app-view="${view}"]`).click();await page.waitForFunction(value=>document.querySelector(`[data-app-panel="${value}"]`)?.hidden===false&&document.querySelector(`[data-app-view="${value}"]`)?.getAttribute('aria-selected')==='true',view);};

/** Keep a real pointer gesture intact if a saved team's remote logo fails. */
export async function verifyFavoriteRemovalDuringLogoFailure({page,net,pass,engine,equal,truth,prefs,directories}) {
  const original=await prefs(page);
  const bears=directories.nfl?.teams.find(team=>team.name==='Chicago Bears');
  const bulls=directories.nba?.teams.find(team=>team.name==='Chicago Bulls');
  truth(Boolean(bears?.logo&&bulls),'The audited Bears and Bulls fixtures are available');
  // A fresh URL requests the real logo path rather than reusing decoded image
  // data from earlier tests. Only this test's saved favorite uses the query.
  const logo=new URL(bears.logo);logo.searchParams.set('qa-favorite-failure',`${engine}-${pass}`);
  const favorites=[['nfl',{...bears,logo:logo.href}],['nba',bulls]].map(([leagueId,team])=>({leagueId,teamId:team.id,name:team.name,abbreviation:team.abbreviation,logo:team.logo,color:team.color}));
  let releaseImage,pointerDown=false,requests=0,gestureTrace=[];
  const failureGate=new Promise(resolve=>releaseImage=resolve);
  const match=url=>url.href===logo.href;
  const failLogo=async route=>{
    requests++;await failureGate;
    net.expectedImageFailures.set(route.request().url(),Date.now());
    await route.abort('failed');
  };
  await page.route(match,failLogo);
  try{
    await appView(page,'watch');await page.selectOption('#league-select','nba');await appView(page,'styles');await page.selectOption('#style-select','nfl-blades');
    // Seed a saved board, then use its actual controls after a real reload.
    // Writing storage alone avoids creating an extra image request in the
    // outgoing document while the request under test is intentionally held.
    await page.evaluate(favorites=>{
      const key='scorebug.preferences.v2',saved=JSON.parse(localStorage.getItem(key)||'{}');
      localStorage.setItem(key,JSON.stringify({...saved,favorites}));
    },favorites);
    const beforeReload=await page.evaluate(()=>({scrollX,scrollY,readyState:document.readyState,scrollRestoration:history.scrollRestoration}));
    await page.reload({waitUntil:'domcontentloaded'});
    await appView(page,'favorites');
    await page.evaluate(logo=>{
      const trace=[];
      const measure=kind=>{
        const image=[...document.querySelectorAll('#favorite-chips img')].find(image=>image.src===logo),chip=image?.parentElement,button=chip?.querySelector('button');
        const rect=node=>node?.getBoundingClientRect().toJSON()??null,buttonRect=rect(button),active=document.activeElement;
        const value={kind,at:performance.now(),scrollX,scrollY,readyState:document.readyState,scrollRestoration:history.scrollRestoration,
          scrollBehavior:getComputedStyle(document.documentElement).scrollBehavior,button:buttonRect,
          documentButton:buttonRect?{x:buttonRect.x+scrollX,y:buttonRect.y+scrollY,width:buttonRect.width,height:buttonRect.height}:null,
          chip:rect(chip),chips:rect(document.querySelector('#favorite-chips')),section:rect(document.querySelector('.favorites-section')),controls:rect(document.querySelector('.sport-controls')),
          active:{tag:active?.tagName,id:active?.id,label:active?.getAttribute('aria-label')}};
        trace.push(value);return value;
      };
      const observe=event=>measure(event.type),events=['load','pageshow','scroll','pointerdown','pointerup','click'];
      for(const event of events)window.addEventListener(event,observe,true);
      window.__qaFavoriteGestureMeasure=measure;
      window.__qaFavoriteGestureTrace=()=>[...trace];
      window.__qaStopFavoriteGestureTrace=()=>{for(const event of events)window.removeEventListener(event,observe,true);};
      measure('after-domcontentloaded');
    },logo.href);
    const remove=page.getByRole('button',{name:`Remove ${bears.name} from favorites`,exact:true});
    // A decorative logo cannot postpone load (and reload scroll restoration)
    // until its response arrives during the user's pointer gesture.
    await page.waitForFunction(url=>{
      const image=[...document.querySelectorAll('#favorite-chips img')].find(image=>image.src===url);
      return document.readyState==='complete'&&image&&!image.complete;
    },logo.href);
    const loadedWhilePending=await page.evaluate(()=>window.__qaFavoriteGestureMeasure('complete-with-image-pending'));
    truth(loadedWhilePending.readyState==='complete','The page completes loading while the favorite-logo request is still held');
    await remove.scrollIntoViewIfNeeded();
    const pending=await remove.locator('..').locator('img').evaluate(image=>!image.complete);
    truth(pending&&requests>0,'The actual favorite-logo request is still pending before pointerdown');
    const before=await remove.boundingBox();truth(Boolean(before),'The Remove button has visible bounds');
    await page.evaluate(()=>window.__qaFavoriteGestureMeasure('before-pointer'));
    await page.mouse.move(before.x+before.width/2,before.y+before.height/2);
    await page.mouse.down();pointerDown=true;
    await page.evaluate(()=>window.__qaFavoriteGestureMeasure('after-pointerdown'));
    releaseImage();
    await page.waitForFunction(url=>{
      const image=[...document.querySelectorAll('#favorite-chips img')].find(image=>image.src===url);
      return image?.complete&&image.naturalWidth===0;
    },logo.href);
    const after=await remove.boundingBox();
    gestureTrace=await page.evaluate(()=>{window.__qaFavoriteGestureMeasure('after-image-error');return window.__qaFavoriteGestureTrace();});
    equal(after,before,`A failed favorite logo must not move or resize the Remove button during a pointer gesture\nGesture trace: ${JSON.stringify({beforeReload,events:gestureTrace})}`);
    await page.mouse.up();pointerDown=false;
    equal((await prefs(page)).favorites.map(team=>team.teamId),[bulls.id],'The original pointerup removes Bears immediately');
    equal(await page.locator('#favorite-chips button').count(),1,'Only the Bulls favorite remains in the UI');
    await page.getByRole('button',{name:`Remove ${bulls.name} from favorites`,exact:true}).click();
    await appView(page,'watch');await page.selectOption('#league-select','nfl');await appView(page,'styles');await page.selectOption('#style-select','nfl-blades');await appView(page,'watch');
    equal((await prefs(page)).favorites,[],'A second removal and rapid sport/style changes keep both teams removed');
    gestureTrace=await page.evaluate(()=>{window.__qaFavoriteGestureMeasure('after-removals');window.__qaStopFavoriteGestureTrace();return window.__qaFavoriteGestureTrace();});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#league-select')?.options.length===3);
    const restored=await prefs(page);
    equal(restored.favorites,[],'Both removals persist after reload');
    equal([restored.leagueId,restored.styleId],['nfl','nfl-blades'],'The requested sport and style persist with the removals');
    equal(await page.locator('#favorite-chips button').count(),0);
    return {before,after,requests,remainingFavorites:restored.favorites.length,beforeReload,loadedWhilePending,gestureTrace};
  }finally{
    releaseImage();if(pointerDown)await page.mouse.up();
    await page.evaluate(()=>window.__qaStopFavoriteGestureTrace?.());
    await page.unroute(match,failLogo);
    await page.evaluate(async original=>{await(await import('/score-client.js')).updatePreferences(original,{updateURL:true});},original);
  }
}

/** Real controls and navigation beyond the catalog renderer matrix. */
export async function runExtraFlows({page,context,net,pass,engine,check,equal,truth,prefs,waitBoard,screenshot,directories}) {
  const evidence={localLogos:0,sizeSelections:0,hoverPanels:0,driverSelections:0,mobileWidths:[]};
  const choose=async(leagueId='nfl',styleId='nfl-blades')=>{
    await appView(page,'watch');await page.selectOption('#league-select',leagueId);
    await appView(page,'styles');await page.selectOption('#style-select',styleId);await appView(page,'watch');
    await waitBoard(page,'#scorebug-preview svg.scorebug',leagueId,styleId);
  };
  const current=async()=>{
    await appView(page,'watch');
    await page.locator('#follow-live').click();
    await page.waitForFunction(async()=>{const p=(await import('/score-client.js')).getPreferences();return p.gameId===null&&p.date===null;});
  };
  const openDetails=async side=>{
    await appView(page,'watch');
    const target=page.locator(`#scorebug-preview [data-details-side="${side}"]`);
    await target.scrollIntoViewIfNeeded();
    await target.focus();await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('.details-popover')?.dataset.phase==='open');
    const frame=page.frameLocator('.details-popover iframe');
    await frame.locator(`body[data-side="${side}"]`).waitFor();
    return frame;
  };
  const closeDetails=async()=>{
    await page.frameLocator('.details-popover iframe').locator('#details-close').click();
    await page.locator('.details-popover').waitFor({state:'detached'});
    await page.mouse.move(0,0);
  };

  await check(`p${pass}:all-bundled-logos-decode-and-rams-colors`,async()=>{
    const assets=[...new Set([...FAVORITE_TEAM_INDEX.map(localTeamLogo),...Object.values(MULTISPORT_LOGO_ARTWORK).map(item=>item.file)].filter(path=>path?.startsWith('/logos/')))];
    const results=await page.evaluate(async paths=>Promise.all(paths.map(path=>new Promise(resolve=>{
      const image=new Image(),timer=setTimeout(()=>resolve({path,error:'Image did not load in 8s'}),8000);
      image.onload=()=>{
        clearTimeout(timer);
        const result={path,width:image.naturalWidth,height:image.naturalHeight};
        if(path==='/logos/lar.png'){
          const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
          const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
          const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;let blue=0,yellow=0;
          for(let i=0;i<rgba.length;i+=4)if(rgba[i+3]>160){const[r,g,b]=rgba.subarray(i,i+3);if(b>r*1.35&&b>90)blue++;if(r>160&&g>100&&b<r*.65)yellow++;}
          result.bluePixels=blue;result.yellowPixels=yellow;
        }
        resolve(result);
      };
      image.onerror=()=>{clearTimeout(timer);resolve({path,error:'Image decode failed'});};image.src=path;
    }))),assets);
    equal(results.filter(result=>result.error),[],'Every bundled team image must decode');
    truth(results.every(result=>result.width>0&&result.height>0),'Team images have nonzero natural dimensions');
    const rams=results.find(result=>result.path==='/logos/lar.png');
    truth(rams?.bluePixels>1000&&rams?.yellowPixels>1000,'Rams artwork retains both blue and yellow rather than a one-color replacement');
    evidence.localLogos=results.length;
  });

  await check(`p${pass}:live-game-pinning-dates-and-automatic`,async()=>{
    await choose();await current();
    const live=fixtureForLeague('nfl',{directories}),scheduled=fixtureForLeague('nfl',{directories,index:1,variant:'scheduled'});
    const liveButton=page.locator(`#live-games [data-game-id="${live.id}"]`);
    await liveButton.waitFor();await liveButton.click();
    await page.waitForFunction(id=>(document.querySelector('#live-games [aria-pressed="true"]')?.dataset.gameId===id),live.id);
    equal((await prefs(page)).gameId,live.id);
    if(!await page.locator('#other-games').evaluate(node=>node.open))await page.locator('#other-games > summary').click();
    await page.selectOption('#game-select',scheduled.id);
    await page.waitForFunction(id=>document.querySelector('#scorebug-preview svg')?.dataset.gameId===id,scheduled.id);
    equal((await prefs(page)).gameId,scheduled.id);
    await page.locator('#date-input').fill('2026-11-25');await page.locator('#date-input').dispatchEvent('change');
    await page.waitForFunction(async()=>(await import('/score-client.js')).getPreferences().date==='20261125');
    await page.waitForFunction(()=>document.querySelector('#scorebug-preview svg')!==null);
    truth(net.requests.some(request=>request.kind==='scoreboard'&&request.leagueId==='nfl'&&request.date==='20261125'),'Date picker requests the selected dated schedule');
    await page.locator('#week-button').click();await current();
    equal([(await prefs(page)).gameId,(await prefs(page)).date],[null,null]);
    await page.locator('#reference-toggle').click();equal(await page.locator('#phase-badge').innerText(),'SAMPLE');
    equal((await prefs(page)).gameId,null,'Sample preview cannot pin a made-up event');
    await page.locator('#reference-toggle').click();await waitBoard(page,'#scorebug-preview svg','nfl');
    equal(await page.locator('#reference-toggle').getAttribute('aria-pressed'),'false');
  });

  await check(`p${pass}:every-size-step-normal-and-side`,async()=>{
    await choose();
    for(const orientation of ['horizontal','vertical']){
      await appView(page,'settings');await page.locator(`button[data-orientation="${orientation}"]`).click();await appView(page,'watch');
      for(let step=13;step<=36;step++){
        const scale=step/20;await appView(page,'settings');await page.locator('#size-range').fill(String(scale));
        await page.locator('#size-range').dispatchEvent('input');await appView(page,'watch');
        await page.waitForFunction(expected=>document.querySelector('#size-value').textContent===`${Math.round(expected*100)}%`,scale);
        equal((await prefs(page)).scale,scale);equal(await page.locator('#scorebug-preview svg').getAttribute('data-orientation'),orientation);
        const bounds=await page.locator('#scorebug-preview svg').boundingBox();truth(bounds?.width>0&&bounds?.height>0,'Every slider step renders visible artwork');evidence.sizeSelections++;
      }
    }
    await appView(page,'settings');await page.locator('#size-range').fill('1');await page.locator('#size-range').dispatchEvent('input');
    await page.locator('button[data-orientation="horizontal"]').click();await appView(page,'watch');
  });

  await check(`p${pass}:team-and-middle-stats-field-placement-and-keyboard-close`,async()=>{
    await choose();await current();
    for(const orientation of ['horizontal','vertical']){
      await appView(page,'settings');await page.locator(`button[data-orientation="${orientation}"]`).click();await appView(page,'watch');
      for(const side of ['away','home','comparison']){
        const frame=await openDetails(side);
        await frame.locator('#details-match').filter({hasNotText:'Connecting'}).waitFor();
        equal(await frame.locator('#comparison-stats').isVisible(),side==='comparison');
        equal(await frame.locator('.field-block').isVisible(),side==='comparison','The field belongs in the middle comparison only');
        const bounds=await page.locator('.details-popover').boundingBox(),viewport=page.viewportSize();
        truth(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1,'Stats expansion stays inside the viewport');
        await closeDetails();evidence.hoverPanels++;
      }
    }
    await appView(page,'settings');await page.locator('button[data-orientation="horizontal"]').click();await appView(page,'watch');await choose('nba','nfl-blades');
    const frame=await openDetails('comparison');
    await frame.locator('#comparison-stats').filter({hasText:'Three-point'}).waitFor();
    truth(!(await frame.locator('#comparison-stats').innerText()).includes('Total yards'),'NBA comparison uses basketball statistics');
    if(pass===1)await screenshot(page,'basketball-middle-expansion');
    await closeDetails();evidence.hoverPanels++;
  });

  await check(`p${pass}:favorite-shortcuts-global-enter-and-removal`,async()=>{
    await choose('nba','nfl-blades');await current();
    await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({favorites:[]});});
    await appView(page,'favorites');if(!await page.locator('#favorite-editor').evaluate(node=>node.open))await page.locator('#favorite-editor-toggle').click();
    await page.selectOption('#favorite-league-select','all');
    const game=fixtureForLeague('nba',{directories}),team=game.away;
    await page.locator('#favorite-search').fill(team.name);await page.locator('#favorite-results button').filter({hasText:team.name}).first().click();
    await appView(page,'watch');
    const favorite=page.locator(`#favorite-games [data-game-id="${game.id}"]`);await favorite.waitFor();
    truth(await page.locator(`#live-games [data-game-id="${game.id}"]`).isVisible(),'A live favorite remains in the normal live list');
    await favorite.click();equal((await prefs(page)).gameId,game.id);
    await appView(page,'favorites');await page.locator('#favorite-chips button').first().click();
    await page.waitForFunction(async()=>(await import('/score-client.js')).getPreferences().favorites.length===0);
    await page.locator('#favorite-search').fill('Chicago Bears');await page.locator('#favorite-search').press('Enter');
    await page.waitForFunction(async()=>(await import('/score-client.js')).getPreferences().favorites.some(team=>team.leagueId==='nfl'&&team.name==='Chicago Bears'));
    equal((await prefs(page)).leagueId,'nba','Saving an NFL team must not switch the watched NBA game');
    await appView(page,'favorites');await page.locator('#favorite-chips button').first().click();await current();
  });

  await check(`p${pass}:favorite-removal-survives-logo-failure-during-pointer`,async()=>{
    evidence.favoriteRemoval=await verifyFavoriteRemovalDuringLogoFailure({page,net,pass,engine,equal,truth,prefs,directories});
  });

  await check(`p${pass}:style-gallery-search-sport-filter-and-empty-recovery`,async()=>{
    await choose('nba','nfl-blades');
    await appView(page,'styles');
    if(await page.locator('#style-browser').isHidden())await page.locator('#style-browser-toggle').click();
    await page.locator('#all-styles').check();await page.locator('#favorite-styles-only').uncheck();
    await page.locator('#style-search').fill('Blades');
    equal(await page.locator('.style-card').count(),1);equal(await page.locator('.style-card').getAttribute('data-style-id'),'nfl-blades');
    await page.locator('#all-styles').uncheck();equal(await page.locator('.style-card').count(),1);
    await page.locator('#all-styles').check();await page.locator('#style-search').fill('zz-no-style-qa');equal(await page.locator('.style-card').count(),0);
    await page.locator('.style-gallery-empty button').click();equal(await page.locator('.style-card').count(),1);
    await page.locator('#style-browser-close').click();
  });

  await check(`p${pass}:retired-league-and-style-link-falls-back`,async()=>{
    const old=new URL('/?league=f1&style=f1-rounded-tower&game=f1:123',page.url());
    await page.goto(old.href);
    await waitBoard(page,'#scorebug-preview svg.scorebug','nfl','nfl-blades');
    equal(await page.locator('#league-select option').evaluateAll(nodes=>nodes.map(node=>node.value)),['nfl','nba','cfb']);
    equal((await prefs(page)).gameId,null);
  });

  await check(`p${pass}:custom-scorebug-create-save-export-import-and-reload`,async()=>{
    await choose('nfl','nfl-blades');await appView(page,'styles');
    await page.locator('#custom-design-name').fill('Night Shift');
    await page.locator('#custom-panel-mode').selectOption('custom');
    await page.locator('#custom-away-color').fill('#14304a');
    await page.locator('#custom-home-color').fill('#004c45');
    await page.locator('#custom-background-color').fill('#111820');
    await page.locator('#custom-accent-color').fill('#f4c95d');
    await page.locator('#custom-shape').selectOption('rounded');
    await page.locator('#custom-font').selectOption('mono');
    await page.locator('#custom-show-logos').uncheck();
    await page.locator('#custom-design-create').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('scorebug.custom-scorebugs.v1')||'{}').designs?.length===1);
    const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.custom-scorebugs.v1')));
    const original=stored.designs[0];
    equal([original.name,original.panelMode,original.homeColor,original.shape,original.font,original.showLogos],['Night Shift','custom','#004c45','rounded','mono',false]);
    const preview=page.locator('#custom-design-preview svg[data-custom-scorebug]');await preview.waitFor();
    truth(await preview.locator('.custom-team-mark').count()===2,'The preview replaces team logos with initials when logos are hidden');
    await appView(page,'watch');
    await waitBoard(page,'#scorebug-preview svg.scorebug','nfl','nfl-blades');
    const active=page.locator('#scorebug-preview svg[data-custom-scorebug]');await active.waitFor();
    truth((await active.locator('style').textContent()).includes('fill:#004c45!important'),'The saved home color is used in the live preview');
    await appView(page,'styles');
    const downloadPromise=page.waitForEvent('download');await page.locator('#custom-design-export').click();
    equal((await downloadPromise).suggestedFilename(),'night-shift.json','A saved design exports as a shareable JSON file');
    await page.locator('#custom-design-import').setInputFiles({name:'night-shift.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,design:original}))});
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('scorebug.custom-scorebugs.v1')||'{}').designs?.length===2);
    truth(await page.locator('#custom-design-select option').evaluateAll(options=>options.some(option=>option.textContent==='Night Shift')),'The imported design appears in the saved designs list');
    if(pass===1)await screenshot(page,'custom-scorebug-editor');
    await page.reload();await waitBoard(page,'#scorebug-preview svg.scorebug','nfl','nfl-blades');
    const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('scorebug.custom-scorebugs.v1')));
    equal(persisted.designs.length,2,'Both the original and imported design persist after reload');
    equal(persisted.designs.find(item=>item.id===persisted.activeId)?.name,'Night Shift','The active custom look is restored after reload');
    truth(await page.locator('#scorebug-preview svg[data-custom-scorebug]').count()===1,'The restored custom look is visible in Watch');
  });

  await check(`p${pass}:floating-snap-board-adds-four-games-and-refreshes-all-leagues`,async()=>{
    const slots=[
      {leagueId:'nfl',gameId:fixtureForLeague('nfl',{directories}).id},
      {leagueId:'nba',gameId:fixtureForLeague('nba',{directories}).id},
      {leagueId:'cfb',gameId:fixtureForLeague('cfb',{directories}).id},
      {leagueId:'nfl',gameId:fixtureForLeague('nfl',{directories,index:1,variant:'scheduled'}).id},
    ];
    await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({floatingGames:[]});});
    for(const slot of slots){
      await appView(page,'watch');await page.selectOption('#league-select',slot.leagueId);
      await waitBoard(page,'#scorebug-preview svg.scorebug',slot.leagueId,'nfl-blades');
      if(!await page.locator('#other-games').evaluate(node=>node.open))await page.locator('#other-games > summary').click();
      await page.selectOption('#game-select',slot.gameId);
      await page.waitForFunction(id=>document.querySelector('#scorebug-preview svg')?.dataset.gameId===id,slot.gameId);
      await page.locator('#floating-board-add').click();
      await page.waitForFunction(expected=>JSON.parse(localStorage.getItem('scorebug.preferences.v2')||'{}').floatingGames?.length===expected,slots.indexOf(slot)+1);
    }
    equal((await prefs(page)).floatingGames.map(slot=>[slot.leagueId,slot.gameId]),slots.map(slot=>[slot.leagueId,slot.gameId]));
    await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({floatingGames:[]});});
    const widget=await context.newPage();
    try{
      await widget.goto(new URL('/widget.html',page.url()).href);
      await widget.waitForFunction(()=>Boolean(document.querySelector('.widget-board > svg.scorebug')));
      await page.evaluate(async floatingGames=>{await(await import('/score-client.js')).updatePreferences({floatingGames});},slots);
      await widget.waitForFunction(count=>document.querySelectorAll('.floating-game-card svg.scorebug').length===count,slots.length);
      const rendered=await widget.locator('.floating-game-card svg.scorebug').evaluateAll(nodes=>nodes.map(svg=>({leagueId:svg.dataset.leagueId,gameId:svg.dataset.gameId,custom:Boolean(svg.dataset.customScorebug)})));
      equal(rendered.map(item=>[item.leagueId,item.gameId]),slots.map(slot=>[slot.leagueId,slot.gameId]));
      truth(rendered.every(item=>item.custom),'The saved custom design is applied in the floating board');
      await widget.setViewportSize({width:736,height:245});
      await widget.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      if(pass===1)await screenshot(widget,'floating-four-game-board');
      const bounds=await widget.locator('.floating-game-card svg.scorebug').evaluateAll(nodes=>nodes.map(node=>{const rect=node.getBoundingClientRect();return{x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height};}));
      equal(bounds.length,4);for(const rect of bounds)truth(rect.width>0&&rect.height>0&&rect.x>=0&&rect.right<=736&&rect.y>=0&&rect.bottom<=245,`Every saved game stays inside the snapped multi-game view: ${JSON.stringify(rect)}`);
      const before=new Map(['nfl','nba','cfb'].map(id=>[id,net.requests.filter(request=>request.kind==='scoreboard'&&request.leagueId===id).length]));
      await widget.locator('.widget-root').hover();await widget.getByRole('button',{name:'Refresh now'}).click();await widget.waitForTimeout(180);
      for(const leagueId of before.keys())truth(net.requests.filter(request=>request.kind==='scoreboard'&&request.leagueId===leagueId).length>before.get(leagueId),`Refresh checks the ${leagueId.toUpperCase()} floating feed`);
    }finally{await widget.close();}
    await page.evaluate(async()=>{await(await import('/score-client.js')).updatePreferences({floatingGames:[]});});
  });

  await check(`p${pass}:main-phone-layout-and-standby-entry`,async()=>{
    await choose('nba','nfl-blades');await appView(page,'settings');await page.locator('button[data-orientation="horizontal"]').click();await appView(page,'watch');await appView(page,'styles');
    for(const width of [320,390,768]){
      await page.setViewportSize({width,height:844});
      const geometry=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,main:document.querySelector('.app-shell').getBoundingClientRect().right}));
      truth(geometry.scroll<=width+1&&geometry.main<=width+1,`Main page must not overflow at ${width}px: ${JSON.stringify(geometry)}`);
      await appView(page,'watch');const button=page.locator('#standby-button');equal(await button.getAttribute('href'),'/standby.html');await appView(page,'styles');
      if(pass===1)await screenshot(page,`main-${width}`);evidence.mobileWidths.push(width);
    }
    await page.setViewportSize({width:1366,height:900});
    const standalone=await context.newPage();await standalone.goto(new URL('/standby.html',page.url()).href);
    await standalone.locator('#standby-grid').waitFor();equal(await standalone.locator('link[rel="manifest"]').getAttribute('href'),'/standby.webmanifest');
    const response=await standalone.request.get(new URL('/standby.webmanifest',page.url()).href);truth(response.ok(),'Home-screen manifest is served');truth(response.headers()['content-type'].includes('application/manifest+json'),'Manifest has its browser MIME type');
    await standalone.close();await choose();await current();
  });
  return evidence;
}
