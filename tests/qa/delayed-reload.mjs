const appView=async(page,view)=>{await page.locator(`[data-app-view="${view}"]`).click();await page.waitForFunction(value=>document.querySelector(`[data-app-panel="${value}"]`)?.hidden===false&&document.querySelector(`[data-app-view="${value}"]`)?.getAttribute('aria-selected')==='true',view);};

/** A reload can already be in flight while the outgoing page keeps receiving
 * selections from another window. Exercise that interval with real controls. */
export async function runDelayedReloadFlow({page,context,baseURL,pass,engine,check,equal,truth,prefs,waitBoard}) {
  const evidence={engine,pass,outgoingWrites:[]};
  await check(`p${pass}:delayed-reload-keeps-latest-shared-selection-and-explicit-links`,async()=>{
    let center,releaseResponse,reloadOutcome,holdDocument;
    const observedWrites=[],observers=new Set();
    const origin=new URL(baseURL).origin,style='nfl-blades',initialGame='nba:qa1',finalGame='nba:qa2';
    const documentURL=url=>url.origin===origin&&url.pathname==='/game.html';
    try{
      await page.goto(baseURL);
      await waitBoard(page,'#scorebug-preview svg.scorebug','nfl');
      await page.selectOption('#league-select','nba');
      await waitBoard(page,'#scorebug-preview svg.scorebug','nba',style);
      if(!await page.locator('#other-games').evaluate(node=>node.open))await page.locator('#other-games summary').click();
      await page.selectOption('#game-select',initialGame);

      const opened=context.waitForEvent('page');await page.locator('#game-center-button').click();center=await opened;
      await center.waitForLoadState('domcontentloaded');await waitBoard(center,'#center-scorebug svg','nba',style);
      await center.waitForFunction(game=>new URL(location.href).searchParams.get('game')===game,initialGame,{timeout:8000});
      const outgoingDocument=`delayed-reload-${engine}-${pass}`;
      await center.exposeBinding('__qaDelayedReloadWrite',(_source,value)=>{
        observedWrites.push(value);for(const observer of [...observers])observer(value);
      });
      await center.evaluate(value=>{
        window.__qaDelayedReloadDocument=value;
        const replace=history.replaceState;
        history.replaceState=function(...args){
          const result=replace.apply(this,args);
          // Chromium may defer external evaluate calls until navigation commits.
          // Observe the outgoing document from its own actual history updates.
          queueMicrotask(()=>{
            const state={at:Date.now(),href:location.href,documentId:window.__qaDelayedReloadDocument,gameId:document.querySelector('#center-scorebug svg')?.dataset.gameId,savedGame:JSON.parse(localStorage.getItem('scorebug.preferences.v2')).gameId};
            window.__qaDelayedReloadWrite(state).catch(()=>{});
          });
          return result;
        };
      },outgoingDocument);
      const waitForWrite=game=>new Promise((resolve,reject)=>{
        let timer;
        const observe=value=>{
          if(value.documentId!==outgoingDocument||new URL(value.href).searchParams.get('game')!==game||value.gameId!==game||value.savedGame!==game)return;
          clearTimeout(timer);observers.delete(observe);resolve(value);
        };
        timer=setTimeout(()=>{observers.delete(observe);reject(Error(`No outgoing history write for ${game}: ${JSON.stringify(observedWrites)}`));},8000);
        observers.add(observe);
      });

      const responseGate=new Promise(resolve=>releaseResponse=resolve);
      holdDocument=async route=>{
        evidence.heldRequests=(evidence.heldRequests||0)+1;
        evidence.requestURL=route.request().url();evidence.requestedAt=Date.now();
        await responseGate;await route.continue();
      };
      await center.route(documentURL,holdDocument);
      const requested=center.waitForRequest(request=>request.isNavigationRequest()&&request.frame()===center.mainFrame()&&documentURL(new URL(request.url())),{timeout:8000});
      // Keep the normal page.reload wrapper so the strict navigation/error
      // ledger observes the real request, history writes and eventual commit.
      reloadOutcome=center.reload({waitUntil:'domcontentloaded',timeout:8000}).then(()=>({}),error=>({error}));
      const request=await requested;
      equal(new URL(request.url()).searchParams.get('game'),initialGame,'The reload has requested the older game before subsequent choices');

      for(const game of [finalGame,initialGame,finalGame]){
        const write=waitForWrite(game);
        await page.selectOption('#game-select',game);
        const observed=await write;
        equal([observed.documentId,observed.gameId,observed.savedGame],[outgoingDocument,game,game],'Each URL write belongs to the outgoing document and its newest saved selection');
        evidence.outgoingWrites.push(observed);
      }
      equal(evidence.outgoingWrites.length,3,'More than one outgoing URL update occurs after the reload request');
      equal(evidence.heldRequests,1,'The original Game Center document response remains held throughout the choices');
      evidence.releasedAt=Date.now();releaseResponse();
      const completion=await reloadOutcome;if(completion.error)throw completion.error;
      await center.unroute(documentURL,holdDocument);holdDocument=null;
      await center.waitForFunction(()=>document.querySelector('#center-scorebug svg'),null,{timeout:8000});
      evidence.reloaded=await center.evaluate(()=>({href:location.href,navigationType:performance.getEntriesByType('navigation')[0]?.type,saved:JSON.parse(localStorage.getItem('scorebug.preferences.v2')),sameOutgoingDocument:Boolean(window.__qaDelayedReloadDocument),svgStyle:document.querySelector('#center-scorebug svg')?.dataset.styleId}));
      await waitBoard(center,'#center-scorebug svg','nba',style);
      await waitBoard(page,'#scorebug-preview svg.scorebug','nba',style);
      const reloaded=await prefs(center),shared=await prefs(page);
      for(const [label,value]of [['reloaded Game Center',reloaded],['main window',shared]])equal([value.leagueId,value.styleId,value.racingRows,value.gameId,value.date],['nba',style,6,finalGame,null],`${label} keeps the latest shared context after the delayed reload`);
      equal(evidence.reloaded.navigationType,'reload');equal(evidence.reloaded.sameOutgoingDocument,false,'The assertion inspects the replacement document');
      equal([evidence.reloaded.saved.styleId,evidence.reloaded.saved.gameId],[style,finalGame]);

      // Reuse this same tab, including its session storage. A fresh link must
      // override the old owned-intent marker rather than inherit its choices.
      const explicit=new URL('/game.html',baseURL);
      for(const [key,value]of Object.entries({league:'nba',style:'nba-nbc-pods',rows:'6',game:initialGame,date:''}))explicit.searchParams.set(key,value);
      await center.goto(explicit.href);await waitBoard(center,'#center-scorebug svg','nba',style);
      await waitBoard(page,'#scorebug-preview svg.scorebug','nba',style);
      const linked=await prefs(center);
      equal([linked.leagueId,linked.styleId,linked.racingRows,linked.gameId,linked.date],['nba',style,6,initialGame,null],'A fresh explicit share link wins in the same tab');
      equal((await prefs(page)).gameId,initialGame,'The explicit selection synchronizes back to the main window');
      evidence.explicit=await center.evaluate(()=>({href:location.href,navigationType:performance.getEntriesByType('navigation')[0]?.type,saved:JSON.parse(localStorage.getItem('scorebug.preferences.v2'))}));
      equal(evidence.explicit.navigationType,'navigate');
      equal([evidence.explicit.saved.styleId,evidence.explicit.saved.racingRows],[style,6]);
    }finally{
      releaseResponse?.();if(reloadOutcome)await reloadOutcome;
      if(center&&!center.isClosed()){if(holdDocument)await center.unroute(documentURL,holdDocument);await center.close();}
    }
  });
  return evidence;
}
