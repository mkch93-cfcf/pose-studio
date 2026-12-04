import {cameraFrame,captureJpg,compositionJpgName,defaultRatio,focalLengths,fovForLens,lensForFov,ratios} from './camera-frame.js';
import {assetTrack,cameraView,defaultDuration,encodeMovie,fps,hasTrack,insertMotionKeys,sampleTracks,setView} from './animation.js';
import {assetNames} from './furniture.js';
import {bakeMotion,motionPresets} from './motion-presets.js';

export function createTimeline({main,camera,orbit,editor,editorOrbit,renderer,state,apply,render,record,download,onFinish,inventory,selectAsset,selectedFigure,effects}){
  const panel=document.createElement('section');
  panel.className='timeline';
  panel.setAttribute('aria-label','Animation timeline');
  panel.innerHTML=`<header class="timeline-bar"><button type="button" class="timeline-toggle" data-el="toggle" aria-expanded="true" aria-controls="timeline-editor timeline-times" title="Collapse timeline">Timeline</button>
    <div class="view-toggle" aria-label="Viewport mode"><button data-el="model">Model view</button><button data-el="camera">Camera view</button></div>
    <label data-el="ratioLabel">Frame <select data-el="ratio" aria-label="Camera aspect ratio"></select></label>
    <label data-el="lensLabel" title="Focal length for a 24 mm-high frame">Lens <select data-el="lens" aria-label="Camera focal length"></select></label>
    <button data-el="jpg">Capture JPG</button>
    <button data-el="play">▶ Preview</button><button data-el="export">Record MP4</button><button data-el="stop" hidden>Stop</button>
    <div class="timeline-times" id="timeline-times" data-el="times"><label>Time <input data-el="time" type="number" min="0" step="any" aria-label="Playhead seconds"> s</label>
    <label title="Scale all keyframe times and the work area to a new sequence length">Duration <input data-el="duration" type="number" min=".067" step="any" aria-label="Duration seconds"> s</label>
    </div></header><div id="timeline-editor" data-el="editor"><div class="timeline-tools"><button data-el="key">＋ Set key</button><button data-el="remove">Delete key</button>
    <select data-el="motion" aria-label="Animation preset"><option value="">Animation preset…</option></select><button data-el="insert" title="Insert at the playhead on the selected mannequin">Insert animation</button>
    <output data-el="bounds" aria-label="Work area bounds"></output>
    <span data-el="message" role="status">Drag the Work area handles to trim the preview or MP4.</span>
    <div class="time-zoom" role="group" aria-label="Timeline zoom">Zoom
      <button data-el="zoomOut" aria-label="Zoom timeline out" title="Show more time">−</button>
      <button data-el="fit" title="Fit the full timeline">Fit</button>
      <button data-el="zoomIn" aria-label="Zoom timeline in" title="Show finer time increments">+</button>
    </div></div>
    <div class="track-scroll" data-el="scroll"><div class="track-content" data-el="content">
      <div class="track-grid work-row"><div class="layer-name">Work area <output data-el="length"></output></div>
        <div class="work-lane" data-el="lane"><div class="work-band" data-el="band" title="Drag to move the work area"></div>
          <button data-el="inPoint" role="slider" aria-label="Work area in point" title="Drag the in point"></button>
          <button data-el="outPoint" role="slider" aria-label="Work area out point" title="Drag the out point"></button>
        </div></div>
      <div class="track-grid" data-el="grid" role="group" aria-label="Keyframes" tabindex="-1"></div></div></div></div>`;
  main.parentElement.append(panel);
  const el=Object.fromEntries([...panel.querySelectorAll('[data-el]')].map(n=>[n.dataset.el,n]));
  el.toggle.onclick=()=>{
    const collapse=!el.editor.hidden;
    el.editor.hidden=el.times.hidden=collapse;
    el.toggle.setAttribute('aria-expanded',String(!collapse));
    el.toggle.title=collapse?'Expand timeline':'Collapse timeline';
    if(!collapse)layoutScale();
  };
  let duration=defaultDuration,cursor=0,keys=[],session=null,mode='model',track='all';
  let selectionAnchor=null;
  let workIn=0,workOut=duration,visibleFrames=duration,extent=duration,rangeDrag=null;
  let ratio=defaultRatio;
  for(const value of ratios)el.ratio.add(new Option(value,value));
  for(const mm of focalLengths)el.lens.add(new Option(mm+' mm',String(mm)));
  for(const category of new Set(motionPresets.map(p=>p.category))){
    const group=document.createElement('optgroup');group.label=category;
    for(const preset of motionPresets.filter(p=>p.category===category))group.append(new Option(preset.label,preset.id));
    el.motion.append(group);
  }
  const currentLens=new Option('','current');
  currentLens.hidden=currentLens.disabled=true;
  const guide=document.createElement('div');
  guide.className='camera-frame';guide.setAttribute('aria-hidden','true');main.append(guide);
  const frameBounds=()=>cameraFrame(renderer.domElement,ratio);
  function resizeFrame(){
    const canvas=renderer.domElement;
    if(!canvas.width || !canvas.height)return;
    const f=frameBounds();
    camera.setViewOffset(f.width,f.height,-f.x,-f.y,canvas.width,canvas.height);
    Object.assign(guide.style,{left:100*f.x/canvas.width+'%',top:100*f.y/canvas.height+'%',
      width:100*f.width/canvas.width+'%',height:100*f.height/canvas.height+'%'});
  }
  el.ratio.onchange=()=>{record();ratio=el.ratio.value;resizeFrame();};
  function displayLens(){
    const mm=Number(lensForFov(camera.fov).toFixed(2));
    if(focalLengths.includes(mm)){
      currentLens.remove();el.lens.value=String(mm);
    }else{
      // Imported shots and frames between camera keys can use an intermediate lens.
      currentLens.textContent=mm+' mm';
      if(!currentLens.parentElement)el.lens.add(currentLens);
      el.lens.value=currentLens.value;
    }
  }
  el.lens.onchange=()=>{
    const mm=Number(el.lens.value);
    if(focalLengths.includes(mm)){
      record();
      camera.fov=fovForLens(mm);
      camera.updateProjectionMatrix();
    }
    displayLens();
  };
  el.jpg.onclick=async()=>{
    try{
      const filename=compositionJpgName(new Date());
      orbit.update();
      const jpg=await captureJpg(renderer,camera,ratio,render);
      download(jpg,filename);message('Saved '+filename);
    }catch(e){message('Capture error: '+e.message);}
  };
  let revisiting=false;
  const view=()=>cameraView(camera,orbit);
  const seconds=n=>Number((n/fps).toFixed(3));
  const message=text=>{el.message.textContent=text;};
  function tracks(){
    const assets=new Map();
    for(const a of inventory())assets.set(a.id,a.kind);
    for(const k of keys)for(const a of k.scene.assets)assets.set(a.id,a.kind);
    return [['all','Scene'],['camera','Shot camera'],...[...assets].map(([id,kind])=>[assetTrack(id),assetNames.get(kind)+' · '+id])];
  }
  function modeControls(){
    guide.hidden=mode!=='camera' && !session;
    el.lensLabel.hidden=el.jpg.hidden=el.ratioLabel.hidden=mode!=='camera';
    el.lens.disabled=el.jpg.disabled=el.ratio.disabled=!!session;
    displayLens();
    el.ratio.value=ratio;
    orbit.enabled=!session && mode==='camera';
    editorOrbit.enabled=!session && mode==='model';
    el.model.setAttribute('aria-pressed',String(mode==='model'));
    el.camera.setAttribute('aria-pressed',String(mode==='camera'));
  }
  function chooseMode(value){
    selectionAnchor=null;mode=value;track=value==='camera'?'camera':'all';
    modeControls();controls();
    message(mode==='camera'?'Orbit, pan or zoom to frame the shot, then set a camera key.':'Navigate and pose assets in the model view.');
  }
  el.model.onclick=()=>chooseMode('model');el.camera.onclick=()=>chooseMode('camera');
  function drawTime(frame){
    el.grid.style.setProperty('--progress',(100*frame/extent)+'%');
    el.time.value=seconds(frame);
  }
  function drawArea(){
    el.grid.style.setProperty('--sequence-end',100*duration/extent+'%');
    el.lane.style.setProperty('--in',100*workIn/extent+'%');
    el.lane.style.setProperty('--out',100*workOut/extent+'%');
    el.bounds.textContent=seconds(workIn)+' s – '+seconds(workOut)+' s';
    el.length.textContent=seconds(workOut-workIn)+' s';
    for(const [handle,value,min,max] of [[el.inPoint,workIn,0,workOut-1],[el.outPoint,workOut,workIn+1,extent]]){
      handle.setAttribute('aria-valuenow',value);
      handle.setAttribute('aria-valuemin',min);
      handle.setAttribute('aria-valuemax',max);
      handle.setAttribute('aria-valuetext',seconds(value)+' seconds');
    }
  }
  let virtualTicks=false;
  function drawRuler(){
    const ruler=el.grid.querySelector('.ruler');
    if(!ruler || !el.lane.clientWidth)return;
    const framesPerPixel=extent/el.lane.clientWidth;
    const ideal=framesPerPixel*72;
    const step=[1,2,3,6,15,30,60,150,300,600,900,1800].find(n=>n>=ideal)??Math.ceil(ideal/(60*fps))*60*fps;
    el.grid.style.setProperty('--tick-width',100*step/extent+'%');
    // Paint ordinary timelines in full so labels scroll immediately with the keys.
    virtualTicks=extent/step>160;
    const first=virtualTicks?Math.max(0,Math.floor(el.scroll.scrollLeft*framesPerPixel/step)*step):0;
    const last=virtualTicks?Math.min(extent,first+visibleFrames+2*step):extent;
    const ticks=[];
    function tick(f){
      const label=document.createElement('span');
      label.style.left=100*f/extent+'%';label.textContent=seconds(f)+'s';
      if(f===0 || f===extent)label.className=f===0?'first-tick':'last-tick';
      ticks.push(label);
    }
    for(let f=first;f<last;f+=step)if(extent-f>=step*.5 || f===0)tick(f);
    if(last===extent)tick(extent);
    ruler.replaceChildren(...ticks);
  }
  function layoutScale(){
    // Use one horizontal scale for the ruler, handles, playhead and every track.
    visibleFrames=Math.max(visibleFrames,minimumSpan());
    extent=Math.max(duration,visibleFrames);
    if(el.editor.hidden)return;
    const gutters=el.content.offsetWidth-el.lane.offsetWidth;
    const axis=Math.max(1,el.scroll.clientWidth-gutters);
    el.content.style.width=(gutters+axis*extent/visibleFrames)+'px';
    el.zoomIn.disabled=!!session || visibleFrames<=minimumSpan();
    el.zoomOut.disabled=!!session || visibleFrames>=Number.MAX_SAFE_INTEGER;
    drawArea();drawRuler();
  }
  // Limit the pixel width of the scroll surface even for very long imported timelines.
  function minimumSpan(){return Math.max(2,Math.ceil(duration/2048));}
  function zoom(next,fit=false){
    if(session || rangeDrag || gesture)return;
    const start=fit?0:el.scroll.scrollLeft*extent/el.lane.clientWidth;
    const anchor=cursor>=start && cursor<=start+visibleFrames?cursor:start+visibleFrames/2;
    const fraction=(anchor-start)/visibleFrames;
    visibleFrames=Math.max(minimumSpan(),Math.min(Number.MAX_SAFE_INTEGER,Math.round(next)));
    controls();
    el.scroll.scrollLeft=fit?0:(anchor-fraction*visibleFrames)*el.lane.clientWidth/extent;
    drawRuler();
  }
  el.zoomOut.onclick=()=>zoom(visibleFrames*2);
  el.zoomIn.onclick=()=>zoom(visibleFrames/2);
  el.fit.onclick=()=>zoom(duration,true);
  el.scroll.addEventListener('scroll',()=>{if(virtualTicks)drawRuler();},{passive:true});
  let scrollWidth=0;
  new ResizeObserver(()=>{
    if(scrollWidth===el.scroll.clientWidth)return;
    scrollWidth=el.scroll.clientWidth;layoutScale();
  }).observe(el.scroll);

  function editArea(part,frame,original){
    let start=original.start,end=original.end;
    if(part===el.inPoint)start=Math.max(0,Math.min(end-1,frame));
    else if(part===el.outPoint)end=Math.max(start+1,Math.min(extent,frame));
    else{
      const delta=Math.max(-start,Math.min(extent-end,frame-original.frame));
      start+=delta;end+=delta;
    }
    if(start===workIn && end===workOut)return;
    if(!original.changed){record();original.changed=true;}
    applyArea(start,end,original.duration);
  }
  function applyArea(start,end,sequenceEnd){
    workIn=start;workOut=end;duration=Math.max(sequenceEnd,end);
    el.time.max=el.duration.value=seconds(duration);drawArea();
  }
  function areaFrame(x){
    const rect=el.lane.getBoundingClientRect();
    return Math.round(extent*(x-rect.left)/rect.width);
  }
  el.lane.onpointerdown=e=>{
    if(session || rangeDrag || gesture || e.button!==0 || e.target===el.lane)return;
    const frame=areaFrame(e.clientX);
    rangeDrag={part:e.target,pointer:e.pointerId,frame,start:workIn,end:workOut,duration};
    if(e.target!==el.band)e.target.focus({preventScroll:true});
    el.lane.setPointerCapture(e.pointerId);e.preventDefault();
  };
  function dragArea(e){
    if(rangeDrag?.pointer!==e.pointerId)return;
    const g=rangeDrag,origin=g.part===el.inPoint?g.start:g.end;
    const frame=areaFrame(e.clientX);
    editArea(g.part,g.part===el.band?frame:origin+frame-g.frame,g);
  }
  el.lane.onpointermove=dragArea;
  el.lane.onpointerup=e=>{if(rangeDrag?.pointer===e.pointerId){dragArea(e);rangeDrag=null;}};
  el.lane.onlostpointercapture=()=>{rangeDrag=null;};
  el.lane.onkeydown=e=>{
    if(session || rangeDrag || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const value=e.target===el.inPoint?workIn:workOut,step=e.shiftKey?fps:1;
    const frame={Home:0,End:extent,ArrowLeft:value-step,ArrowRight:value+step}[e.key];
    editArea(e.target,frame,{start:workIn,end:workOut,duration});
  };
  function selectedKeys(){
    const anchor=selectionAnchor??cursor;
    const first=Math.min(anchor,cursor),last=Math.max(anchor,cursor);
    return keys.filter(k=>k.frame>=first && k.frame<=last && (track==='all' || hasTrack(k,track)));
  }
  function pickKey(id,frame,extend){
    const anchor=extend && id===track && selectedKeys().length ? selectionAnchor??cursor : frame;
    track=id;seek(frame,anchor);
  }
  function controls(){
    const busy=!!session, rows=tracks();
    if(!rows.some(([id])=>id===track)){track='all';selectionAnchor=null;}
    const selected=new Set(selectedKeys());
    el.motion.disabled=busy || !selectedFigure();
    el.insert.disabled=el.motion.disabled || !el.motion.value;
    el.motion.title=el.motion.disabled?'Select a mannequin to animate':'Choose a motion for the selected mannequin';
    for(const id of ['key','time','duration','model','camera','inPoint','outPoint','fit'])el[id].disabled=busy;
    el.remove.disabled=busy||!selected.size;
    el.remove.textContent=selected.size>1?'Delete '+selected.size+' keys':'Delete key';
    el.play.disabled=el.export.disabled=busy;
    el.stop.hidden=!busy;el.play.hidden=el.export.hidden=busy;
    el.time.max=seconds(duration);el.duration.value=seconds(duration);
    el.grid.replaceChildren();
    function row(label,cls,id){
      const name=document.createElement(id?'button':'span');name.className='layer-name';
      name.textContent=label;
      if(id){name.dataset.track=id;name.setAttribute('aria-pressed',String(id===track));name.disabled=busy;
        name.onclick=()=>{selectionAnchor=null;track=id;if(id.startsWith('asset:'))selectAsset(Number(id.slice(6)));controls();};}
      const lane=document.createElement('div');lane.className='key-lane '+cls;
      lane.dataset.track=id??'ruler';
      el.grid.append(name,lane);return lane;
    }
    row('Tracks','ruler');
    layoutScale();
    for(const [id,label] of rows){
      const lane=row(label,'',id);
      for(const k of keys){
        if(id!=='all'&&!hasTrack(k,id))continue;
        const key=document.createElement('button');key.type='button';key.className='diamond';
        key.disabled=busy;key.dataset.frame=k.frame;key.dataset.track=id;
        key.style.left=(100*k.frame/extent)+'%';
        key.setAttribute('aria-pressed',String(track===id && selected.has(k)));
        key.title=label+' · '+seconds(k.frame)+' s · Shift-click to select a range';
        key.setAttribute('aria-label',key.title);
        key.onclick=e=>{
          if(e.detail!==0)return;
          pickKey(id,k.frame,e.shiftKey);
          el.grid.querySelector('.diamond[data-track="'+id+'"][data-frame="'+k.frame+'"]')?.focus({preventScroll:true});
        };
        lane.append(key);
      }
    }
    for(const c of effects.list()){
      const lane=row(c.name,'liquid-lane');
      const button=document.createElement('button');button.type='button';button.className='liquid-clip';
      button.textContent=c.name;button.disabled=busy;
      button.title=c.name+' · click to edit or drag to change start time';
      button.style.left=100*c.start*fps/extent+'%';
      button.style.width=100*(c.duration+(c.repeats-1)*c.interval)*fps/extent+'%';
      button.style.borderColor=c.color;
      let press=null;
      button.onpointerdown=e=>{
        if(e.button!==0||session)return;
        e.stopPropagation();press=e.clientX;button.setPointerCapture(e.pointerId);
      };
      const shift=x=>Math.max(0,Math.round((c.start*fps+(x-press)*extent/lane.clientWidth)))/fps;
      button.onpointermove=e=>{if(press!==null)button.style.left=100*shift(e.clientX)*fps/extent+'%';};
      button.onpointercancel=()=>{press=null;button.style.left=100*c.start*fps/extent+'%';};
      button.onpointerup=e=>{
        if(press===null)return;
        const start=shift(e.clientX),dragged=Math.abs(press-e.clientX)>3;press=null;
        if(dragged){try{effects.move(c.id,start);}catch(error){controls();message(error.message);}}
        else effects.edit(c.id);
      };
      button.onclick=e=>{if(e.detail===0)effects.edit(c.id);};
      lane.append(button);
    }
    modeControls();drawTime(cursor);
  }
  function show(frame){
    const pose=sampleTracks(keys,frame,state(),view());
    apply(pose.scene);setView(camera,orbit,pose.view);displayLens();
  }
  function seek(frame,anchor=null){
    if(session)return;
    selectionAnchor=anchor;
    cursor=Math.max(0,Math.min(duration,Math.round(frame)));
    if(keys.length){show(cursor);onFinish();}
    revisiting=keys.some(key=>key.frame===cursor);
    if(track.startsWith('asset:'))selectAsset(Number(track.slice(6)));
    controls();
  }
  function allIds(){return tracks().slice(1).map(([id])=>id);}
  el.motion.onchange=()=>{el.insert.disabled=!selectedFigure() || !el.motion.value || !!session;};
  function insertSamples(figure,samples,label){
    const next=insertMotionKeys(keys,cursor,samples,view(),allIds());
    const end=cursor+samples.at(-1).frame+1;
    if(!Number.isSafeInteger(end) || !Number.isSafeInteger(next.at(-1).frame))throw Error('The animation exceeds the supported timeline length.');
    record();keys=next;track=assetTrack(figure.sceneId);
    workIn=cursor;workOut=end;
    duration=Math.max(duration,workOut,keys.at(-1).frame);
    seek(cursor);
    message(label+' inserted. Preview the work area.');
    return {id:String(figure.sceneId),frame:cursor,workArea:[workIn,workOut],keyCount:samples.length};
  }
  function insertMotion(figure,preset){
    return {...insertSamples(figure,bakeMotion(figure,preset),preset.label),preset:preset.id};
  }
  el.insert.onclick=()=>{
    const figure=selectedFigure(),preset=motionPresets.find(p=>p.id===el.motion.value);
    if(figure && preset && !session && !rangeDrag && !gesture)insertMotion(figure,preset);
  };
  function merge(at,source,ids){
    if(ids.includes('camera'))at.view=source.view;
    const incoming=source.scene.assets.filter(a=>ids.includes(assetTrack(a.id)));
    at.scene={...at.scene,assets:[...at.scene.assets.filter(a=>!ids.includes(assetTrack(a.id))),...incoming]};
    at.tracks=[...new Set([...(at.tracks??allIds()),...ids])];
  }
  function capture(frame,targetTrack=track){
    record();track=targetTrack;selectionAnchor=null;if(cursor!==frame)revisiting=false;cursor=frame;
    const source={frame,scene:state(),view:view()};
    const at=keys.find(k=>k.frame===frame);
    if(track==='all'){
      keys=keys.filter(k=>k!==at);keys.push(source);
    }else if(at)merge(at,source,[track]);
    else keys.push({...source,tracks:[track]});
    keys.sort((a,b)=>a.frame-b.frame);
    controls();message('Key saved at '+seconds(frame)+' s.');
  }
  function subtract(chosen,id){
    const selected=new Set(chosen),ids=id==='all'?[]:allIds();
    keys=keys.filter(key=>{
      if(!selected.has(key))return true;
      if(id==='all')return false;
      key.tracks=(key.tracks??ids).filter(t=>t!==id);
      return key.tracks.length>0;
    });
  }
  function removeKeys(chosen,targetTrack){
    record();subtract(chosen,targetTrack);selectionAnchor=null;controls();
    message(chosen.length===1?'Key deleted.':chosen.length+' keys deleted.');
  }
  function remove(){
    if(el.remove.disabled)return;
    removeKeys(selectedKeys(),track);
  }
  el.key.onclick=()=>capture(cursor);el.remove.onclick=remove;
  el.time.onchange=()=>seek(Number(el.time.value)*fps);
  let gesture=null;
  const frameAt=(x,r)=>Math.min(extent,Math.max(0,Math.round(extent*(x-r.left)/r.width)));
  el.grid.onpointerdown=e=>{
    const lane=e.target.closest('.key-lane');
    if(!lane||session||gesture||rangeDrag||e.button!==0)return;
    const key=e.target.closest('.diamond');
    const rect=lane.getBoundingClientRect();
    if(!key && frameAt(e.clientX,rect)>duration){
      message('Drag the work area out point here to extend the timeline.');return;
    }
    el.grid.focus({preventScroll:true});e.preventDefault();
    if(key && e.shiftKey){pickKey(lane.dataset.track,Number(key.dataset.frame),true);return;}
    if(lane.dataset.track!=='ruler')track=lane.dataset.track;
    gesture={pointer:e.pointerId,rect,key:key?Number(key.dataset.frame):null,x:e.clientX,track};
    el.grid.setPointerCapture(e.pointerId);
    if(key)pickKey(track,gesture.key,false);
    else seek(frameAt(e.clientX,rect));
  };
  el.grid.onpointermove=e=>{
    if(gesture?.pointer!==e.pointerId)return;
    const frame=Math.min(duration,frameAt(e.clientX,gesture.rect));
    if(gesture.key===null)seek(frame);
    else if(Math.abs(e.clientX-gesture.x)>3){
      const marker=el.grid.querySelector('.diamond[data-track="'+gesture.track+'"][data-frame="'+gesture.key+'"]');
      if(marker)marker.style.left=(100*frame/extent)+'%';
      drawTime(frame);
    }
  };
  el.grid.onpointerup=e=>{
    if(gesture?.pointer!==e.pointerId)return;
    const g=gesture;gesture=null;
    const frame=Math.min(duration,frameAt(e.clientX,g.rect));
    if(g.key===null||frame===g.key||Math.abs(e.clientX-g.x)<=3){controls();return;}
    moveKey(keys.find(k=>k.frame===g.key),frame,track);
  };
  function moveKey(source,frame,targetTrack){
    const target=keys.find(k=>k.frame===frame);
    if(target&&(targetTrack==='all'||hasTrack(target,targetTrack))){controls();message('That track already has a key at this time.');return false;}
    record();track=targetTrack;
    if(track==='all')source.frame=frame;
    else{
      const copy={...source,frame,tracks:[track]};
      subtract([source],track);
      if(target)merge(target,copy,[track]);else keys.push(copy);
    }
    keys.sort((a,b)=>a.frame-b.frame);seek(frame);message('Key moved to '+seconds(frame)+' s.');
    return true;
  }
  el.grid.onpointercancel=()=>{gesture=null;controls();};
  panel.onkeydown=e=>{
    if(!el.editor.hidden && (e.key==='Delete'||e.key==='Backspace')&&!e.target.closest('input, select, textarea, [contenteditable=true]')&&!el.lane.contains(e.target)){
      e.preventDefault();remove();
    }
  };
  el.duration.onchange=()=>{
    const next=Math.round(Number(el.duration.value)*fps);
    if(!Number.isSafeInteger(next)||next<2){controls();message('Use a duration of at least two frames.');return;}
    const retime=t=>Math.round(t*next/duration);
    const changed=keys.map(k=>({...k,frame:retime(k.frame)}));
    if(new Set(changed.map(k=>k.frame)).size!==keys.length){controls();message('Use a longer duration to keep each keyframe distinct.');return;}
    let retimedEffects;
    try{retimedEffects=effects.retimed(next/duration);}catch(error){controls();message(error.message);return;}
    record();effects.restore(retimedEffects);selectionAnchor=null;cursor=retime(cursor);keys=changed;
    workIn=Math.min(next-1,retime(workIn));workOut=Math.max(workIn+1,retime(workOut));
    duration=visibleFrames=next;controls();
  };
  async function run(exporting){
    if(session || rangeDrag || gesture)return;
    const job=session={cancelled:false},before={scene:state(),view:view()};
    // Keep editing gestures and keyboard shortcuts out of a running take.
    const aside=document.querySelector('aside');
    const menu=document.getElementById('studio-menu');
    menu.inert=aside.inert=true;renderer.domElement.inert=true;orbit.enabled=false;
    controls();message(exporting?'Preparing MP4…':'Playing…');
    const count=workOut-workIn;
    const frame=offset=>{
      const t=workIn+offset;
      job.frame=t;
      if(keys.length)show(t);
      render();drawTime(t);
    };
    try{
      if(exporting){
        const movie=await encodeMovie(renderer.domElement,count,frame,()=>job.cancelled,
          (n,total)=>message('Recording MP4 · '+Math.round(n/total*100)+'%'),frameBounds);
        if(movie){download(movie,'form-animation.mp4');message('MP4 exported.');}
        else message('Recording canceled.');
      }else{
        const start=performance.now();
        while(!job.cancelled){
          const elapsed=Math.floor((performance.now()-start)*fps/1000);
          frame(Math.min(count-1,elapsed));
          if(elapsed>=count)break;
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
        message(job.cancelled?'Preview stopped.':'Preview complete.');
      }
    }catch(e){message('Animation error: '+e.message);}
    finally{
      apply(before.scene);setView(camera,orbit,before.view);
      session=null;renderer.domElement.inert=false;menu.inert=aside.inert=false;
      modeControls();controls();onFinish();
    }
  }
  el.play.onclick=()=>run(false);el.export.onclick=()=>run(true);
  el.stop.onclick=()=>{if(session)session.cancelled=true;};
  controls();
  function checkFrame(frame){
    if(!Number.isSafeInteger(frame) || frame<0 || frame>duration)throw Error('Frame must be between 0 and '+duration+'. Extend the work area first for a longer sequence.');
  }
  function keyOnTrack(frame,id){
    checkFrame(frame);
    const key=keys.find(k=>k.frame===frame);
    if(!tracks().some(([name])=>name===id) || !key || (id!=='all' && !hasTrack(key,id)))throw Error('No key on that track at frame '+frame+'.');
    return key;
  }
  return {
    inspect(from=0){
      const page=keys.filter(k=>k.frame>=from).slice(0,65);
      return {fps,durationFrames:duration,frame:cursor,selectedTrack:track,workArea:[workIn,workOut],
        tracks:Object.fromEntries(tracks()),keyCount:keys.length,
        keys:page.slice(0,64).map(k=>({frame:k.frame,tracks:k.tracks??['all']})),nextFromFrame:page[64]?.frame??null};
    },
    insertMotion,insertSamples,
    get renderFrame(){return session?.frame??cursor;},
    sourceTrack(id){
      return keys.filter(k=>hasTrack(k,assetTrack(id))).map(k=>({frame:k.frame,asset:k.scene.assets.find(a=>a.id===id)}));
    },
    includeEffect(end){
      if(end>duration){if(workOut===duration)workOut=end;duration=end;}
      controls();
    },
    seekFrame(frame){checkFrame(frame);seek(frame);return {frame:cursor};},
    setKey(id){
      if(id!=='all' && id!=='camera' && !inventory().some(item=>assetTrack(item.id)===id))throw Error('Choose all, camera or a current asset track from inspect_timeline.');
      capture(cursor,id);
      if(id.startsWith('asset:'))selectAsset(Number(id.slice(6)));
      return {track:id,frame:cursor};
    },
    moveKey(id,from,to){
      const key=keyOnTrack(from,id);checkFrame(to);
      if(!moveKey(key,to,id))throw Error('That track already has a key at the destination.');
      return {track:id,fromFrame:from,frame:to};
    },
    deleteKey(id,frame){removeKeys([keyOnTrack(frame,id)],id);return {track:id,frame};},
    setWorkArea(start,end){
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start)throw Error('The out frame must be after the in frame.');
      record();applyArea(start,end,duration);controls();return {workArea:[workIn,workOut],durationFrames:duration};
    },
    get editingBlocked(){return !!(session || rangeDrag || gesture);},
    commitModelEdit(model){
      if(!model?.bones || !revisiting || session)return;
      const key=keys.find(k=>k.frame===cursor && hasTrack(k,assetTrack(model.sceneId)));
      if(!key)return;
      const index=key.scene.assets.findIndex(a=>a.id===model.sceneId && a.kind===model.kind);
      if(index<0)return;
      key.scene.assets[index]={...model.snapshot(),id:model.sceneId};
      message('Full model pose updated at '+seconds(cursor)+' s.');
    },
    resizeFrame,
    frameBounds,
    get currentFrame(){return cursor;},
    showShot:()=>chooseMode('camera'),
    get busy(){return !!session;},
    get cameraMode(){return mode==="camera";},refresh:controls,
    fit:()=>zoom(duration,true),
    snapshot:()=>({duration,workArea:[workIn,workOut],cursor,keys,view:view(),mode,ratio,editorView:cameraView(editor,editorOrbit)}),
    restore(data){
      rangeDrag=gesture=null;selectionAnchor=null;
      ({duration,cursor,keys}=data);[workIn,workOut]=data.workArea??[0,duration];revisiting=keys.some(k=>k.frame===cursor);
      ratio=data.ratio??defaultRatio;resizeFrame();mode=data.mode??"model";if(data.editorView)setView(editor,editorOrbit,data.editorView);
      if(data.view)setView(camera,orbit,data.view);
      controls();message('');
    }
  };
}
