import { renderScorebug } from '/scorebug.js';

const root=document.getElementById('audit-root');
window.ScorebugAudit={
  async render({game,styleId,orientation='horizontal'}){
    root.replaceChildren();
    const host=document.createElement('div');
    host.id='audit-scorebug';
    host.style.width=orientation==='vertical'?'160px':'720px';
    host.innerHTML=renderScorebug(game,{styleId,orientation,interactive:false,racingRows:6,idPrefix:`audit-${styleId}-${orientation}`});
    root.append(host);
    await document.fonts.ready;
    await Promise.race([Promise.all([...host.querySelectorAll('image')].map(image=>{const url=image.getAttribute('href');return new Promise(resolve=>{const probe=new Image();probe.onload=()=>resolve(true);probe.onerror=()=>resolve(false);probe.src=url;});})),new Promise(resolve=>setTimeout(resolve,800))]);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const svg=host.querySelector('svg.scorebug'),viewBox=svg.getAttribute('viewBox').split(/\s+/).map(Number),[vx,vy,vw,vh]=viewBox;
    const normalized=node=>{const box=node.getBBox();return{x:Number(((box.x-vx)/vw).toFixed(5)),y:Number(((box.y-vy)/vh).toFixed(5)),width:Number((box.width/vw).toFixed(5)),height:Number((box.height/vh).toFixed(5))};};
    return {viewBox,styleId,orientation,panels:[...svg.querySelectorAll('.bug-team-panel,.bug-situation-panel')].map(node=>({className:node.getAttribute('class'),side:node.closest('[data-team-side]')?.dataset.teamSide||null,path:node.getAttribute('d'),fill:getComputedStyle(node).fill,stroke:getComputedStyle(node).stroke,normalizedBounds:normalized(node)})),text:[...svg.querySelectorAll('text')].filter(node=>node.textContent.trim()).map(node=>({className:node.getAttribute('class')||'',text:node.textContent.trim(),x:Number(node.getAttribute('x')),y:Number(node.getAttribute('y')),fontFamily:getComputedStyle(node).fontFamily,fontSize:getComputedStyle(node).fontSize,fontWeight:getComputedStyle(node).fontWeight,fontStyle:getComputedStyle(node).fontStyle,letterSpacing:getComputedStyle(node).letterSpacing,normalizedBounds:normalized(node)}))};
  }
};
