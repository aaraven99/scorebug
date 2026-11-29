/** Searchable, keyboard-friendly picker that keeps the original select as state. */
const controls = new WeakMap();
const activeControls = new Set();
let outsidePointerInstalled = false;
const escape = (value) => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function entries(select) { return [...select.options].map(option => ({value:option.value,label:option.textContent.trim(),group:option.parentElement?.tagName==='OPTGROUP'?option.parentElement.label:'',logo:/^\/logos\/leagues\/[a-z0-9]+\.png$/.test(option.dataset.logo||'')?option.dataset.logo:''})); }
function updateList(control, query='') {
  const {select,listbox}=control, needle=query.trim().toLocaleLowerCase();
  const options=entries(select).filter(option=>!needle||`${option.label} ${option.group} ${option.value}`.toLocaleLowerCase().includes(needle));
  listbox.replaceChildren();
  for(const option of options.slice(0,300)){
    const button=document.createElement('button');button.type='button';button.setAttribute('role','option');button.className='searchable-option';button.dataset.value=option.value;button.setAttribute('aria-selected',String(option.value===select.value));
    const main=document.createElement('span');main.className='searchable-option-main';
    if(option.logo){const image=document.createElement('img');image.className='searchable-option-logo';image.src=option.logo;image.alt='';image.setAttribute('aria-hidden','true');image.addEventListener('error',()=>image.remove(),{once:true});main.append(image);}
    const label=document.createElement('span');label.textContent=option.label||'No selection';main.append(label);button.append(main);
    if(option.group){const group=document.createElement('small');group.textContent=option.group;button.append(group);}
    button.addEventListener('mousedown',event=>event.preventDefault());button.addEventListener('click',()=>choose(control,option.value));listbox.append(button);
  }
  if(!options.length){const empty=document.createElement('p');empty.className='searchable-empty';empty.textContent='No matches';listbox.append(empty);}
}
function open(control){control.wrap.dataset.open='true';control.input.setAttribute('aria-expanded','true');control.input.value='';updateList(control);}
function close(control,{restore=true}={}){control.wrap.dataset.open='false';control.input.setAttribute('aria-expanded','false');if(restore)sync(control.select);}
function sync(select){const control=controls.get(select);if(!control)return;control.input.value=select.selectedOptions[0]?.textContent.trim()||'';updateList(control,control.wrap.dataset.open==='true'?control.filter.value:'');}
function choose(control,value){const {select,input}=control;select.value=value;input.focus({preventScroll:true});close(control);select.dispatchEvent(new Event('change',{bubbles:true}));}
export function enhanceSearchableSelect(select){
  if(!select||controls.has(select))return;
  const wrap=document.createElement('div');wrap.className='searchable-select';wrap.dataset.open='false';
  const input=document.createElement('input');input.type='search';input.className='searchable-input';input.id=`${select.id}-search`;input.autocomplete='off';input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-haspopup','listbox');input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls',`${select.id}-options`);input.setAttribute('aria-label',select.getAttribute('aria-label')||select.labels?.[0]?.textContent.trim()||'Choose an option');input.placeholder='Type to search or choose…';
  const listbox=document.createElement('div');listbox.id=`${select.id}-options`;listbox.className='searchable-options';listbox.setAttribute('role','listbox');
  const filter=document.createElement('input');filter.type='hidden';wrap.append(input,listbox);select.insertAdjacentElement('afterend',wrap);select.classList.add('searchable-select-source');select.setAttribute('aria-hidden','true');select.tabIndex=-1;
  for(const label of select.labels||[])if(label.htmlFor===select.id)label.htmlFor=input.id;
  const control={select,wrap,input,listbox,filter};controls.set(select,control);
  activeControls.add(control);
  input.addEventListener('focus',()=>open(control));input.addEventListener('click',()=>{if(wrap.dataset.open!=='true')open(control);});
  input.addEventListener('input',()=>{filter.value=input.value;wrap.dataset.open='true';input.setAttribute('aria-expanded','true');updateList(control,input.value);});
  input.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();close(control);input.blur();return;}
    if(event.key==='ArrowDown'){event.preventDefault();listbox.querySelector('.searchable-option')?.focus();return;}
    if(event.key==='Enter'&&wrap.dataset.open==='true'){
      event.preventDefault();const matches=entries(select).filter(option=>`${option.label} ${option.group} ${option.value}`.toLocaleLowerCase().includes(input.value.trim().toLocaleLowerCase()));
      const exact=matches.find(option=>option.label.toLocaleLowerCase()===input.value.trim().toLocaleLowerCase()||option.value.toLocaleLowerCase()===input.value.trim().toLocaleLowerCase());
      if(exact)choose(control,exact.value);else listbox.querySelector('.searchable-option')?.click();
    }
  });
  listbox.addEventListener('keydown',event=>{const options=[...listbox.querySelectorAll('.searchable-option')],index=options.indexOf(document.activeElement);if(event.key==='ArrowDown'){event.preventDefault();options[Math.min(options.length-1,index+1)]?.focus();}else if(event.key==='ArrowUp'){event.preventDefault();if(index<=0){input.focus();close(control);}else options[index-1]?.focus();}else if(event.key==='Escape'){event.preventDefault();input.focus();close(control);}});
  select.addEventListener('change',()=>sync(select));control.optionObserver=new MutationObserver(()=>sync(select));control.optionObserver.observe(select,{childList:true,subtree:true,characterData:true});
  if(!outsidePointerInstalled){document.addEventListener('pointerdown',event=>{for(const item of activeControls){if(!item.wrap.isConnected){activeControls.delete(item);controls.delete(item.select);item.optionObserver.disconnect();}else if(!item.wrap.contains(event.target))close(item);}});outsidePointerInstalled=true;}
  sync(select);
}
export function enhanceSearchableSelects(root=document){root.querySelectorAll('select').forEach(enhanceSearchableSelect);}
export function observeSearchableSelects(root=document){
  enhanceSearchableSelects(root);
  const observer=new MutationObserver(records=>{for(const record of records){for(const node of record.removedNodes)if(node.nodeType===1){const removed=[...(node.matches?.('select.searchable-select-source')?[node]:[]),...node.querySelectorAll?.('select.searchable-select-source')||[]];for(const select of removed){const control=controls.get(select);if(control){activeControls.delete(control);controls.delete(select);control.optionObserver.disconnect();}}}for(const node of record.addedNodes)if(node.nodeType===1){if(node.matches?.('select'))enhanceSearchableSelect(node);enhanceSearchableSelects(node);}}});
  observer.observe(root===document?document.body:root,{childList:true,subtree:true});return()=>observer.disconnect();
}
export function syncSearchableSelects(root=document){root.querySelectorAll('select.searchable-select-source').forEach(sync);}
