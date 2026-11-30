#!/usr/bin/env node
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args=process.argv.slice(2),option=(name,fallback)=>{const at=args.indexOf(`--${name}`);return at<0?fallback:args[at+1];};
const pdf=resolve(option('reference-pdf',''));
if(!option('reference-pdf',''))throw new Error('Provide the user-supplied Atlas with --reference-pdf <file>.');
const repo=resolve(option('repo',process.cwd())),out=resolve(option('output','test-results/scorebug-visual-audit'));
const {createScorebugServer}=await import(pathToFileURL(join(repo,'server.mjs')));
const {SCOREBUG_STYLES}=await import(pathToFileURL(join(repo,'public/scorebug-styles.js')));
const {LEAGUES}=await import(pathToFileURL(join(repo,'public/sports.js')));
const {fixtureForLeague,loadAuditedDirectories}=await import(pathToFileURL(join(repo,'tests/qa/fixtures.mjs')));
const referenceMeasurements=JSON.parse(await readFile(new URL('../docs/atlas-measurements.json',import.meta.url),'utf8'));
function referenceLeague(style){
  const id=style.id;
  if(id.startsWith('nfl-'))return 'nfl';
  if(id.startsWith('cfb-'))return 'cfb';
  if(id.startsWith('nba-'))return 'nba';
  if(id.startsWith('cbb-'))return 'cbb';
  if(id.startsWith('mlb-'))return 'mlb';
  if(id.startsWith('nhl-'))return 'nhl';
  if(id.startsWith('soccer-world-cup'))return 'worldcup';
  if(id.startsWith('soccer-mls'))return 'mls';
  if(id.startsWith('soccer-champions'))return 'ucl';
  if(id.startsWith('soccer-laliga'))return 'laliga';
  if(id.startsWith('soccer-'))return 'epl';
  if(id.startsWith('f1-'))return 'f1';
  if(id.startsWith('indycar-'))return 'indycar';
  if(id.startsWith('nascar-'))return 'nascar';
  if(id.startsWith('tennis-'))return 'atp';
  if(id.startsWith('rugby-nrl'))return 'nrl';
  if(id.startsWith('rugby-super-rugby'))return 'superrugby';
  if(id.startsWith('rugby-'))return 'nrl';
  if(id.startsWith('golf-'))return 'pga';
  if(id.startsWith('volleyball-'))return 'ncaavb';
  return LEAGUES.find(item=>item.sport===style.sport)?.id||LEAGUES[0].id;
}
function fixtureForStyle(style,leagueId,directories){
  if(style.sport==='cricket')return {
    id:`cricket:audit-${style.id}`,leagueId:'cricket-sample',sport:'cricket',kind:'match',state:'in',phase:'live',
    name:'Atlas audit fixture',status:'Deterministic visual fixture',startTime:'2026-11-27T19:00:00Z',period:1,
    situation:{overs:'18.4',target:194,battingTeamId:'cricket:away',bowlingTeamId:'cricket:home'},
    away:{id:'cricket:away',name:'Away XI',abbreviation:'AWY',color:'#168fc6',score:162,scoreDisplay:'162/4',overs:'18.4'},
    home:{id:'cricket:home',name:'Home XI',abbreviation:'HOM',color:'#822b4a',score:0,scoreDisplay:'Yet to bat'},
  };
  return fixtureForLeague(leagueId,{directories});
}
const temp=await mkdtemp(join(tmpdir(),'scorebug-atlas-'));
await rm(out,{recursive:true,force:true});await mkdir(join(out,'styles'),{recursive:true});
try{
  execFileSync('pdfimages',['-j','-f','3','-l','38',pdf,join(temp,'reference')],{stdio:'ignore'});
  const count=Number(execFileSync('find',[temp,'-maxdepth','1','-type','f','-name','reference-*.jpg','-print'],{encoding:'utf8'}).trim().split('\n').filter(Boolean).length);
  if(count!==84)throw new Error(`Expected 84 embedded Atlas references on pages 3–38; found ${count}.`);
  const directories=await loadAuditedDirectories(),server=createScorebugServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1000,height:460},deviceScaleFactor:1});
  const page=await context.newPage();
  await page.route('**/__visual_audit__/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('render.mjs'))return route.fulfill({contentType:'text/javascript',body:await readFile(join(process.cwd(),'tests/qa/visual-audit-browser.mjs'),'utf8')});
    return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/scorebug.css"><style>html,body{margin:0;background:#101512;min-height:100%;display:grid;place-items:center}#audit-root{width:max-content;max-width:100%;padding:16px}svg.scorebug{display:block;width:100%;height:auto;overflow:visible}</style><main id="audit-root"></main><script type="module" src="/__visual_audit__/render.mjs"></script>'});
  });
  await page.goto(`${base}/__visual_audit__/`);await page.waitForFunction(()=>Boolean(window.ScorebugAudit));
  const records=[];
  for(const style of SCOREBUG_STYLES){
    const directory=join(out,'styles',style.id);await mkdir(directory,{recursive:true});
    const league=LEAGUES.find(item=>item.id===referenceLeague(style))||LEAGUES.find(item=>item.sport===style.sport)||LEAGUES[0];
    const game=fixtureForStyle(style,league.id,directories);
    const renders=[];
    for(const orientation of ['horizontal','vertical']){
      const result=await page.evaluate(options=>window.ScorebugAudit.render(options),{game,styleId:style.id,orientation});
      const name=orientation==='horizontal'?'after.png':'after-vertical.png';
      await page.locator('#audit-scorebug').screenshot({path:join(directory,name),animations:'disabled',omitBackground:true});
      renders.push({
        orientation,
        viewBox:result.viewBox,
        png:name,
        // These are direct measurements of the current SVG. Reference panel
        // bounds stay unassigned until each PDF crop is traced by a reviewer.
        measuredGeometry:{panels:result.panels,text:result.text},
      });
    }
    let reference=null;
    if(style.referenceNumber!=null){
      const ref=join(temp,`reference-${String(style.referenceNumber-1).padStart(3,'0')}.jpg`);
      const target=join(directory,'reference.png');
      await new Promise((resolve,reject)=>{try{execFileSync('convert',[ref,target]);resolve();}catch(error){reject(error);}});
      const [width,height]=execFileSync('identify',['-format','%w %h',ref],{encoding:'utf8'}).split(/\s+/).map(Number);
      const box=renders[0].viewBox,aspectRatio=width/height,currentAspectRatio=box[2]/box[3];
      const referencePanel=join(directory,'reference-normalized.png'),currentPanel=join(directory,'after-normalized.png');
      const measured=referenceMeasurements[style.id];
      if(measured && (measured.referenceNumber!==style.referenceNumber || measured.imageSize[0]!==width || measured.imageSize[1]!==height))throw new Error(`Reference dimensions do not match recorded measurement for ${style.id}`);
      const referenceSource=measured?join(directory,'reference-crop.png'):ref;
      if(measured){const [x,y,w,h]=measured.bounds;execFileSync('convert',[ref,'-crop',`${w}x${h}+${x}+${y}`,'+repage',referenceSource]);}
      const panels=renders[0].measuredGeometry.panels.map(panel=>panel.normalizedBounds).filter(box=>box.width>0&&box.height>0);
      let currentSource=join(directory,'after.png');
      if(measured&&panels.length){
        const [sw,sh]=execFileSync('identify',['-format','%w %h',currentSource],{encoding:'utf8'}).split(/\s+/).map(Number);
        const left=Math.max(0,Math.floor(Math.min(...panels.map(b=>b.x))*sw)),top=Math.max(0,Math.floor(Math.min(...panels.map(b=>b.y))*sh));
        const right=Math.min(sw,Math.ceil(Math.max(...panels.map(b=>b.x+b.width))*sw)),bottom=Math.min(sh,Math.ceil(Math.max(...panels.map(b=>b.y+b.height))*sh));
        const crop=join(directory,'after-artwork.png');execFileSync('convert',[currentSource,'-crop',`${right-left}x${bottom-top}+${left}+${top}`,'+repage',crop]);currentSource=crop;
      }
      execFileSync('convert',[referenceSource,'-thumbnail','900x400','-background','#101512','-gravity','center','-extent','900x400',referencePanel]);
      execFileSync('convert',[currentSource,'-thumbnail','900x400','-background','#101512','-gravity','center','-extent','900x400',currentPanel]);
      execFileSync('convert',[referencePanel,currentPanel,'+append',join(directory,'side-by-side.png')]);
      execFileSync('composite',['-blend','50x50',referencePanel,currentPanel,join(directory,'overlay.png')]);
      execFileSync('composite',['-compose','difference',referencePanel,currentPanel,join(directory,'difference.png')]);
      reference={referenceNumber:style.referenceNumber,page:style.referencePage,sourceImage:basename(ref),pixels:{width,height},aspectRatio:Number(aspectRatio.toFixed(4)),artworkBounds:measured?.bounds||null,panelMeasurements:measured?.panels||null,confidence:measured?.confidence||'Artwork bounds have not been traced.',comparison:measured?'Artwork crops aligned by their bounding boxes; differing game content remains in both images.':'Full source image; footage remains and comparison is not geometrically aligned.'};
      await rm(referencePanel);await rm(currentPanel);
    }
    const record={styleId:style.id,name:style.name,sport:style.sport,referenceLeagueId:style.sport==='cricket'?null:league.id,fixtureType:style.sport==='cricket'?'deterministic cricket sample':'league-scoped QA fixture',era:style.era,networkReference:style.network,renderer:{family:style.family,variant:style.variant,fontFamily:style.family==='blades'?'Scorebug Tomorrow':({corner:'Scorebug Inter',banner:'Scorebug Roboto Condensed',pods:'Scorebug Condensed',columns:'Scorebug Oswald',minimal:'Scorebug Inter',diamond:'Scorebug Oswald',timing:'Scorebug Roboto Mono',sets:'Scorebug Roboto Mono',cricket:'Scorebug Roboto Condensed'}[style.family]||'fallback')},reference,renders,similarity:{before:null,after:null,status:'Pending manual comparison; scores are intentionally unassigned.'},artifactDirectory:`styles/${style.id}`};
    await writeFile(join(directory,'measurements.json'),JSON.stringify(record,null,2));records.push(record);
  }
  const referenceStyles=records.filter(item=>item.reference),unreferenced=records.filter(item=>!item.reference);
  const report={referenceDocument:basename(pdf),referenceCount:referenceStyles.length,unreferencedFanDesigns:unreferenced.map(item=>item.styleId),f1TVReferenceNumber:67,counts:{referenceStyles:referenceStyles.length,currentStyles:records.length,verticalRenders:records.length,horizontalRenders:records.length,manualReviews:0},comparisonMethod:'Measured references use separately cropped artwork bounds. Unmeasured comparisons retain footage and are not aligned. Different broadcast scores and footage prevent a defensible automated similarity score.',styles:records};
  await writeFile(join(out,'audit.json'),JSON.stringify(report,null,2));
  const rows=records.map(item=>`| ${item.styleId} | ${item.reference?`p. ${item.reference.page} · #${item.reference.referenceNumber}`:'Fan original'} | ${item.renderer.family} · ${item.renderer.variant} | ${item.reference?item.reference.aspectRatio:'—'} | ${item.similarity.status} |`).join('\n');
  await writeFile(join(out,'audit.md'),`# Scorebug visual audit\n\nSource: ${basename(pdf)}. ${referenceStyles.length} Atlas scorebug references are compared with ${records.length} selectable styles. Atlas reference 67 is F1 TV Multiview and is intentionally excluded as an interface, not a scorebug. The user-requested Pitwall fan style has no historical image reference.\n\nEmbedded image aspect ratios are raw image measurements. Only references with recorded artwork bounds have cropped and aligned comparisons; all others still include footage. The after images show the checkout specified with --repo. No before images are generated by this command. Similarity ratings remain pending.\n\n| Style | Reference | Renderer | Raw crop ratio | Visual review |\n|---|---|---|---:|---|\n${rows}\n`);
  await context.close();await browser.close();await new Promise(resolve=>server.close(resolve));
  console.log(`Generated ${records.length} style records, ${referenceStyles.length} Atlas comparisons, and ${records.length*2} browser renders in ${out}. Similarity scores remain blank until reviewed.`);
}finally{await rm(temp,{recursive:true,force:true});}
