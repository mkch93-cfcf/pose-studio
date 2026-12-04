import {Color, DodecahedronGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Quaternion, Vector3} from 'three';
import {fps,interpolateAsset} from './animation.js';
import {createSurfaceSpill} from './surface-spill.js';
import {readMarks} from './surface-marks.js';

const up=new Vector3(0,1,0),one=new Vector3(1,1,1);
export const liquidDefaults={name:'Liquid flow',origin:[0,.9,0],source:'',joint:'',start:0,duration:2,
  repeats:1,interval:1,speed:2,pitch:-25,yaw:0,spread:9,rate:55,size:.016,thickness:.25,
  color:'#63afcc',pool:true,floorY:0};
export const liquidLimits={start:[0,86400],duration:[1/fps,600],repeats:[1,100],interval:[1/fps,600],
  speed:[0,25],pitch:[-90,90],yaw:[-360,360],spread:[0,85],rate:[1,240],size:[.002,.12],
  thickness:[0,1],floorY:[-100,100]};
export const emissionEnd=c=>c.start+c.duration+(c.repeats-1)*c.interval;
export function readLiquids(list=[]){
  if(!Array.isArray(list)||list.length>48)throw Error('A scene supports up to 48 liquid effects.');
  const ids=new Set();
  return list.map(c=>{
    if(!c || !Number.isSafeInteger(c.id)||c.id<1||ids.has(c.id))throw Error('Invalid liquid effect ID.');
    ids.add(c.id);
    if(typeof c.name!=='string'||!c.name.trim()||c.name.length>64 ||
      !['studio','bedroom','photo','prison'].includes(c.location) || typeof c.source!=='string' ||
      (c.source && !/^[1-9]\d*$/.test(c.source)) || typeof c.joint!=='string' || c.joint.length>64 || (c.joint&&!c.source) ||
      typeof c.pool!=='boolean'||!/^#[\da-f]{6}$/i.test(c.color) || !Array.isArray(c.origin) ||
      c.origin.length!==3 || !c.origin.every(n=>Number.isFinite(n)&&Math.abs(n)<=100))throw Error('Invalid liquid source or appearance.');
    for(const [key,[min,max]] of Object.entries(liquidLimits)){
      if(!Number.isFinite(c[key])||c[key]<min||c[key]>max)throw Error(key+' must be between '+min+' and '+max+'.');
    }
    if(!Number.isInteger(c.repeats) || (c.repeats>1 && c.interval<c.duration))
      throw Error('Use a whole pulse count and a repeat interval at least as long as a pulse.');
    if(c.surfaceAnchor!=null){
      if(typeof c.surfaceAnchor.name!=='string' || !Number.isFinite(c.surfaceRadius) || c.surfaceRadius<.001 || c.surfaceRadius>10)
        throw Error('A surface spill needs a reference marker and a spread radius between 0.001 and 10 meters.');
      if(!Array.isArray(c.surfaceMetric)||c.surfaceMetric.length!==9||!c.surfaceMetric.every(Number.isFinite))
        throw Error('Invalid surface spill scale.');
      return {...c,origin:[...c.origin],surfaceMetric:[...c.surfaceMetric],surfaceAnchor:readMarks([c.surfaceAnchor])[0],repeats:1};
    }
    return {...c,origin:[...c.origin]};
  });
}

// Evaluate the nozzle at birth time without moving the live actor or playhead.
export function nozzleSampler(item,clip,track){
  if(!clip.source)return ()=>new Matrix4();
  if(!item)return ()=>null;
  const node=clip.joint?item.map?.[clip.joint]:item.group;
  if(!node)return ()=>null;
  if(!track.length){node.updateWorldMatrix(true,false);const m=node.matrixWorld.clone();return ()=>item.group.visible?m:null;}
  const chain=[];
  for(let b=node;b!==item.group;b=b.parent)chain.unshift(b);
  let index=0,priorFrame=-1;
  return frame=>{
    if(frame<priorFrame)index=0;
    priorFrame=frame;
    while(index<track.length-1 && track[index].frame<frame)index++;
    const b=track[index],a=track[index-1];
    const v=!a || frame>=b.frame?b.asset: a.asset && interpolateAsset(a.asset,b.asset,(frame-a.frame)/(b.frame-a.frame));
    if(!v?.visible)return null;
    const m=new Matrix4().compose(new Vector3(...v.position),new Quaternion(...v.rotation),new Vector3(...v.scale));
    for(const bone of chain){
      const saved=v.bones?.[bone.name];
      if(!saved){bone.updateMatrix();m.multiply(bone.matrix);continue;}
      const p=new Vector3(...saved.p);
      if(item.legacyRest)p.sub(item.legacyRest[bone.name]).add(item.rest[bone.name]);
      m.multiply(new Matrix4().compose(p,new Quaternion(...saved.q),one));
    }
    return m;
  };
}

// Sample evenly within each on-period, including very short individual pump strokes.
export function liquidDrops(c,nozzle){
  let seed=(Math.imul(c.id,2654435761)>>>0);
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const count=Math.min(Math.floor(1800/c.repeats),Math.max(1,Math.ceil(c.rate*c.duration)));
  const drops=[],rad=Math.PI/180;
  const direction=new Vector3(Math.sin(c.yaw*rad)*Math.cos(c.pitch*rad),Math.sin(c.pitch*rad),Math.cos(c.yaw*rad)*Math.cos(c.pitch*rad));
  const tangent=new Vector3(1,0,0);
  if(Math.abs(direction.x)>.9)tangent.set(0,0,1);
  tangent.cross(direction).normalize();
  const bitangent=direction.clone().cross(tangent);
  for(let pulse=0;pulse<c.repeats;pulse++)for(let i=0;i<count;i++){
    const born=c.start+pulse*c.interval+i/count*c.duration;
    const source=nozzle(born*fps);
    if(!source)continue;
    const p=new Vector3(...c.origin).applyMatrix4(source);
    const angle=2*Math.PI*random(),cone=Math.tan(c.spread*rad)*Math.sqrt(random());
    const v=direction.clone().addScaledVector(tangent,cone*Math.cos(angle)).addScaledVector(bitangent,cone*Math.sin(angle))
      .transformDirection(source).multiplyScalar(c.speed*(.94+.12*random()));
    const size=c.size*(.8+.4*random());
    const flight=p.y<c.floorY?0:(v.y+Math.sqrt(v.y*v.y+19.62*(p.y-c.floorY)))/9.81;
    const x=p.x+flight*v.x,z=p.z+flight*v.z;
    drops.push({born,p,v,size,flight,x,z,volume:size**3*c.rate*c.duration/count});
  }
  return drops;
}

export function sampleLiquid(c,drops,seconds,onDrop,onPool){
  const pools=new Map(),cell=Math.max(.045,c.size*8);
  for(const d of drops){
    const age=seconds-d.born;
    if(age<0)break;
    if(age<d.flight){onDrop(d,age);continue;}
    if(!c.pool)continue;
    const key=Math.floor(d.x/cell)+','+Math.floor(d.z/cell);
    const group=pools.get(key)??{x:0,z:0,area:0,volume:0};
    const settled=1-Math.exp(-(age-d.flight)*4/(1+7*c.thickness));
    group.area+=d.volume/(.002+c.thickness*.012)*(.12+.88*settled);
    group.x+=d.x*d.volume;group.z+=d.z*d.volume;group.volume+=d.volume;
    pools.set(key,group);
  }
  for(const p of pools.values())onPool(p.x/p.volume,p.z/p.volume,Math.sqrt(p.area/Math.PI));
}

export function createLiquids(scene,{items,trackFor,location,surfaceTarget}){
  const entries=new Map(),shape=new DodecahedronGeometry(1,0),dummy=new Object3D();
  function dispose(entry){
    if(entry.clip.surfaceAnchor){entry.patch?.dispose();return;}
    entry.mesh.removeFromParent();entry.mesh.dispose();entry.mesh.material.dispose();
  }
  function restore(list){
    for(const e of entries.values())dispose(e);
    entries.clear();
    for(const clip of list){
      if(clip.surfaceAnchor){entries.set(clip.id,{clip});continue;}
      const material=new MeshStandardMaterial({color:new Color(clip.color),flatShading:true,roughness:.2});
      const mesh=new InstancedMesh(shape,material,1800);
      mesh.frustumCulled=false;mesh.count=0;mesh.raycast=()=>{};
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);scene.add(mesh);
      entries.set(clip.id,{clip,mesh});
    }
  }
  function draw(frame){
    for(const e of entries.values()){
      const {clip:c,mesh}=e;
      if(c.surfaceAnchor){
        const active=c.location===location(),a=c.surfaceAnchor;
        const target=active?surfaceTarget(a.target):null;
        if(e.root!==target?.root){
          e.patch?.dispose();e.patch=null;e.root=target?.root;
          const source=target?.meshes()[a.mesh];
          if(source)e.patch=createSurfaceSpill(source,c);
        }
        e.patch?.update(frame/fps,active);
        continue;
      }
      mesh.visible=c.location===location() && frame/fps>=c.start;
      if(!mesh.visible)continue;
      const item=c.source?items().find(i=>String(i.sceneId)===c.source):null;
      const track=c.source?trackFor(Number(c.source)):[];
      const node=c.joint?item?.map?.[c.joint]:item?.group;
      if(node && !track.length)node.updateWorldMatrix(true,false);
      const changed=!e.drops || item!==e.item || e.track.length!==track.length ||
        track.some((k,i)=>k.frame!==e.track[i].frame||k.asset!==e.track[i].asset) ||
        (!track.length && node && (!e.matrix?.equals(node.matrixWorld)||e.visible!==item.group.visible));
      if(changed){
        e.drops=liquidDrops(c,nozzleSampler(item,c,track));e.track=track;e.item=item;
        e.matrix=node?.matrixWorld.clone();e.visible=item?.group.visible;
      }
      if(!changed && e.frame===frame)continue;
      e.frame=frame;mesh.count=0;
      const stamp=()=>{dummy.updateMatrix();mesh.setMatrixAt(mesh.count++,dummy.matrix);};
      sampleLiquid(c,e.drops,frame/fps,(d,t)=>{
        dummy.position.copy(d.p).addScaledVector(d.v,t);dummy.position.y-=4.905*t*t;
        const velocity=d.v.clone();velocity.y-=9.81*t;
        const length=velocity.length();
        dummy.quaternion.identity();
        if(length>.0001)dummy.quaternion.setFromUnitVectors(up,velocity.divideScalar(length));
        dummy.scale.set(d.size,d.size*(1+Math.min(4,length*(.4+c.thickness))),d.size);stamp();
      },(x,z,r)=>{
        dummy.position.set(x,c.floorY+.001,z);dummy.rotation.set(0,Math.sin(x*4+z*7)*2,0);
        dummy.scale.set(r*1.12,.001+c.size*c.thickness*.24,r);stamp();
      });
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  return {draw,restore,snapshot:()=>Array.from(entries.values(),({clip})=>({...clip,origin:[...clip.origin],
    ...(clip.surfaceAnchor && {surfaceMetric:[...clip.surfaceMetric],surfaceAnchor:{...clip.surfaceAnchor,weights:[...clip.surfaceAnchor.weights]}})}))};
}
