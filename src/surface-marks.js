import {
  CanvasTexture, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, ShaderMaterial, SkinnedMesh,
  Sprite, SpriteMaterial, SRGBColorSpace, Triangle, Vector3
} from 'three';

export const markControls=`
<section id="surface-marks" aria-label="Surface marks" hidden>
<label>Mark type<select id="mark-kind"><option value="paint">Surface marks</option><option value="reference">AI reference marker (asset)</option><option value="location">AI reference marker (location)</option></select></label>
<div id="reference-controls" hidden>
<label>Reference marker<select id="reference-select"></select></label>
<label>Marker name<input id="reference-name" maxlength="48" autocomplete="off"></label>
<small id="reference-position"></small>
<div class="row"><button id="reference-place" aria-pressed="false">Place marker</button><button id="reference-remove" disabled>Remove</button></div>
</div><div id="paint-controls">
<label id="entry-marks-control" hidden><input id="entry-marks" type="checkbox"> Show character entry marks</label>
<div id="entry-mark-style" hidden>
  <label><input id="entry-mark-through" type="checkbox"> Show marks through other assets</label>
  <label>Entry mark color <input id="entry-mark-color" type="color" value="#ff5934"></label>
  <label>Radius beyond contact edge <output id="entry-mark-radius-value">12 mm</output>
    <input id="entry-mark-radius" type="range" min="0" max="100" step="1" value="12"></label>
</div>
<label>Scene marks<select id="mark-select"><option value="">New mark</option></select></label>
<label>RGB color <input id="mark-color" type="color" value="#ff5246"></label>
<label>Radius <output id="mark-radius-value">30 mm</output>
  <input id="mark-radius" type="range" min="10" max="100" value="30" step="1"></label>
<label>Edge fade <output id="mark-fade-value">70%</output>
  <input id="mark-fade" type="range" min="0" max="100" value="70" step="1"></label>
<div class="row"><button id="mark-place" aria-pressed="false">Place mark</button>
<button id="mark-remove" disabled>Remove mark</button></div></div></section>`;

export function readMarks(value=[]){
  if(!Array.isArray(value))throw Error('Invalid surface marks');
  const names=new Set();
  for(const mark of value){
    if(!mark || typeof mark.target!=='string' || !Number.isSafeInteger(mark.mesh) || mark.mesh<0 ||
      !Number.isSafeInteger(mark.face) || mark.face<0 || !Array.isArray(mark.weights) ||
      (mark.instance!==undefined && (!Number.isSafeInteger(mark.instance)||mark.instance<0)) ||
      mark.weights.length!==3 || !mark.weights.every(w=>Number.isFinite(w)&&w>=-.0001&&w<=1.0001) ||
      Math.abs(mark.weights.reduce((a,b)=>a+b,0)-1)>.001)throw Error('Invalid surface mark');
    if(mark.name!==undefined){
      if(typeof mark.name!=='string'||!mark.name.trim()||mark.name!==mark.name.trim()||mark.name.length>48||
        names.has(mark.name.toLowerCase())||![1,-1].includes(mark.side)||
        (mark.markerType!==undefined && !['asset','location'].includes(mark.markerType)))throw Error('Invalid reference marker');
      names.add(mark.name.toLowerCase());
    }else if(!/^#[a-f0-9]{6}$/i.test(mark.color) || !Number.isInteger(mark.radius) || mark.radius<10 || mark.radius>100 ||
      !Number.isInteger(mark.fade) || mark.fade<0 || mark.fade>100)throw Error('Invalid surface mark');
  }
  return value.map(mark=>({...mark,weights:[...mark.weights]}));
}

// Sample the same deformed triangle used by Three's raycaster, in world metres.
export function surfaceFrame(mesh,mark,center,normal){
  const {index,attributes}=mesh.geometry;
  const first=3*mark.face;
  if(first+2>=(index?.count??attributes.position.count))return false;
  const vertices=[new Vector3(),new Vector3(),new Vector3()];
  const world=mesh.matrixWorld.clone();
  if(mesh.isInstancedMesh){
    if(mark.instance===undefined||mark.instance>=mesh.count)return false;
    const instance=new Matrix4();
    mesh.getMatrixAt(mark.instance,instance);
    world.multiply(instance);
  }
  vertices.forEach((v,i)=>{
    mesh.getVertexPosition(index?index.getX(first+i):first+i,v).applyMatrix4(world);
  });
  center.set(0,0,0);
  vertices.forEach((v,i)=>center.addScaledVector(v,mark.weights[i]));
  Triangle.getNormal(...vertices,normal);
  return normal.lengthSq()>.5;
}

function projectMark(mark,meshes){
  const anchor=meshes[mark.mesh];
  if(!anchor)return ()=>{};
  const uniforms={
    center:{value:new Vector3()},axis:{value:new Vector3()},ink:{value:new Color()},
    radius:{value:.03},fade:{value:.7}
  };
  const material=new ShaderMaterial({uniforms,transparent:true,side:DoubleSide,forceSinglePass:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      varying vec3 surfacePoint;
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      void main(){
        #include <morphinstance_vertex>
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec4 local=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          local=instanceMatrix*local;
        #endif
        surfacePoint=(modelMatrix*local).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*local;
      }`,
    fragmentShader:`
      varying vec3 surfacePoint;
      uniform vec3 center,axis,ink;
      uniform float radius,fade;
      void main(){
        vec3 delta=surfacePoint-center;
        float depth=dot(delta,axis);
        float r=length(delta-depth*axis)/radius;
        vec3 normal=cross(dFdx(surfacePoint),dFdy(surfacePoint));
        if(!gl_FrontFacing)normal=-normal;
        if(r>=1. || abs(depth)>=radius || dot(normal,axis)<=0.)discard;
        float feather=max(fade,clamp(fwidth(r),0.0001,1.));
        float alpha=(1.-smoothstep(1.-feather,1.,r))*(1.-smoothstep(.8,1.,abs(depth)/radius));
        gl_FragColor=vec4(ink,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const variants=new Map([[DoubleSide,material]]);
  function matchSide(original){
    if(!variants.has(original.side)){
      const variant=material.clone();
      variant.side=original.side;
      variant.uniforms=uniforms;
      variants.set(original.side,variant);
    }
    return variants.get(original.side);
  }
  let sampledFrame=-1;
  const overlays=meshes.map(source=>{
    const paint=Array.isArray(source.material)?source.material.map(matchSide):matchSide(source.material);
    let overlay;
    if(source.isSkinnedMesh){
      overlay=new SkinnedMesh(source.geometry,paint);
      overlay.bindMode=source.bindMode;
      overlay.bind(source.skeleton,source.bindMatrix);
    }else if(source.isInstancedMesh){
      overlay=new InstancedMesh(source.geometry,paint,0);
      overlay.instanceMatrix=source.instanceMatrix;
      overlay.count=source.count;
      overlay.morphTexture=source.morphTexture;
    }else overlay=new Mesh(source.geometry,paint);
    overlay.morphTargetInfluences=source.morphTargetInfluences;
    overlay.frustumCulled=source.frustumCulled && !source.isSkinnedMesh;
    overlay.userData.surfaceOverlay=true;
    overlay.raycast=()=>{};
    overlay.renderOrder=1;
    overlay.onBeforeRender=(renderer,scene,camera,geometry,activeMaterial)=>{
      if(sampledFrame!==renderer.info.render.frame){
        const valid=surfaceFrame(anchor,mark,uniforms.center.value,uniforms.axis.value);
        uniforms.radius.value=valid?mark.radius/1000:-1;
        uniforms.fade.value=mark.fade/100;
        uniforms.ink.value.set(mark.color);
        sampledFrame=renderer.info.render.frame;
      }
      activeMaterial.uniformsNeedUpdate=true;
    };
    source.add(overlay);
    return overlay;
  });
  return ()=>{
    overlays.forEach(o=>o.removeFromParent());
    variants.forEach(variant=>variant.dispose());
  };
}

export function surfaceMeshes(root,skip=new Set()){
  const meshes=[];
  function visit(object){
    if(skip.has(object)||object.userData.surfaceOverlay)return;
    if(object.isMesh)meshes.push(object);
    object.children.forEach(visit);
  }
  visit(root);
  return meshes;
}

function referenceLabel(name,isLocation){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  ctx.font='bold 28px sans-serif';
  canvas.width=Math.ceil(ctx.measureText(name).width)+34;canvas.height=44;
  ctx.fillStyle=isLocation?'#61441c':'#153d46';ctx.fillRect(14,0,canvas.width-14,38);
  ctx.fillStyle=isLocation?'#ffcf71':'#8ef4eb';ctx.beginPath();ctx.arc(7,37,6,0,Math.PI*2);ctx.fill();
  ctx.font='bold 28px sans-serif';ctx.fillStyle='white';ctx.fillText(name,21,29);
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;
  const sprite=new Sprite(new SpriteMaterial({map:texture,depthWrite:false,toneMapped:false,sizeAttenuation:false}));
  sprite.center.set(7/canvas.width,7/44);sprite.scale.set(canvas.width*.00055,44*.00055,1);
  sprite.raycast=()=>{};return sprite;
}

function visible(mesh){
  for(let p=mesh;p;p=p.parent)if(!p.visible)return false;
  return true;
}

export function createSurfaceMarks({targets,record,status,scene,location}){
  const el=id=>document.getElementById('mark-'+id);
  const select=el('select'),color=el('color'),radius=el('radius'),fade=el('fade'),place=el('place');
  let marks=[],placing=false;
  const kind=el('kind'),ref=document.getElementById('reference-select'),name=document.getElementById('reference-name'),
    refPlace=document.getElementById('reference-place'),refRemove=document.getElementById('reference-remove');
  const referenceMode=()=>kind.value!=='paint';
  const referenceType=()=>kind.value==='location'?'location':'asset';
  function listed(mark,type){
    return !!mark?.name && (mark.markerType??'asset')===type && (type!=='location'||mark.target===location());
  }
  const coordinates=document.getElementById('reference-position'),labelNormal=new Vector3();
  function nextName(){
    let n=0,candidate;
    do{
      let i=++n,s='';
      while(i){i--;s=String.fromCharCode(65+i%26)+s;i=Math.floor(i/26);}
      candidate=(referenceType()==='location'?'Location':'Mark')+s;
    }while(marks.some(m=>m.name?.toLowerCase()===candidate.toLowerCase()));
    return candidate;
  }
  function refFields(){
    const current=ref.value===''?null:marks[Number(ref.value)];
    name.value=current?.name??nextName();refRemove.disabled=!current;
    refPlace.textContent=placing && referenceMode()?'Cancel placement':current?'Reposition marker':'Place marker';
  }
  const rendered=new Map();
  function setPlacing(value){
    placing=value;
    place.setAttribute('aria-pressed',String(value && !referenceMode()));
    refPlace.setAttribute('aria-pressed',String(value && referenceMode()));
    place.textContent=value && !referenceMode()?'Cancel placement':'Place mark';
    refPlace.textContent=value && referenceMode()?'Cancel placement':ref.value===''?'Place marker':'Reposition marker';
  }
  function fields(){
    const mark=marks[Number(select.value)];
    if(select.value!=='' && mark){
      color.value=mark.color;radius.value=mark.radius;fade.value=mark.fade;
    }
    el('radius-value').textContent=radius.value+' mm';
    el('fade-value').textContent=fade.value+'%';
    el('remove').disabled=select.value==='';
  }
  function refresh(){
    const selected=select.value;
    const selectedRef=ref.value;
    const available=targets();
    for(const [mark,entry] of rendered){
      if(!marks.includes(mark)||available.get(mark.target)?.root!==entry.root){
        entry.dispose();rendered.delete(mark);
      }
    }
    for(const mark of marks){
      const target=available.get(mark.target);
      if(!target||rendered.has(mark))continue;
      const meshes=target.meshes();
      if(!mark.name){rendered.set(mark,{root:target.root,dispose:projectMark(mark,meshes)});continue;}
      const sprite=referenceLabel(mark.name,mark.markerType==='location');sprite.visible=false;scene.add(sprite);
      rendered.set(mark,{root:target.root,mesh:meshes[mark.mesh],label:target.label,sprite,dispose(){
        sprite.removeFromParent();sprite.material.map.dispose();sprite.material.dispose();
      }});
    }
    select.replaceChildren(new Option('New mark',''),...marks.flatMap((m,i)=>m.name?[]:[
      new Option((i+1)+' · '+(available.get(m.target)?.label??m.target),i)]));
    select.value=selected!==''&&marks[Number(selected)]&&!marks[Number(selected)].name?selected:'';
    ref.replaceChildren(new Option('New reference marker',''),...marks.flatMap((m,i)=>listed(m,referenceType())?[new Option(m.name,i)]:[]));
    ref.value=selectedRef!==''&&listed(marks[Number(selectedRef)],referenceType())?selectedRef:'';
    refFields();
    fields();
  }
  function settings(){return {color:color.value,radius:Number(radius.value),fade:Number(fade.value)};}
  for(const input of [color,radius,fade]){
    let editing=null;
    function apply(){
      const mark=select.value===''?null:marks[Number(select.value)];
      if(mark){
        if(editing!==mark){record();editing=mark;}
        Object.assign(mark,settings());
      }
      el('radius-value').textContent=radius.value+' mm';
      el('fade-value').textContent=fade.value+'%';
    }
    input.oninput=apply;
    input.onchange=()=>{apply();editing=null;};
  }
  select.onchange=()=>{setPlacing(false);fields();};
  kind.onchange=()=>{
    setPlacing(false);document.getElementById('paint-controls').hidden=referenceMode();
    document.getElementById('reference-controls').hidden=!referenceMode();ref.value='';refresh();
  };
  function validName(){
    const label=name.value.trim();
    if(label && label.length<=48 && !marks.some((m,i)=>String(i)!==ref.value && m.name?.toLowerCase()===label.toLowerCase()))return label;
    status('Choose a unique, nonempty marker name.');return null;
  }
  ref.onchange=()=>{setPlacing(false);refFields();};
  name.onchange=()=>{
    if(ref.value==='')return;
    const label=validName(),index=Number(ref.value);
    if(!label){refFields();return;}
    if(label!==marks[index].name){record();marks[index]={...marks[index],name:label};refresh();}
  };
  refPlace.onclick=()=>{
    if(!placing && !validName())return;
    setPlacing(!placing);if(placing)status('Click the surface for '+name.value.trim()+'.');
  };
  refRemove.onclick=()=>{
    if(ref.value==='')return;
    record();marks.splice(Number(ref.value),1);ref.value=select.value='';setPlacing(false);refresh();
  };
  place.onclick=()=>{
    setPlacing(!placing);
    if(placing){select.value='';fields();status('Click the surface to place the mark.');}
    else status('Surface mark placement canceled.');
  };
  el('remove').onclick=()=>{
    if(select.value==='')return;
    record();marks.splice(Number(select.value),1);select.value='';refresh();
  };
  return {
    get placing(){return placing;},
    startLocationPlacement(){
      kind.value='location';kind.onchange();refPlace.click();
    },
    cancelPlacement(){setPlacing(false);},
    refresh,
    updateLabels(show){
      let detail='';
      for(const [mark,entry] of rendered){
        if(!entry.sprite)continue;
        const s=entry.sprite;
        s.visible=!!(show && entry.mesh && visible(entry.mesh) && surfaceFrame(entry.mesh,mark,s.position,labelNormal));
        if(s.visible){
          if(referenceMode() && ref.value!=='' && marks[Number(ref.value)]===mark)
            detail=entry.label+' · XYZ (m) '+s.position.toArray().map(n=>n.toFixed(3)).join(', ');
          s.position.addScaledVector(labelNormal,.001*mark.side);s.updateMatrixWorld();
        }
      }
      if(coordinates.textContent!==detail)coordinates.textContent=detail;
    },
    names:(type='asset')=>marks.filter(m=>listed(m,type)).map(m=>m.name),
    resolve(name,depthMm=0){
      const mark=marks.find(m=>m.name?.toLowerCase()===name.trim().toLowerCase());
      if(!mark)throw Error('Unknown reference marker '+name+'. Inspect the scene for available names.');
      if(mark.markerType==='location' && mark.target!==location())throw Error(mark.name+' belongs to another location.');
      const entry=rendered.get(mark),mesh=entry?.mesh,position=new Vector3(),normal=new Vector3();
      if(!mesh || !visible(mesh))throw Error(mark.name+' is on an unavailable or hidden surface.');
      entry.root.updateWorldMatrix(true,false);entry.root.updateMatrixWorld(true);
      if(!surfaceFrame(mesh,mark,position,normal))throw Error(mark.name+' has no usable surface at this frame.');
      normal.multiplyScalar(mark.side);
      return {name:mark.name,markerType:mark.markerType??'asset',owner:mark.target,asset:entry.label,position:position.toArray(),normal:normal.toArray(),
        depthMm,target:position.addScaledVector(normal,-depthMm/1000).toArray()};
    },
    snapshot:()=>marks.map(mark=>({...mark,weights:[...mark.weights]})),
    restore(value){marks=value;select.value=ref.value='';setPlacing(false);refresh();},
    forget(target){marks=marks.filter(mark=>mark.target!==target);select.value=ref.value='';setPlacing(false);refresh();},
    stamp(ray){
      const candidates=[],owners=new Map();
      for(const [key,target] of targets()){
        target.meshes().forEach((mesh,index)=>{
          for(let p=mesh;p;p=p.parent)if(!p.visible)return;
          if(mesh.isSkinnedMesh)mesh.computeBoundingSphere();
          candidates.push(mesh);owners.set(mesh,{target:key,mesh:index});
        });
      }
      const hit=ray.intersectObjects(candidates,false)[0];
      if(!hit?.barycoord){status('Click a visible surface to place the mark.');return;}
      const anchor={...owners.get(hit.object),face:hit.faceIndex,instance:hit.instanceId,weights:hit.barycoord.toArray()};
      if(referenceMode()){
        const type=referenceType();
        if((type==='location')!==(anchor.target===location())){
          status(type==='location'?'Click a visible surface of the location, such as its floor.':'Click an asset surface. For the room or floor, choose AI reference marker (location).');
          return;
        }
        const label=validName();if(!label)return;
        const normal=new Vector3();
        if(!surfaceFrame(hit.object,anchor,new Vector3(),normal)){status('Choose a surface with a defined normal.');return;}
        const index=ref.value===''?marks.length:Number(ref.value);
        record();marks[index]={...anchor,name:label,markerType:type,side:normal.dot(ray.ray.direction)>0?-1:1};
        setPlacing(false);refresh();ref.value=String(index);refFields();status(label+' placed.');return;
      }
      record();marks.push({...anchor,...settings()});
      setPlacing(false);refresh();select.value=String(marks.length-1);fields();status('Surface mark placed.');
    }
  };
}
