import {liquidDefaults,liquidLimits} from './liquid.js';

const examples={
  flow:{},
  pump:{name:'Pump',duration:.15,repeats:4,interval:.65,speed:.65,pitch:-78,spread:3,rate:80,size:.009,thickness:.9,color:'#b4d59d'},
  spray:{name:'Spray',duration:4,speed:4.5,pitch:18,spread:12,rate:95,size:.013,thickness:.05},
  spill:{name:'Spill',duration:.8,speed:.35,pitch:-80,spread:22,rate:110,size:.024,thickness:.08},
  surface:{name:'Surface spill',duration:2}
};
export function mountLiquidEditor({sources,markers,resolveMarker,clips,save,remove,now,location}){
  const dialog=document.createElement('dialog');dialog.id='liquid-editor';
  const number=(key,label,unit='')=>{
    const [min,max]=liquidLimits[key]??[-100,100];
    return '<label>'+label+(unit?' ('+unit+')':'')+'<input name="'+key+'" type="number" min="'+min+'" max="'+max+'" step="'+(key==='repeats'?'1':'any')+'" required></label>';
  };
  dialog.innerHTML=`<form><h2>Liquid effects</h2>
  <label>Effect<select name="clip"></select></label>
  <label>Starting settings<select name="example"><option value="flow">Custom flow</option><option value="pump">Repeated pump</option><option value="spray">Continuous spray</option><option value="spill">Short spill</option><option value="surface">Surface spill</option></select></label>
  <label>Name<input name="name" maxlength="64" required></label>
  <fieldset data-flow><legend>Source</legend><div class="liquid-grid"><label>Attach to<select name="source"></select></label><label>Joint<select name="joint"></select></label></div>
  <label>Use marker position<select name="marker"></select></label>
  <div class="liquid-grid">${number('x','X','m')}${number('y','Y','m')}${number('z','Z','m')}</div>
  <small>Coordinates and aim are relative to the attachment. A fixed source uses world coordinates.</small></fieldset>
  <fieldset data-surface hidden><legend>Marked surface</legend><label>Start at marker<select name="surfaceMarker"></select></label>
  <label>Spread radius along surface (m)<input name="surfaceRadius" type="number" required min=".001" max="10" step="any" value=".3"></label>
  <small>Place a reference marker on the surface in Mark mode.</small></fieldset>
  <fieldset><legend data-timing>Emission</legend><div class="liquid-grid">${number('start','Start','s')}<label><span data-duration>Flow time per pulse (s)</span><input name="duration" type="number" min="${liquidLimits.duration[0]}" max="600" step="any" required></label>${number('repeats','Pulses')}${number('interval','Time between starts','s')}${number('speed','Speed','m/s')}${number('pitch','Aim up/down','°')}${number('yaw','Turn','°')}${number('spread','Spray half-angle','°')}</div></fieldset>
  <fieldset><legend>Liquid</legend><div class="liquid-grid"><label>Color<input name="color" type="color"></label>${number('rate','Droplets per second')}${number('size','Droplet radius','m')}${number('thickness','Thickness (0–1)')}${number('floorY','Receiving surface Y','m')}<label><input name="pool" type="checkbox"> Collect into puddles</label></div></fieldset>
  <output role="status"></output><footer><button type="button" name="remove">Remove</button><button type="button" name="cancel">Cancel</button><button type="submit">Save effect</button></footer></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),field=n=>form.elements.namedItem(n),message=dialog.querySelector('output');
  const option=(s,v)=>new Option(s,v);
  let savedAnchor;
  function mode(){
    const surface=field('example').value==='surface';
    for(const [selector,hidden] of [['[data-flow]',surface],['[data-surface]',!surface]]){
      const group=form.querySelector(selector);group.hidden=group.disabled=hidden;
    }
    for(const key of ['repeats','interval','speed','pitch','yaw','spread','rate','size','thickness','floorY','pool']){
      field(key).closest('label').hidden=surface;field(key).disabled=surface;
    }
    field('interval').disabled=surface || Number(field('repeats').value)===1;
    field('surfaceMarker').required=surface && !savedAnchor;
    form.querySelector('[data-timing]').textContent=surface?'Timing':'Emission';
    form.querySelector('[data-duration]').textContent=surface?'Spread time (s)':'Flow time per pulse (s)';
  }
  function joints(selected=''){
    const item=sources().find(i=>String(i.sceneId)===field('source').value);
    field('joint').replaceChildren(option('Object origin',''),...(item?.bones??[]).map(b=>option(b.name,b.name)));
    field('joint').value=selected;field('joint').disabled=!item?.bones;
  }
  function values(c){
    for(const key of Object.keys(liquidDefaults)){
      if(['origin','source','joint','pool'].includes(key))continue;
      field(key).value=c[key];
    }
    field('source').value=c.source;joints(c.joint);
    ['x','y','z'].forEach((k,i)=>field(k).value=c.origin[i]);
    field('pool').checked=c.pool;field('interval').disabled=c.repeats===1;
    field('marker').value='';message.textContent='';
  }
  function load(){
    const c=clips().find(c=>c.id===Number(field('clip').value));
    savedAnchor=c?.surfaceAnchor;
    field('example').value=savedAnchor?'surface':'flow';field('remove').disabled=!c;
    field('surfaceMarker').replaceChildren(option(savedAnchor?'Saved point · '+savedAnchor.name:'Choose marker…',''),...markers().map(n=>option(n,n)));
    field('surfaceRadius').value=c?.surfaceRadius??.3;
    values(c??{...liquidDefaults,start:now()});
    mode();
  }
  function open(id){
    field('clip').replaceChildren(option('New liquid effect',''),...clips().filter(c=>c.location===location()).map(c=>option(c.name,c.id)));
    field('source').replaceChildren(option('Fixed in world',''),...sources().map(i=>option(i.kind+' · '+i.sceneId,i.sceneId)));
    field('marker').replaceChildren(option('Choose marker…',''),...markers().map(n=>option(n,n)));
    field('clip').value=id??'';load();dialog.showModal();
  }
  field('clip').onchange=load;
  field('source').onchange=()=>joints();
  field('repeats').oninput=()=>field('interval').disabled=Number(field('repeats').value)===1;
  field('example').onchange=()=>{
    const settings={...liquidDefaults,...examples[field('example').value]};
    for(const key of ['name','duration','repeats','interval','speed','pitch','yaw','spread','rate','size','thickness','color'])field(key).value=settings[key];
    mode();
  };
  field('marker').onchange=()=>{
    if(!field('marker').value)return;
    try{
      const {source,joint,origin}=resolveMarker(field('marker').value,field('joint').value,field('source').value);
      field('source').value=source;joints(joint);['x','y','z'].forEach((k,i)=>field(k).value=origin[i]);
      message.textContent='';
    }catch(e){message.textContent=e.message;}
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const effect=Object.fromEntries(Object.keys(liquidLimits).map(k=>[k,Number(field(k).value)]));
    Object.assign(effect,{name:field('name').value.trim(),source:field('source').value,joint:field('joint').value,
      origin:['x','y','z'].map(k=>Number(field(k).value)),color:field('color').value,pool:field('pool').checked});
    if(field('example').value==='surface'){
      effect.surfaceAnchor=savedAnchor??null;effect.surfaceMarker=field('surfaceMarker').value;
      effect.surfaceRadius=Number(field('surfaceRadius').value);
    }else effect.surfaceAnchor=null;
    try{save(effect,Number(field('clip').value)||undefined);dialog.close();}catch(error){message.textContent=error.message;}
  };
  field('remove').onclick=()=>{remove(Number(field('clip').value));dialog.close();};
  field('cancel').onclick=()=>dialog.close();
  return {open};
}
