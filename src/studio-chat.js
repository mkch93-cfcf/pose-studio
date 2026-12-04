import {listModels,runChat} from './chat-provider.js';
import './studio-chat.css';

const referenceTypes=['image/jpeg','image/png','image/webp','image/avif'];
async function prepareReference(file){
  if(!referenceTypes.includes(file.type))throw Error('Choose a PNG, JPEG, WebP, or AVIF image.');
  const src=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=src;
    await img.decode();
    const scale=Math.min(1,1536/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.9);
  }catch{
    throw Error('Could not read '+file.name+'. Try another image.');
  }finally{URL.revokeObjectURL(src);}
}

const toolLabels={inspect_scene:'Read scene',list_library:'Read library',inspect_joints:'Read joints',
  inspect_viewport:'Captured viewport',recall_chat:'Read earlier chat',inspect_marker:'Read reference marker',
  add_asset:'Added asset',place_asset:'Placed asset',apply_pose:'Applied pose',stage_figure:'Staged mannequin',place_limb:'Posed limb',
  rotate_joint:'Rotated joint',set_location:'Changed location',frame_shot:'Framed shot',inspect_timeline:'Read timeline',
  seek_timeline:'Moved playhead',insert_animation:'Inserted animation',create_animation:'Created animation',set_keyframe:'Set keyframe',
  move_keyframe:'Moved keyframe',delete_keyframe:'Deleted keyframe',set_work_area:'Set work area'};

export function mountStudioChat(main,tools){
  const open=document.createElement('button'), panel=document.createElement('section');
  open.id='chat-open';open.textContent='AI chat';open.setAttribute('aria-controls','studio-chat');
  open.setAttribute('aria-expanded','false');
  panel.id='studio-chat';panel.hidden=true;panel.setAttribute('aria-label','Studio AI chat');
  panel.innerHTML=`<header><strong>Studio chat</strong><button data-id="clear">Clear chat</button><button data-id="close" aria-label="Close chat">Close</button></header>
    <details open><summary>Connection</summary><fieldset>
      <label>Provider<select data-id="provider"><option value="openrouter">OpenRouter</option><option value="ollama">Ollama (local)</option></select></label>
      <label data-id="keyRow">OpenRouter API key<input data-id="key" type="password" autocomplete="off" spellcheck="false"></label>
      <div data-id="keyActions">
        <button type="button" data-id="saveKey" disabled>Save key in this browser</button>
        <button type="button" data-id="forgetKey" hidden>Forget saved key</button>
        <p data-id="keyStatus" aria-live="polite"></p>
      </div>
      <label data-id="portRow" hidden>Local Ollama port<input data-id="port" type="number" min="1" max="65535" value="11434"></label>
      <label>Model ID<input data-id="model" list="studio-chat-models" autocomplete="off" spellcheck="false" placeholder="Enter a model ID"></label>
      <datalist id="studio-chat-models"></datalist><button data-id="models">Load models</button>
      <p data-id="privacy"></p></fieldset></details>
    <div class="chat-log" role="log" aria-label="Conversation"></div>
    <form><label for="studio-prompt">Scene instruction</label><textarea id="studio-prompt" maxlength="6000" rows="2" placeholder="Add a chair beside the selected mannequin."></textarea>
      <input data-id="files" type="file" accept="${referenceTypes.join(',')}" multiple hidden>
      <button data-id="attach" type="button">Attach images…</button>
      <div data-id="previews" class="chat-references"></div>
      <div class="chat-footer"><span role="status"></span><button data-id="resume" type="button" hidden>Continue</button><button data-id="stop" type="button" hidden>Stop</button><button data-id="send">Send</button></div>
    </form>`;
  main.append(open,panel);
  const el=Object.fromEntries([...panel.querySelectorAll('[data-id]')].map(e=>[e.dataset.id,e]));
  const log=panel.querySelector('.chat-log'), status=panel.querySelector('[role=status]');
  const input=panel.querySelector('textarea'), settings=panel.querySelector('details');
  const choices=panel.querySelector('datalist'),form=panel.querySelector('form');
  let history=[],pending=null,draftImages=[];
  function thumbnails(container,refs,editable=false){
    container.replaceChildren();
    for(const ref of refs){
      const tile=document.createElement('span');
      if(ref.url){
        const img=new Image();img.src=ref.url;img.alt=ref.name;img.title=ref.name;
        tile.append(img);
      }else tile.append(document.createTextNode('Loading…'));
      if(editable){
        const remove=document.createElement('button');remove.type='button';remove.textContent='×';
        remove.setAttribute('aria-label','Remove '+ref.name);
        remove.onclick=()=>{draftImages=draftImages.filter(r=>r!==ref);refreshDraft();};
        tile.append(remove);
      }
      container.append(tile);
    }
  }
  function refreshDraft(){
    thumbnails(el.previews,draftImages,true);
    el.send.disabled=!!pending || draftImages.some(ref=>!ref.url);
    el.attach.disabled=!!pending || draftImages.length===4;
  }
  async function attach(files){
    if(pending)return;
    const batch=files.slice(0,4-draftImages.length);
    status.textContent=batch.length<files.length?'Attach up to four images per message.':'';
    const refs=batch.map(file=>({name:file.name || 'Pasted image',url:''}));
    draftImages.push(...refs);refreshDraft();
    for(const [i,ref] of refs.entries()){
      if(!draftImages.includes(ref))continue;
      try{ref.url=await prepareReference(batch[i]);}
      catch(error){
        if(draftImages.includes(ref)){
          status.textContent=error.message;
          draftImages=draftImages.filter(r=>r!==ref);
        }
      }
      refreshDraft();
    }
  }
  el.attach.onclick=()=>el.files.click();
  el.files.onchange=()=>{
    const files=Array.from(el.files.files);el.files.value='';attach(files);
  };
  input.onpaste=e=>{
    const files=Array.from(e.clipboardData?.files??[]);
    if(files.length){e.preventDefault();attach(files);}
  };
  const models={openrouter:'',ollama:''};
  const keySlot='pose-studio.openrouter-api-key';
  let savedKey='';
  function keyControls(){
    const value=el.key.value.trim();
    el.saveKey.disabled=!value || value===savedKey;
    el.forgetKey.hidden=!savedKey;
    el.keyStatus.textContent=savedKey
      ? (value===savedKey?'Key saved in this browser.':'The previously saved key will be used after reload.')
      : 'Save only in a browser profile you trust.';
  }
  function loadKey(){
    try{
      const value=localStorage.getItem(keySlot) || '';
      if(el.key.value.trim()===savedKey)el.key.value=value;
      savedKey=value;
      keyControls();
    }catch{
      keyControls();
      el.keyStatus.textContent='Browser storage is unavailable. You can still enter a key for this tab.';
    }
  }
  loadKey();
  window.addEventListener('storage',event=>{
    if(event.key===keySlot || event.key===null)loadKey();
  });
  el.key.oninput=keyControls;
  el.saveKey.onclick=()=>{
    const value=el.key.value.trim();
    if(!value)return;
    try{
      localStorage.setItem(keySlot,value);
      savedKey=el.key.value=value;
      keyControls();
    }catch{
      el.keyStatus.textContent='Could not save this key in browser storage. You can use it in this tab.';
    }
  };
  el.forgetKey.onclick=()=>{
    try{
      localStorage.removeItem(keySlot);
      savedKey=el.key.value='';
      keyControls();
      el.keyStatus.textContent='Saved key removed from this browser.';
      el.key.focus();
    }catch{
      el.keyStatus.textContent='Could not remove the saved key. Check browser storage permissions.';
    }
  };
  function setOpen(visible){
    panel.hidden=!visible;open.hidden=visible;open.setAttribute('aria-expanded',String(visible));
    (visible?(el.model.value?input:el.provider):open).focus();
  }
  open.onclick=()=>setOpen(true);el.close.onclick=()=>setOpen(false);
  panel.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();setOpen(false);}
    if(e.target===input && e.key==='Enter' && !e.shiftKey && !e.isComposing){
      e.preventDefault();if(!pending)form.requestSubmit();
    }
  };
  function clear(){
    history=[];draftImages=[];refreshDraft();log.replaceChildren();status.textContent='';
  }
  el.clear.onclick=clear;
  function connection(){
    const local=el.provider.value==='ollama';
    el.keyRow.hidden=el.keyActions.hidden=local;el.portRow.hidden=!local;
    el.privacy.textContent='Messages, reference images, scene data and requested viewport images go to '+(local?'your local Ollama server.':'OpenRouter.');
    el.model.value=models[el.provider.value];choices.replaceChildren();clear();
  }
  el.provider.onchange=connection;connection();
  el.model.oninput=()=>{models[el.provider.value]=el.model.value;};
  el.port.onchange=()=>{choices.replaceChildren();clear();};
  const config=()=>({provider:el.provider.value,key:el.provider.value==='openrouter'?el.key.value.trim():'',
    model:el.model.value.trim(),port:el.port.value});
  function busy(controller){
    pending=controller;
    panel.querySelector('fieldset').disabled=el.clear.disabled=!!controller;
    refreshDraft();
    el.stop.hidden=!controller;
  }
  el.stop.onclick=()=>pending?.abort();
  function pauseTurn({calls,nextTool},signal){
    signal.throwIfAborted();
    status.textContent='Paused after '+calls+' tool calls. Continue to run '+nextTool+'.';
    el.resume.hidden=false;
    return new Promise((resolve,reject)=>{
      function finish(){
        el.resume.hidden=true;
        el.resume.onclick=null;
        signal.removeEventListener('abort',finish);
        if(signal.aborted)reject(signal.reason);
        else{status.textContent='Working…';resolve();}
      }
      el.resume.onclick=finish;
      signal.addEventListener('abort',finish,{once:true});
    });
  }
  el.models.onclick=async()=>{
    const controller=new AbortController();busy(controller);status.textContent='Loading models…';
    try{
      const ids=await listModels(config(),controller.signal);
      controller.signal.throwIfAborted();
      choices.replaceChildren(...ids.map(id=>new Option(id,id)));
      status.textContent=ids.length?'Choose a model in the Model ID field.':'No models found. Install or choose a tool-capable model.';
      if(ids.length===1 && !el.model.value)models[el.provider.value]=el.model.value=ids[0];
    }catch(e){status.textContent=controller.signal.aborted?'Stopped.':e.message;}
    finally{busy(null);if(!panel.hidden)el.model.focus();}
  };
  function line(label,body,className,refs=[]){
    const entry=document.createElement('div'),title=document.createElement('strong');
    title.textContent=label;entry.className='chat-entry '+className;entry.append(title,document.createTextNode(body));
    if(refs.length){
      const strip=document.createElement('div');strip.className='chat-references';
      thumbnails(strip,refs);entry.append(strip);
    }
    log.append(entry);log.scrollTop=log.scrollHeight;
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const typed=input.value.trim(),cfg=config();
    if(pending || draftImages.some(ref=>!ref.url) || (!typed && !draftImages.length))return;
    const prompt=typed || 'Describe the attached reference images.';
    if(!cfg.model || (cfg.provider==='openrouter' && !cfg.key)){
      settings.open=true;status.textContent='Complete the connection settings first.';
      (cfg.provider==='openrouter' && !cfg.key?el.key:el.model).focus();return;
    }
    const controller=new AbortController(),edits=[],references=draftImages;
    draftImages=[];busy(controller);settings.open=false;input.value='';line('You',typed,'user',references);status.textContent='Working…';
    let answer='';
    try{
      answer=await runChat(cfg,history,prompt,tools,(name,result)=>{
        if(!result.ok){line('Tool issue',result.error,'activity');return;}
        const v=result.value,label=toolLabels[name];
        const detail=[v.kind,v.id && '#'+v.id,v.preset,v.limb,v.joint,v.degrees && v.degrees.join(', ')+'°',name==='set_location' && v.location,
          name==='inspect_marker' && v.name,v.position && '('+v.position.map(n=>Number(n.toFixed(4))).join(', ')+') m',v.track,v.view && typeof v.view==='string' && v.view+' view',
          v.frame!==undefined && 'frame '+v.frame,name==='create_animation' && v.keyCount+' keys',
          v.workArea && 'range ['+v.workArea.join(', ')+')'].filter(Boolean).join(' · ');
        line(label,detail,'activity');
        if(!['inspect_scene','list_library','inspect_joints','inspect_timeline','seek_timeline','inspect_viewport','recall_chat','inspect_marker'].includes(name))edits.push(label+' '+detail);
      },controller.signal,progress=>pauseTurn(progress,controller.signal),references);
      line('Studio',answer,'assistant');
      status.textContent=edits.length?(edits.length===1?'1 scene edit':edits.length+' scene edits')+' · Undo available':'Text reply · 0 scene edits';
    }catch(error){
      status.textContent=controller.signal.aborted?'Stopped.':error.message;
      if(!edits.length){draftImages=references;if(!input.value)input.value=typed;}
    }finally{
      if(answer || edits.length){
        history.push({role:'user',content:prompt,references},{role:'assistant',content:[...edits,answer].filter(Boolean).join('\n')});
      }
      busy(null);if(!panel.hidden)input.focus();
    }
  };
}
