import hunyuanAsset from '../glb_assets/hunyuan-low-poly-male.glb?url';
import lowMaleAsset from '../glb_assets/low-poly-male-tripo-h3-1-image-to-3d-20261120185056.glb?url';
import {makePhotoStudio} from './photo-studio.js';
import {makePrisonBasement} from './prison-basement.js';
import bedroomAsset from '../glb_assets/location/streamers_room.glb?url';
import {createTimeline} from './timeline.js';
import {drawFrame,fovForLens} from './camera-frame.js';
import {fps,readAnimation} from './animation.js';
import {createLiquids,emissionEnd,liquidDefaults,readLiquids} from './liquid.js';
import {mountLiquidEditor} from './liquid-editor.js';
import {createPosePicker,presetNames} from './pose-picker.js';
import {Furniture,assetNames} from './furniture.js';
import {geometryAssets} from './geometry-assets.js';
import {animalAssets} from './animal-models.js';
import {createAnimal} from './animals.js';
import {createSurfaceMarks,markControls,readMarks,surfaceMeshes} from './surface-marks.js';
import {createEntryMarks,readEntryStyles,readEntryTargets} from './entry-marks.js';
import {readScene,validTransform} from './scene-state.js';
import {prepareStreamersRoom} from './streamers-room.js';
import maleAsset from '../glb_assets/male_1_mesh_textured_pbr_20261119175032.glb?url';
import {rotationRings} from './figure-rotation.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import femaleAsset from '../glb_assets/tripo-h3-1-image-to-3d-20261120163652.glb?url';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {Figure,limitBone} from './rig.js';
import {connectModelImport} from './glb-import.js';
import {direct, hidePlate} from './director.js';
import './style.css';
import {mountStudioChat} from './studio-chat.js';
import {createSceneTools} from './scene-tools.js';
const assetOptions=assets=>Array.from(assets,([kind,{label}])=>`<option value="${kind}">${label}</option>`).join('');
document.querySelector('#app').innerHTML=`
<nav id="studio-menu" aria-label="Studio commands" inert>
  <details name="studio-menu"><summary>File</summary><div class="menu-panel">
    <button id="load">Load scene…</button><button id="save">Save scene</button><button id="png">Export PNG</button>
    <hr><button id="glb-open">Import reference GLB…</button><button id="glb-remove" disabled>Remove reference model</button>
    <p id="glb-status" role="status"></p>
  </div></details>
  <details name="studio-menu"><summary>Edit</summary><div class="menu-panel">
    <button id="undo">Undo</button><button id="redo">Redo</button>
  </div></details>
  <details name="studio-menu"><summary>Asset</summary><div class="menu-panel"><button id="open-asset-library">Add asset…</button></div></details>
  <details name="studio-menu"><summary>Location</summary><div class="menu-panel location-menu">
    <label for="location">Active location</label><select id="location"><option value="studio">Default studio</option><option value="bedroom">Streamer’s bedroom</option><option value="photo">Photo studio</option><option value="prison">Prison basement</option></select><div id="studio-lights" hidden><label for="studio-fixture">Floor light</label><select id="studio-fixture"></select><div class="row"><label>X (m) <input id="fixture-x" type="number" step=".05" min="-3.5" max="3.5"></label><label>Z (m) <input id="fixture-z" type="number" step=".05" min="-3.5" max="4.5"></label></div></div><small id="room-credit" hidden><a href="https://sketchfab.com/3d-models/streamers-room-fbd9115ed7284f87b53cd1faa40b0580" target="_blank" rel="noopener">Streamer’s Room by Alex Martire</a> · <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener">CC BY-NC 4.0</a></small>
    <hr><button id="open-location-markers">Place location marker…</button>
  </div></details>
  <details name="studio-menu"><summary>Effects</summary><div class="menu-panel"><button id="open-liquids">Liquid effects…</button></div></details>
</nav>
<input id="file" type="file" accept=".json" hidden><input id="glb-file" type="file" accept=".glb,model/gltf-binary" hidden>
<dialog id="asset-library" aria-labelledby="asset-library-title">
  <form method="dialog"><h2 id="asset-library-title">Add asset</h2>
    <label for="asset">Asset library</label><select id="asset"><optgroup label="Characters"><option value="female">Female mannequin</option><option value="femalePlatform">Female mannequin (platform stilettos)</option><option value="male">Male mannequin</option><option value="lowMale">Low-poly male</option><option value="hunyuanMale">Low-poly male (Hunyuan)</option></optgroup><optgroup label="Furniture"><option value="table">Coffee table</option><option value="chair">Chair</option><option value="pole">Dance pole</option></optgroup><optgroup label="Geometry">${assetOptions(geometryAssets)}</optgroup><optgroup label="Animals">${assetOptions(animalAssets)}</optgroup></select>
    <div class="row"><button>Cancel</button><button type="button" id="add">Add to scene</button></div>
  </form>
</dialog>
<aside>
  <h1>form<span> / studio</span></h1>
  <section id="inspector" aria-label="Selected object">
    <label for="figure">Selected object</label>
    <select id="figure"></select>
    <div id="mode" role="group" aria-label="Object tool">
      <button data-tool="pose">Pose</button><button data-tool="move">Move</button>
      <button data-tool="rotate">Rotate</button><button data-tool="mark">Mark</button>
    </div>
    <div id="pose-settings" hidden>
      <div id="mannequin-poses">
        <button id="browse-poses" aria-haspopup="dialog">Browse pose presets</button>
      </div>
      <div id="fish-joints"><label for="fish-joint">Joint</label><select id="fish-joint">
        <option value="">Select on model</option><option value="body">Body</option><option value="tail">Tail</option>
      </select></div>
      <label><input id="handles" type="checkbox" checked> Show joint handles</label>
      <label id="pin-control"><input id="pin" type="checkbox"> <span id="pin-label"></span></label>
      <div class="row"><button id="reset">Reset pose</button><button id="mirror">Mirror</button></div>
    </div>
    <label id="vertical-move-control" hidden><input id="vertical-move" type="checkbox"> Allow vertical asset movement</label>
    <div id="move-settings" hidden>
      <p>Drag the object to move it.</p>
      <details><summary>Size</summary>
        <label>Height <output id="heightValue">100%</output><input id="height" type="range" min="85" max="115" value="100"></label>
        <label><span id="build-label">Build</span> <output id="buildValue">100%</output><input id="build" type="range" min="80" max="125" value="100"></label>
      </details>
    </div>
    <p id="rotate-settings" hidden>Drag a colored ring to rotate the object around that axis.</p>
    ${markControls}
    <details id="object-options"><summary>Object options</summary>
      <label><input id="visible" type="checkbox" checked> Show object</label>
      <button id="remove-asset">Remove from scene</button>
    </details>
  </section>
  <details><summary>Controls and shortcuts</summary><p class="keys">Drag a joint or body part to pose.<br>Elbow / knee drag changes bend direction.<br>Head / chest drag rotates.<br>Pelvis drag moves the figure; Shift rotates.<br>Empty space: orbit · Right drag: pan<br>Wheel: zoom · Ctrl Z / Y: undo / redo</p><p>Procedural study mannequins. Entry marks highlight character overlaps. Joint limits are approximate.</p></details>
</aside>
<main><div class="badge">FORM STUDIES / LOCAL WORKSPACE</div><div id="status">Select a body part to begin</div></main>`;
const $=s=>document.querySelector(s),main=$('main'),scene=new T.Scene();scene.background=new T.Color(0xe9e7e2);
const camera=new T.PerspectiveCamera(38,1,.01,100);camera.position.set(3.8,2.8,5.8);const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.setClearColor(0xe9e7e2);main.append(renderer.domElement);const environmentScene=new RoomEnvironment();const pmrem=new T.PMREMGenerator(renderer);const environment=pmrem.fromScene(environmentScene,.04);scene.environment=environment.texture;environmentScene.dispose();pmrem.dispose();const orbit=new OrbitControls(camera,renderer.domElement);orbit.target.set(0,.8,0);
const hemisphere=new T.HemisphereLight(0xffffff,0x72796a,2);scene.add(hemisphere);const sun=new T.DirectionalLight(0xfff6e8,3.2);sun.position.set(-3,6,4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-4,right:4,top:4,bottom:-4});sun.shadow.bias=-.0002;sun.shadow.normalBias=.02;scene.add(sun);const fill=new T.DirectionalLight(0xddeaff,1.4);fill.position.set(3,3,-3);scene.add(fill);const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({color:0xe5e3de,roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.008;floor.receiveShadow=true;scene.add(floor);const grid=new T.GridHelper(12,60,0xb9c3b9,0xd4d7cf);grid.position.y=-.005;scene.add(grid);
async function startStudio(){
$('#status').textContent='Loading mannequins…';
const unavailable=[];
async function loadScan(kind,url) {
  try {
    const model=await new GLTFLoader().loadAsync(url);
    const mesh=model.scene.getObjectByProperty('isMesh',true);
    if(!mesh) throw new Error('Model contains no mesh');
    return mesh;
  } catch(error) {
    console.error(kind+' GLB load failed',error);
    unavailable.push(kind);
    return null;
  }
}
async function loadBedroom(){
  try{
    const {scene:room}=await new GLTFLoader().loadAsync(bedroomAsset);
    const bedroom=prepareStreamersRoom(room);
    scene.add(bedroom.group);
    return bedroom;
  }catch(error){
    console.error('Bedroom GLB load failed',error);
    $('#location option[value=bedroom]').disabled=true;
    return null;
  }
}
const [femaleScan,maleScan,lowMaleScan,hunyuanScan,bedroom]=await Promise.all([loadScan('Female',femaleAsset),loadScan('Male',maleAsset),loadScan('Low-poly male',lowMaleAsset),loadScan('Hunyuan male',hunyuanAsset),loadBedroom()]);
$('#status').textContent=unavailable.length?unavailable.join(' and ')+' GLB unavailable. Using procedural fallback.':'Select a body part to begin';
const scans={female:femaleScan,femalePlatform:femaleScan,male:maleScan,lowMale:lowMaleScan,hunyuanMale:hunyuanScan};
const items=[], pool=new Map();
const roomChair=bedroom?.chair;
const roomChairAvailable=()=>!!roomChair && bedroom.group.visible;
const editableItems=()=>roomChairAvailable()?[...items,roomChair]:items;
let nextId=1,active=null,selected=null,hover=null,drag=null;
let tool='pose', inspectedId, inspectedItem;
function acquire(kind,id) {
  let item=pool.get(kind)?.pop();
  if(item) item.restore(item.initial);
  else {
    const animal=animalAssets.get(kind);
    if(animal)item=createAnimal(kind,animal);
    else if(Object.hasOwn(scans,kind))item=new Figure(kind,0,scans[kind]);
    else item=new Furniture(kind);
    item.initial=item.snapshot();
  }
  item.sceneId=id;
  scene.add(item.group);
  return item;
}
function release(item) {
  scene.remove(item.group);
  if(!pool.has(item.kind))pool.set(item.kind,[]);
  pool.get(item.kind).push(item);
}
const rig=acquire('female',nextId++);
items.push(rig);
active=rig;
const riggedAssets=()=>items.filter(item=>item.bones);
const ray=new T.Raycaster(),pointer=new T.Vector2();const selection=new T.Mesh(new T.SphereGeometry(.027,16,10),new T.MeshBasicMaterial({color:0xf3ad52,wireframe:true,depthTest:false}));selection.renderOrder=10;selection.visible=false;scene.add(selection);
let history=[],future=[];const state=()=>({version:3,assets:items.map(item=>({...item.snapshot(),id:item.sceneId})),active:active===roomChair?undefined:active?.sceneId});
let timeline;
const photo=makePhotoStudio();
const prison=makePrisonBasement();
scene.add(photo.room,prison);
const locations=new Map([['studio',null],['photo',photo.room],['prison',prison]]);
if(bedroom)locations.set('bedroom',bedroom.group);
const studioBackground=scene.background;
const prisonBackground=new T.Color(0x151b20);
const prisonFog=new T.FogExp2(prisonBackground,.045);
let location='studio';
let referenceModel=null;
function markTargets(){
  const targets=new Map();
  function add(key,label,root,excluded=[]){
    if(root)targets.set(key,{label,root,meshes:()=>surfaceMeshes(root,new Set(excluded))});
  }
  for(const item of items){
    add('asset/'+item.sceneId,assetNames.get(item.kind),item.group,[item.handles,item.pickMesh]);
  }
  add('room-chair','Room chair',roomChair?.group);
  add('studio','Studio floor',floor);
  add('bedroom','Streamer’s bedroom',bedroom?.model);
  add('photo','Photo studio',photo.room);
  add('prison','Prison basement',prison);
  if(referenceModel)add('glb/'+referenceModel.userData.markKey,referenceModel.userData.markLabel,referenceModel);
  return targets;
}
const surfaceMarks=createSurfaceMarks({scene,targets:markTargets,location:()=>location,record:()=>record(),status:text=>$('#status').textContent=text});
const liquids=createLiquids(scene,{items:()=>items,trackFor:id=>timeline?.sourceTrack(id)??[],location:()=>location,
  surfaceTarget:key=>markTargets().get(key)});
const localEffects=()=>liquids.snapshot().filter(c=>c.location===location);
function markerNozzle(name,joint='',source=''){
  const mark=surfaceMarks.resolve(name),point=new T.Vector3(...mark.position);
  const item=items.find(i=>'asset/'+i.sceneId===mark.owner);
  if(!item)return {source:'',joint:'',origin:point.toArray()};
  const chosen=String(item.sceneId)===source && item.map?.[joint]?item.map[joint]:
    item.bones?.reduce((best,b)=>b.getWorldPosition(new T.Vector3()).distanceToSquared(point)<
      best.getWorldPosition(new T.Vector3()).distanceToSquared(point)?b:best);
  return {source:String(item.sceneId),joint:chosen?.name??'',origin:(chosen??item.group).worldToLocal(point).toArray()};
}
function saveLiquid({surfaceMarker,...changes},id){
  const clips=liquids.snapshot(),prior=id===undefined?null:localEffects().find(c=>c.id===id);
  if(id!==undefined && !prior)throw Error('Choose a liquid effect in this location.');
  const clip={...liquidDefaults,start:timeline.currentFrame/fps,...prior,...changes,location,id:id??Math.max(0,...clips.map(c=>c.id))+1};
  if(surfaceMarker){
    const {name}=surfaceMarks.resolve(surfaceMarker);
    clip.surfaceAnchor=surfaceMarks.snapshot().find(m=>m.name===name);
    const a=clip.surfaceAnchor,source=markTargets().get(a.target).meshes()[a.mesh];
    const metric=source.matrixWorld.clone();
    if(source.isInstancedMesh){const instance=new T.Matrix4();source.getMatrixAt(a.instance,instance);metric.multiply(instance);}
    clip.surfaceMetric=new T.Matrix3().setFromMatrix4(metric).toArray();
  }
  if(clip.surfaceAnchor){
    clip.surfaceRadius??=.3;clip.source='';clip.joint='';clip.repeats=1;
  }else{
    if(changes.surfaceRadius!==undefined)throw Error('Choose a reference marker for the surface spill.');
    delete clip.surfaceAnchor;delete clip.surfaceRadius;delete clip.surfaceMetric;
  }
  if(clip.source){
    const actor=items.find(i=>String(i.sceneId)===clip.source);
    if(!actor || (clip.joint && !actor.map?.[clip.joint]))throw Error('Choose an available source asset and joint.');
  }
  const next=readLiquids([...clips.filter(c=>c.id!==id),clip]);
  record();liquids.restore(next);
  timeline.includeEffect(Math.ceil((emissionEnd(clip)+1)*fps));
  $('#status').textContent=clip.name+' saved. Scrub or preview the timeline.';
  return clip;
}
function removeLiquid(id){
  if(!localEffects().some(c=>c.id===id))throw Error('Unknown liquid effect.');
  record();liquids.restore(liquids.snapshot().filter(c=>c.id!==id));timeline.refresh();
  return {removed:id};
}
const liquidEditor=mountLiquidEditor({sources:()=>items,markers:()=>[...surfaceMarks.names('asset'),...surfaceMarks.names('location')],
  resolveMarker:markerNozzle,clips:liquids.snapshot,save:saveLiquid,remove:removeLiquid,now:()=>timeline.currentFrame/fps,location:()=>location});
const entryMarks=createEntryMarks(scene,()=>items.filter(item=>item instanceof Figure));
scene.onBeforeRender=(renderer,scene,viewCamera)=>{
  liquids.draw(timeline?.renderFrame??0);
  surfaceMarks.updateLabels(tool==='mark' && !timeline?.busy && (viewCamera===camera || viewCamera===shotCamera));
  entryMarks.prepare(renderer,viewCamera);
};
$('#entry-marks').onchange=e=>{
  if(!(active instanceof Figure))return;
  record();
  entryMarks.set(active.sceneId,e.target.checked);
  refreshEntryControls();
};
function refreshEntryControls(){
  const character=active instanceof Figure, enabled=entryMarks.has(active?.sceneId);
  $('#entry-marks-control').hidden=!character;
  $('#entry-marks').checked=enabled;
  $('#entry-mark-style').hidden=!character || !enabled;
  const style=entryMarks.style(active?.sceneId);
  $('#entry-mark-through').checked=style.showThrough;
  $('#entry-mark-color').value=style.color;
  $('#entry-mark-radius').value=style.radius;
  $('#entry-mark-radius-value').textContent=style.radius+' mm';
}
for(const input of [$('#entry-mark-color'),$('#entry-mark-radius'),$('#entry-mark-through')]){
  let editingId=null;
  function apply(){
    if(!(active instanceof Figure) || !entryMarks.has(active.sceneId))return;
    const color=$('#entry-mark-color').value, radius=$('#entry-mark-radius').valueAsNumber;
    const showThrough=$('#entry-mark-through').checked;
    const old=entryMarks.style(active.sceneId);
    if(old.color===color && old.radius===radius && old.showThrough===showThrough)return;
    if(editingId!==active.sceneId){record();editingId=active.sceneId;}
    entryMarks.setStyle(active.sceneId,{color,radius,showThrough});
    $('#entry-mark-radius-value').textContent=radius+' mm';
  }
  input.oninput=apply;
  input.onchange=()=>{apply();editingId=null;};
  input.onblur=()=>{editingId=null;};
}
const posePicker=createPosePicker((value,label)=>{
  record();
  active.preset(value);timeline.commitModelEdit(active);
  sync();
  $('#status').textContent=label;
});
$('#browse-poses').onclick=()=>{if(active?.preset && !timeline?.busy)posePicker.open(active.kind,$('#figure').selectedOptions[0].textContent);};
photo.lights.forEach(({label},i)=>$('#studio-fixture').add(new Option(label,i)));
const fixture=()=>photo.lights[Number($('#studio-fixture').value)];
function refreshLight(){
  const {position}=fixture().group;
  $('#fixture-x').value=position.x.toFixed(2);$('#fixture-z').value=position.z.toFixed(2);
}
function moveLight(light,x,z){
  light.group.position.set(T.MathUtils.clamp(x,-3.5,3.5),0,T.MathUtils.clamp(z,-3.5,4.5));
  light.group.rotation.y=Math.atan2(-light.group.position.x,-light.group.position.z);
}
$('#studio-fixture').onchange=refreshLight;
for(const axis of ['x','z'])$('#fixture-'+axis).onchange=e=>{
  const light=fixture(),p=light.group.position,v=e.target.valueAsNumber;
  if(Number.isFinite(v)){record();moveLight(light,axis==='x'?v:p.x,axis==='z'?v:p.z);}
  refreshLight();
};
const projectState=()=>({...state(),active:active?.sceneId,roomChair:roomChair?.snapshot(),surfaceMarks:surfaceMarks.snapshot(),liquidEffects:liquids.snapshot(),entryMarkTargets:entryMarks.snapshot(),entryMarkStyles:entryMarks.snapshotStyles(),studioLights:photo.lights.map(({group})=>[group.position.x,group.position.z]),location,animation:timeline?.snapshot()});
const record=()=>{history.push(JSON.stringify(projectState()));if(history.length>100)history.shift();future=[];};
function restore(s,roomChairSelected=false) {
  if(hover) hover.material.emissive.setHex(0);
  hover=null; selected=null;
  const existing=new Map(items.map(item=>[item.sceneId,item]));
  for(const item of items) {
    if(!s.assets.some(v=>v.id===item.sceneId && v.kind===item.kind)){
      existing.delete(item.sceneId); release(item);
    }
  }
  items.length=0;
  for(const v of s.assets) {
    const item=existing.get(v.id) ?? acquire(v.kind,v.id);
    item.restore(v); items.push(item);
  }
  active=roomChairSelected && roomChairAvailable()?roomChair:items.find(item=>item.sceneId===s.active) ?? items[0] ?? null;
  sync();
}
function pinJoint(){
  const joint=selected?.replace(/_wrist$/,'_hand');
  return active?.chains?.[joint] ? joint : null;
}
function refreshInspector(){
  if(inspectedItem!==active || inspectedId!==active?.sceneId){
    inspectedItem=active;
    inspectedId=active?.sceneId;
    tool=active?.bones?'pose':active?'move':'mark';
    surfaceMarks.cancelPlacement();
    posePicker.close();
    $('#object-options').open=false;
  }
  for(const button of document.querySelectorAll('[data-tool]')){
    const name=button.dataset.tool;
    button.hidden=name==='pose'?!active?.bones:!active && name!=='mark';
    button.setAttribute('aria-pressed',String(tool===name));
  }
  $('#pose-settings').hidden=tool!=='pose';
  $('#move-settings').hidden=tool!=='move';
  $('#vertical-move-control').hidden=tool!=='move' && !(tool==='pose' && active?.map?.pelvis);
  $('#rotate-settings').hidden=tool!=='rotate';
  $('#surface-marks').hidden=tool!=='mark';
  refreshEntryControls();
  $('#object-options').hidden=!active;
  $('#mannequin-poses').hidden=$('#mirror').hidden=!active?.preset;
  $('#fish-joints').hidden=!active?.resetPose;
  $('#fish-joint').value=selected??'';
  const joint=pinJoint();
  $('#pin-control').hidden=!joint;
  if(joint){
    const side=joint.startsWith('L_')?'left':'right';
    $('#pin-label').textContent='Pin '+side+(joint.endsWith('_hand')?' hand':' foot');
    $('#pin').checked=!!active.pins[joint];
  }
  $('#build-label').textContent=active?.preset?'Build':'Width and depth';
}
function sync(){
  surfaceMarks.refresh();
  const counts=new Map();
  const options=items.map(item=>{
    const count=(counts.get(item.kind)??0)+1;
    counts.set(item.kind,count);
    return new Option(assetNames.get(item.kind)+(count>1?' '+count:''),item.sceneId);
  });
  if(roomChairAvailable())options.push(new Option('Room chair',roomChair.sceneId));
  $('#figure').replaceChildren(...(options.length?options:[new Option('Scene surfaces','')]));
  $('#figure').value=active?.sceneId ?? '';
  $('#figure').disabled=!options.length;
  refreshInspector();
  $('#remove-asset').hidden=active===roomChair;
  $('#visible').checked=!!active?.group.visible;
  const scale=active?.group.scale ?? {x:1,y:1};
  $('#height').value=Math.round(scale.y*100);$('#build').value=Math.round(scale.x/scale.y*100);
  $('#heightValue').textContent=$('#height').value+'%';$('#buildValue').textContent=$('#build').value+'%';
  timeline?.refresh();
}
function addAsset(kind){
  while(items.some(i=>i.sceneId===nextId))nextId++;
  const item=acquire(kind,nextId++);
  // Fill open spots near the centre before extending the grid.
  for(let i=0;;i++){
    const row=Math.floor(i/3);
    const x=[0,1,-1][i%3]*1.25, z=Math.ceil(row/2)*(row%2?-1:1)*1.25;
    if(items.every(old=>Math.hypot(old.group.position.x-x,old.group.position.z-z)>.9)){
      item.group.position.set(x,0,z);break;
    }
  }
  items.push(item);active=item;selected=null;sync();
  return item;
}
$('#add').onclick=()=>{
  record();
  const kind=$('#asset').value;
  addAsset(kind);
  $('#asset-library').close();
  $('#figure').focus();
  $('#status').textContent=assetNames.get(kind)+' added';
};
$('#remove-asset').onclick=()=>{
  if(!active || active===roomChair)return;
  record();const index=items.indexOf(active);
  surfaceMarks.forget('asset/'+active.sceneId);
  liquids.restore(liquids.snapshot().filter(c=>c.source!==String(active.sceneId) && c.surfaceAnchor?.target!=='asset/'+active.sceneId));
  entryMarks.forget(active.sceneId);
  release(active);items.splice(index,1);active=items[index]??items[index-1]??(roomChairAvailable()?roomChair:null);
  selected=null; if(hover)hover.material.emissive.setHex(0);hover=null;sync();
  $('#status').textContent=active?assetNames.get(active.kind):'Choose an asset to add.';
};
sync();
function setLocation(value){
  surfaceMarks.cancelPlacement();
  location=locations.has(value)?value:'studio';
  for(const [id,room] of locations)if(room)room.visible=id===location;
  const inRoom=location==='bedroom';
  const inPhoto=location==='photo';
  const inPrison=location==='prison';
  if(roomChair && !inRoom && active===roomChair) {
    active=items[0]??null;
    selected=null;
  }
  hemisphere.intensity=inPrison?.68:2;
  sun.intensity=inPrison?.35:inPhoto?.95:3.2;
  sun.castShadow=!inPrison;
  fill.intensity=inPrison?.23:inPhoto?.45:1.4;
  scene.environmentIntensity=inPrison?.35:1;
  scene.background=inPrison?prisonBackground:studioBackground;
  scene.fog=inPrison?prisonFog:null;
  $('#studio-lights').hidden=!inPhoto;refreshLight();
  grid.visible=floor.visible=location==='studio';
  $('#room-credit').hidden=!inRoom;
  $('#location').value=location;
  main.dataset.location=location;
  sync();
}
$('#location').onchange=e=>{
  record();setLocation(e.target.value);
};
function restoreProject(data){
  const next=readScene(data,rig), animation=readAnimation(data.animation,rig);
  const marks=readMarks(data.surfaceMarks);
  const effects=readLiquids(data.liquidEffects);
  const entryTargets=readEntryTargets(data.entryMarkTargets);
  const entryStyles=readEntryStyles(data.entryMarkStyles);
  if(data.roomChair!==undefined && !validTransform(data.roomChair))throw Error('Invalid room chair transform');
  for(const scene of [next,...animation.keys.map(k=>k.scene)]){
    for(const asset of scene.assets)nextId=Math.max(nextId,asset.id+1);
  }
  photo.lights.forEach((light,i)=>{
    const coords=data.studioLights?.[i];
    moveLight(light,...(Array.isArray(coords)&&coords.length===2&&coords.every(Number.isFinite)?coords:light.home));
  });
  if(roomChair)roomChair.restore(data.roomChair??roomChair.initial);
  setLocation(data.location);
  entryMarks.restore(entryTargets,entryStyles);
  restore(next,data.active===roomChair?.sceneId);
  surfaceMarks.restore(marks);
  liquids.restore(effects);
  timeline.restore(animation);
}
function undo(){if(!history.length)return;future.push(JSON.stringify(projectState()));restoreProject(JSON.parse(history.pop()));}function redo(){if(!future.length)return;history.push(JSON.stringify(projectState()));restoreProject(JSON.parse(future.pop()));}
function select(f,name){active=f;selected=name;$('#status').textContent=(f===roomChair?'Room chair':assetNames.get(f.kind))+(name?' · '+name.replace('_',' '):'');sync();}
const rotation=rotationRings(renderer.domElement,camera,orbit,()=>!timeline?.cameraMode && tool==='rotate'?active:null,record,model=>timeline.commitModelEdit(model));
scene.add(rotation.rings);
$('#mode').onclick=e=>{
  const button=e.target.closest('[data-tool]');
  if(!button || button.hidden || button.dataset.tool===tool)return;
  tool=button.dataset.tool;
  surfaceMarks.cancelPlacement();
  refreshInspector();
  rotation.update();
  $('#status').textContent={
    pose:'Drag a joint or body part to pose.',move:'Drag the selected object to move it.',
    rotate:'Drag a ring to rotate the selected object.',mark:'Choose Place mark, then click a visible surface.'
  }[tool];
};
$('#fish-joint').onchange=e=>select(active,e.target.value||null);
const menu=$('#studio-menu');
function closeMenus(restoreFocus=false){
  for(const item of menu.querySelectorAll('details[open]')){
    item.open=false;
    if(restoreFocus)item.querySelector('summary').focus();
  }
}
menu.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();closeMenus(true);return;}
  if(e.target.tagName!=='SUMMARY')return;
  const titles=[...menu.querySelectorAll('summary')],i=titles.indexOf(e.target);
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();
    const next=titles[(i+(e.key==='ArrowRight'?1:-1)+titles.length)%titles.length];
    if(e.target.parentElement.open)next.parentElement.open=true;
    next.focus();
  }else if(e.key==='ArrowDown'){
    e.preventDefault();e.target.parentElement.open=true;
    e.target.nextElementSibling.querySelector('button:not(:disabled), select').focus();
  }
};
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))closeMenus();});
menu.addEventListener('focusout',e=>{if(e.relatedTarget && !menu.contains(e.relatedTarget))closeMenus();});
menu.addEventListener('click',e=>{
  if(e.target.closest('button') && e.target.id!=='glb-open')closeMenus(menu.contains(document.activeElement));
});
$('#open-asset-library').onclick=()=>{$('#asset-library').showModal();$('#asset').focus();};
$('#open-liquids').onclick=()=>liquidEditor.open();
$('#open-location-markers').onclick=()=>{
  document.querySelector('[data-tool="mark"]').click();
  surfaceMarks.startLocationPlacement();
};
menu.inert=false;
function cast(e){
  if(timeline?.cameraMode)return null;
  const rect=renderer.domElement.getBoundingClientRect();
  pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
  ray.setFromCamera(pointer,camera);
  const handles=riggedAssets().filter(f=>f.group.visible && f.handles.visible).flatMap(f=>f.parts);
  const handle=ray.intersectObjects(handles,false)[0];
  if(handle)return{figure:handle.object.userData.figure,name:handle.object.userData.name,point:handle.point};

  const meshes=editableItems().filter(f=>f.group.visible).flatMap(f=>f.bones?[f.pickMesh??f.mesh]:f.parts);
  const hits=ray.intersectObjects(meshes,false);
  let hit=hits[0];
  if(hit && hit.object.userData.figure===roomChair){
    const obstruction=ray.intersectObject(bedroom.model,true)[0];
    if(obstruction && obstruction.distance<hit.distance)hit=hits.find(h=>h.object.userData.figure!==roomChair);
  }
  if(photo.room.visible){
    const groups=photo.lights.map(light=>light.group);
    const lampHit=ray.intersectObjects(groups,true)[0];
    if(lampHit && (!hit || lampHit.distance<hit.distance)){
      let group=lampHit.object;
      while(!groups.includes(group))group=group.parent;
      return {light:photo.lights[groups.indexOf(group)],point:lampHit.point};
    }
  }
  if(!hit)return null;
  const figure=hit.object.userData.figure;
  let name=null,dist=Infinity;
  for(const bone of figure.poseBones??figure.bones??[]){
    const d=bone.getWorldPosition(new T.Vector3()).distanceTo(hit.point);
    if(d<dist){dist=d;name=bone.name;}
  }
  return {figure,name,point:hit.point};
}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.button!==0)return;
if(surfaceMarks.placing && !timeline?.busy){
  const rect=renderer.domElement.getBoundingClientRect();
  pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
  scene.updateMatrixWorld(true);
  ray.setFromCamera(pointer,timeline.cameraMode?shotCamera:camera);
  e.stopImmediatePropagation();
  surfaceMarks.stamp(ray);
  return;
}
const hit=cast(e);if(!hit)return;
if(hit.light){
  $('#studio-fixture').value=photo.lights.indexOf(hit.light);refreshLight();record();
  const plane=new T.Plane(new T.Vector3(0,1,0),-hit.point.y);
  drag={id:e.pointerId,light:hit.light,plane,start:hit.point,position:hit.light.group.position.clone()};
  orbit.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);return;
}
const previousTool=tool;
select(hit.figure,hit.name);
if(previousTool!==tool || tool==='rotate' || tool==='mark')return;
const bone=active.map?.[selected]??active.group;
const movingAsset=tool==='move' || (selected==='pelvis' && !e.shiftKey);
const lockHeight=movingAsset && !$('#vertical-move').checked;
const origin=movingAsset?hit.point:bone.getWorldPosition(new T.Vector3());
const up=new T.Vector3(0,1,0);
const normal=camera.getWorldDirection(new T.Vector3());
let flatten=null;
if(lockHeight){
  // At eye level a horizontal plane is nearly edge-on. Map the screen
  // plane onto the floor so dragging still gives a stable depth movement.
  if(Math.abs(ray.ray.direction.y)<.1)flatten=new T.Quaternion().setFromUnitVectors(normal.clone().negate(),up);
  else normal.copy(up);
}
const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,origin);
const start=ray.ray.intersectPlane(plane,new T.Vector3());
if(!start)return;
record();orbit.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);
const chain=selected?.includes('elbow')?selected[0]+'_hand':selected?.includes('knee')?selected[0]+'_ankle':null;
drag={id:e.pointerId,plane,start,origin,movingAsset,lockHeight,flatten,position:active.group.position.clone(),
  q:bone.quaternion.clone(),x:e.clientX,y:e.clientY,chain,end:chain?active.map[active.chains[chain][2]].getWorldPosition(new T.Vector3()):null};
},true);
renderer.domElement.addEventListener('pointermove',e=>{if(!drag){const h=cast(e);if(hover)hover.material.emissive.setHex(0);hover=h?.figure?.mesh;if(hover)hover.material.emissive.setHex(0x101710);renderer.domElement.style.cursor=h?'grab':'default';return;}const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);const p=new T.Vector3();if(!ray.ray.intersectPlane(drag.plane,p))return;const delta=p.clone().sub(drag.start);
if(drag.light){moveLight(drag.light,drag.position.x+delta.x,drag.position.z+delta.z);refreshLight();return;}
const target=drag.origin.clone().add(delta);
if(drag.movingAsset){
  if(drag.flatten)delta.applyQuaternion(drag.flatten);
  if(drag.lockHeight)delta.y=0;
  active.group.position.copy(drag.position).add(delta);
}else if(drag.chain){active.solve(drag.chain,active.pins[drag.chain]??drag.end,target);}else if(active.chains?.[selected]||selected.endsWith('wrist')){const key=selected.replace(/_wrist$/,'_hand');active.solve(key,target);if(active.pins[key])active.pins[key]=target.clone();}else{const q=new T.Quaternion().setFromEuler(new T.Euler((e.clientY-drag.y)*.008,(e.clientX-drag.x)*.008,0));active.map[selected].quaternion.copy(drag.q).multiply(q);limitBone(active.map[selected]);}for(const[n,t]of Object.entries(active.pins??{}))if(n!==drag.chain && n!==selected?.replace(/_wrist$/,'_hand'))active.solve(n,t);active.update();drag.changed=true;});
function finish(){if(drag){if(drag.changed)timeline.commitModelEdit(active);drag=null;orbit.enabled=true;}}renderer.domElement.addEventListener('pointerup',finish);renderer.domElement.addEventListener('pointercancel',finish);renderer.domElement.addEventListener('lostpointercapture',finish);
$('#figure').onchange=()=>{const item=editableItems().find(item=>String(item.sceneId)===$('#figure').value);if(item)select(item,null);};$('#visible').onchange=()=>{record();active.group.visible=$('#visible').checked;timeline.commitModelEdit(active);};$('#pin').onchange=()=>{const name=pinJoint();if(!name)return;record();if($('#pin').checked)active.pins[name]=active.map[active.chains[name][2]].getWorldPosition(new T.Vector3());else delete active.pins[name];timeline.commitModelEdit(active);};
$('#reset').onclick=()=>{record();if(active.resetPose)active.resetPose();else active.preset('standing');timeline.commitModelEdit(active);sync();};$('#mirror').onclick=()=>{record();const old=active.snapshot();for(const b of active.bones){const n=b.name.startsWith('L_')?b.name.replace('L_','R_'):b.name.startsWith('R_')?b.name.replace('R_','L_'):b.name;const q=old.bones[n].q;b.quaternion.set(q[0],-q[1],-q[2],q[3]);}active.pins={};active.update();timeline.commitModelEdit(active);sync();};for(const id of ['height','build']){$('#'+id).onpointerdown=record;$('#'+id).onkeydown=e=>{if(e.key.startsWith('Arrow'))record();};$('#'+id).oninput=()=>{const h=Number($('#height').value)/100,b=Number($('#build').value)/100;active.group.scale.set(h*b,h,h*b);active.update();timeline.commitModelEdit(active);$('#heightValue').textContent=Math.round(h*100)+'%';$('#buildValue').textContent=Math.round(b*100)+'%';};}
$('#undo').onclick=undo;$('#redo').onclick=redo;window.addEventListener('keydown',e=>{if(timeline?.busy)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}});
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}$('#save').onclick=()=>download(new Blob([JSON.stringify(projectState(),null,2)],{type:'application/json'}),'form-scene.json');$('#load').onclick=()=>$('#file').click();$('#file').onchange=async()=>{try{const file=$('#file').files[0];if(!file)return;const data=JSON.parse(await file.text());
const previous=JSON.stringify(projectState());
restoreProject(data);timeline.fit();history.push(previous);if(history.length>100)history.shift();future=[];$('#status').textContent='Scene loaded';}catch(e){$('#status').textContent='Could not load: '+e.message;}$('#file').value='';};$('#png').onclick=()=>{const figures=riggedAssets();const previous=figures.map(f=>f.handles.visible);figures.forEach(f=>f.handles.visible=false);selection.visible=false;rotation.rings.visible=false;renderer.render(scene,timeline.cameraMode?shotCamera:camera);rotation.update();renderer.domElement.toBlob(b=>{if(b)download(b,'form-study.png');});figures.forEach((f,i)=>f.handles.visible=previous[i]);};
orbit.update();
const shotCamera=camera.clone();
shotCamera.fov=fovForLens(35);
shotCamera.updateProjectionMatrix();
const shotOrbit=new OrbitControls(shotCamera,renderer.domElement);
shotOrbit.target.copy(orbit.target);
shotOrbit.update();
timeline=createTimeline({main,camera:shotCamera,orbit:shotOrbit,editor:camera,editorOrbit:orbit,
  effects:{list:localEffects,edit:liquidEditor.open,move:(id,start)=>saveLiquid({start},id),restore:liquids.restore,
    retimed:factor=>readLiquids(liquids.snapshot().map(c=>({...c,start:c.start*factor,
      duration:Math.max(1/fps,c.duration*factor),interval:Math.max(1/fps,c.interval*factor)})))},
  renderer,state,record,download,inventory:()=>items.map(item=>({id:item.sceneId,kind:item.kind})),
  selectedFigure:()=>active instanceof Figure?active:null,
  selectAsset(id){const item=items.find(v=>v.sceneId===id);if(item)select(item,null);},
  apply(s){
    if(items.length!==s.assets.length || items.some((item,i)=>item.sceneId!==s.assets[i].id||item.kind!==s.assets[i].kind)){
      restore(s);
    }else{
      for(let i=0;i<items.length;i++)items[i].restore(s.assets[i]);
      const next=items.find(item=>item.sceneId===s.active)??items[0]??null;
      if(active!==next){active=next;selected=null;}
    }
  },
  render(viewCamera=shotCamera){
    if(hover){hover.material.emissive.setHex(0);hover=null;}
    for(const f of riggedAssets())f.handles.visible=false;
    selection.visible=rotation.rings.visible=false;
    renderer.render(scene,viewCamera);
  },onFinish:sync
});
connectModelImport(scene,camera,orbit,model=>{referenceModel=model;surfaceMarks.refresh();});
function captureViewport(requested){
  const shot=requested==='shot' || timeline.cameraMode;
  const source=renderer.domElement;
  const frame=shot?timeline.frameBounds():{x:0,y:0,width:source.width,height:source.height};
  if(!frame.width || !frame.height || renderer.getContext().isContextLost())throw Error('The viewport is unavailable.');
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,1024/Math.max(frame.width,frame.height));
  canvas.width=Math.max(1,Math.round(scale*frame.width));
  canvas.height=Math.max(1,Math.round(scale*frame.height));
  const guides=shot?[selection,rotation.rings,...riggedAssets().map(f=>f.handles)]:[];
  const visibility=guides.map(g=>g.visible);
  try{
    for(const guide of guides)guide.visible=false;
    renderer.render(scene,shot?shotCamera:camera);
    drawFrame(canvas.getContext('2d'),source,frame);
  }finally{
    guides.forEach((guide,i)=>{guide.visible=visibility[i];});
    if(shot)renderer.render(scene,timeline.cameraMode?shotCamera:camera);
  }
  const image=canvas.toDataURL('image/jpeg',.85);
  if(!image.startsWith('data:image/jpeg;base64,'))throw Error('The viewport could not be captured.');
  return {view:shot?'shot':'model',frame:timeline.currentFrame,width:canvas.width,height:canvas.height,image};
}
mountStudioChat(main,createSceneTools({
  items:editableItems, active:()=>active, location:()=>location, locations, setLocation,captureViewport,surfaceMarks,
  liquidEffects:{list:localEffects,save:saveLiquid,remove:removeLiquid,markerNozzle},
  addAsset, assetNames, presetNames, timeline, record, busy:()=>timeline.editingBlocked || !!drag,
  edited(item){item.update();timeline.commitModelEdit(item);select(item,null);},
  camera:shotCamera, orbit:shotOrbit, showShot:()=>timeline.showShot()
}));
const stageContext={T,items,acquire,release,setLocation,camera,orbit,renderer,projectState,scene};
window.__studio={items,acquire,projectState,restoreProject,setLocation,scene,camera,orbit,photo,renderer,timeline,T,shotCamera,shotOrbit,
  direct:spec=>direct(spec,stageContext),hidePlate};
new ResizeObserver(()=>{const w=main.clientWidth,h=main.clientHeight;renderer.setSize(w,h);camera.aspect=shotCamera.aspect=w/h;camera.updateProjectionMatrix();timeline.resizeFrame();}).observe(main);renderer.setAnimationLoop(()=>{if(timeline.busy)return;if(timeline.cameraMode)shotOrbit.update();else orbit.update();rotation.update();riggedAssets().forEach(f=>{f.update();f.handles.visible=!timeline.cameraMode && f===active && tool==='pose' && $('#handles').checked;});const joint=active?.map?.[selected];selection.visible=!timeline.cameraMode && tool==='pose' && !!joint&&active.group.visible;if(selection.visible){selection.position.copy(joint.getWorldPosition(new T.Vector3()));selection.scale.setScalar(active.jointHandleScale??1);}renderer.render(scene,timeline.cameraMode?shotCamera:camera);});

}
startStudio();
