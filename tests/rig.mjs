import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Box3,BufferAttribute,BufferGeometry,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {Figure} from '../src/rig.js';
import {femaleModelPoses} from '../src/female-model-poses.js';
import {bakeMotion,motionPresets} from '../src/motion-presets.js';
import {createSceneTools} from '../src/scene-tools.js';
import {limbGoal,solveLimbGoal} from '../src/contact-target.js';
for(const kind of ['female','male']){
 const f=new Figure(kind,0);assert.equal(f.bones.length,24);
 const w=f.geometry.attributes.skinWeight;
 for(let i=0;i<w.count;i++)assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-5);
 for(const preset of ['standing','walking','running','sitting','supine']){
  f.preset(preset);f.mesh.skeleton.update();
  for(let i=0;i<f.geometry.attributes.position.count;i+=17){const v=new Vector3().fromBufferAttribute(f.geometry.attributes.position,i);f.mesh.applyBoneTransform(i,v);assert.ok(v.toArray().every(Number.isFinite));}
 }
 f.preset('standing');const before=f.snapshot();const target=f.map.L_wrist.getWorldPosition(new Vector3()).add(new Vector3(0,.1,.15));f.solve('L_hand',target);assert.ok(f.map.L_wrist.getWorldPosition(new Vector3()).distanceTo(target)<.08,'reachable hand target');
 f.restore(before);assert.deepEqual(f.snapshot(),before);
}
console.log('Rig weights, deformation finiteness, IK and pose round-trip passed.');

// Exercise the real scan without a browser image decoder. Its mesh has one
// indexed triangle primitive with tightly packed POSITION and index accessors.
function loadGeometry(name){
  const glb=fs.readFileSync(new URL('../glb_assets/'+name,import.meta.url));
  const jsonEnd=20+glb.readUInt32LE(12);
  const asset=JSON.parse(glb.subarray(20,jsonEnd));
  const primitive=asset.meshes[0].primitives[0];
  function arrayFor(id,Type,components){
    const accessor=asset.accessors[id], view=asset.bufferViews[accessor.bufferView];
    const offset=glb.byteOffset+jsonEnd+8+(view.byteOffset||0)+(accessor.byteOffset||0);
    return new Type(glb.buffer,offset,accessor.count*components);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(arrayFor(primitive.attributes.POSITION,Float32Array,3),3));
  if(primitive.attributes.NORMAL!==undefined)
    geometry.setAttribute('normal',new BufferAttribute(arrayFor(primitive.attributes.NORMAL,Float32Array,3),3));
  geometry.setIndex(new BufferAttribute(arrayFor(primitive.indices,Uint32Array,1),1));
  return geometry;
}
const geometry=loadGeometry("tripo-h3-1-image-to-3d-20261120163652.glb");
const femaleScan=new Mesh(geometry,new MeshStandardMaterial());
const female=new Figure('female',-.8,femaleScan);
const proxy=female.pickMesh;
assert.ok(proxy.geometry.index.count < geometry.index.count/20);
const weights=geometry.attributes.skinWeight;
for(let i=0;i<weights.count;i++){
  assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<1e-5);
}
const stand=female.snapshot();
const nearToe=female.map.R_toes.getWorldPosition(new Vector3()).add(new Vector3(0,.09,.1));
for(const depth of [0,.02]){
  const point=nearToe.clone().add(new Vector3(0,0,-depth));
  const goal=limbGoal(female,{limb:'R_toe',target:point.toArray()});
  solveLimbGoal(female,goal);
  assert.ok(goal.position(new Vector3()).distanceTo(point)<.001,'scan shoe tip reaches contact');
}
female.restore(stand);
// Sample the underside and tip of the scan's chin and the throat just below it.
// Compare rendered vertex positions with the rigid bone motion in world space.
for(const mesh of [female.mesh, female.pickMesh]){
  const vertices=mesh.geometry.attributes.position, samples=[];
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i), y=vertices.getY(i), z=vertices.getZ(i);
    if(Math.abs(x)>.035)continue;
    let bone;
    if(y>=1.607 && y<1.635 && z>.005)bone=female.map.head;
    else if(y>=1.59 && y<1.60 && z<-.025)bone=female.map.neck;
    else continue;
    const point=mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld);
    samples.push({i,bone,local:bone.worldToLocal(point)});
  }
  for(const bone of [female.map.head,female.map.neck])assert.ok(samples.some(s=>s.bone===bone));
  for(const [headYaw,neckPitch] of [[.65,0],[0,-.35],[-.65,.35]]){
    female.map.head.rotation.y=headYaw;
    female.map.neck.rotation.x=neckPitch;
    female.update();
    for(const {i,bone,local} of samples){
      const actual=mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld);
      assert.ok(actual.distanceTo(bone.localToWorld(local.clone()))<1e-5,'chin follows head and throat follows neck');
    }
  }
  female.restore(stand);
}
const legacy=new Figure('female',-.8);
for(const [original,scan] of [[female,femaleScan],[legacy,null]]){
  const platform=new Figure('femalePlatform',0,scan);
  const bounds=new Box3().setFromObject(platform.mesh,true);
  for(const side of ['L','R']){
    let heel=Infinity,forefoot=Infinity;
    if(scan){
      const vertices=platform.geometry.attributes.position;
      for(let i=0;i<vertices.count;i++){
        if((vertices.getX(i)>0)!==(side==='L'))continue;
        const z=vertices.getZ(i),y=vertices.getY(i);
        if(z<-.089)heel=Math.min(heel,y);
        if(z>0)forefoot=Math.min(forefoot,y);
      }
    }else{
      const [,upper,stem]=platform.map[side+'_ankle'].children.filter(x=>x.isMesh);
      forefoot=new Box3().setFromObject(upper,true).min.y;
      heel=new Box3().setFromObject(stem,true).min.y;
      bounds.expandByObject(upper,true).expandByObject(stem,true);
    }
    assert.ok(Math.abs(heel-forefoot)<.0001 && Math.abs(heel)<.0003,side+' heel and platform sit level');
  }
  assert.ok(Math.abs(bounds.max.y-bounds.min.y-1.8708)<.0001,'platform standing height in metres');
  for(const bone of original.bones){
    const lift=platform.map[bone.name].getWorldPosition(new Vector3()).y-bone.getWorldPosition(new Vector3()).y;
    assert.ok(Math.abs(lift-.0508)<.00001,bone.name+' preserves its proportions');
  }
  platform.preset('kick');
  const asset={...platform.snapshot(),id:1};
  assert.equal(readScene({version:3,assets:[asset]},original).assets[0].kind,'femalePlatform');
}
for(const figure of [female,legacy]){
  const bounds=new Box3().setFromObject(figure.mesh,true);
  for(const side of ['L','R'])for(const child of figure.map[side+'_ankle'].children){
    if(child.isMesh)bounds.expandByObject(child,true);
  }
  assert.ok(Math.abs(bounds.max.y-bounds.min.y-1.82)<.0001,'standing height in heels is 182 cm');
}
const jointHeight=name=>female.map[name].getWorldPosition(new Vector3()).y;
assert.ok(Math.abs(jointHeight('L_ankle')-.18)<1e-6,'shoe and ankle retain their height');
assert.ok(Math.abs(jointHeight('L_knee')-.545)<1e-6,'shin gains 3 cm');
assert.ok(Math.abs(jointHeight('L_hip')-1.015)<1e-6,'thigh gains 4 cm');
assert.ok(Math.abs(geometry.boundingBox.max.y-jointHeight('head')-.19)<1e-6,'head retains original length');
legacy.preset('walking');
female.restore(legacy.snapshot());
const pos=geometry.attributes.position;
for(const [side,sign] of [['L',1],['R',-1]]){
  const ankle=female.bones.indexOf(female.map[side+'_ankle']);
  const bands=[0,0,0];
  // Rear silhouette in metres at the stem, through the flare, and at the counter.
  const profile=[[.105,-.102],[.115,-.106],[.125,-.117],[.140,-.127]];
  const rear=profile.map(()=>Infinity);
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i), z=pos.getZ(i);
    if(sign*pos.getX(i)<=0 || z>-.087)continue;
    if(y>=.104 && y<=.141){
      for(const [j,[height]] of profile.entries()){
        if(Math.abs(y-height)<.001)rear[j]=Math.min(rear[j],z);
      }
    }
    if(y<.004 || y>.103)continue;
    assert.equal(geometry.attributes.skinIndex.getX(i),ankle);
    assert.equal(weights.getX(i),1);
    const radius=Math.hypot(pos.getX(i)-sign*.099,pos.getZ(i)+.098);
    assert.ok(Math.abs(radius-.0035)<1e-6,'7 mm front-set cigarette heel');
    bands[Math.floor(y/.035)]++;
  }
  assert.ok(bands.every(count=>count>10),'shaft sampled at three heights');
  profile.forEach(([,expected],j)=>assert.ok(Math.abs(rear[j]-expected)<.0025,
    side+' heel flares smoothly from the stem into the counter'));
}
let moving=0;
for(let i=0;i<pos.count;i+=127){
  const rest=new Vector3().fromBufferAttribute(pos,i);
  const displacement=female.mesh.getVertexPosition(i,new Vector3()).distanceTo(rest);
  assert.ok(Number.isFinite(displacement));
  if(displacement>.05) moving++;
}
assert.ok(moving>100,'walking pose deforms the scan');
female.restore(stand);
for(let i=0;i<pos.count;i+=977){
  assert.ok(female.mesh.getVertexPosition(i,new Vector3()).distanceTo(new Vector3().fromBufferAttribute(pos,i))<1e-5);
}
const wrist=female.map.L_wrist;
const target=wrist.getWorldPosition(new Vector3()).add(new Vector3(0,.1,.15));
female.solve('L_hand',target);
assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(target)<.08);
console.log('Default GLB weights, picking mesh, legacy pose, bind pose and IK passed.');
female.group.rotation.y=.75;
female.group.scale.set(.94,1.1,.94);
for(const pose of femaleModelPoses){
  female.preset(pose.id);
  for(const [side,{wrist}] of Object.entries(pose.arms)){
    const actual=female.map[side+'_wrist'].getWorldPosition(new Vector3());
    const relative=female.map.pelvis.worldToLocal(actual);
    assert.ok(relative.distanceTo(new Vector3(...wrist))<.025,pose.label+' wrist placement');
  }
}
female.restore(stand);
for (const side of ['L','R']) {
  female.preset('standing');
  female.group.rotation.set(.21,.73,-.12);
  female.group.scale.set(.95,1.1,.95);
  female.update();
  const hip=female.map[side+'_hip'];
  const ankle=female.map[side+'_ankle'];
  // Test near full extension at the fitted leg's length.
  const reach=female.map[side+'_knee'].position.length()+ankle.position.length();
  for(const offset of [new Vector3(0,.68,.33).setLength(.985*reach),
    new Vector3(side==='L'?.29:-.29,.67,.03).setLength(.95*reach)]) {
    const target=hip.parent.localToWorld(hip.position.clone().add(offset));
    female.solve(side+'_ankle',target);
    assert.ok(ankle.getWorldPosition(new Vector3()).distanceTo(target)<.002, 'high kick reaches front and side targets');
  }
  const toe=female.bones.indexOf(female.map[side+'_toes']);
  assert.ok(geometry.attributes.skinIndex.array.some((id,i)=>id===toe && weights.array[i]>.9),'toe handle has weighted forefoot vertices');
}
female.group.scale.setScalar(1);
female.preset('kick');
assert.ok(female.map.R_ankle.getWorldPosition(new Vector3()).y>female.map.neck.getWorldPosition(new Vector3()).y,'preset reaches head height');
console.log('Head-height kicks, rotated and scaled ankle IK, and forefoot weights passed.');

const maleGeometry=loadGeometry('male_1_mesh_textured_pbr_20261119175032.glb');
const male=new Figure('male',0,new Mesh(maleGeometry,new MeshStandardMaterial()));
const maleWeights=maleGeometry.attributes.skinWeight;
for(let i=0;i<maleWeights.count;i++) {
  assert.ok(Math.abs(maleWeights.getX(i)+maleWeights.getY(i)+maleWeights.getZ(i)+maleWeights.getW(i)-1)<1e-5);
}
assert.ok(male.pickMesh.geometry.index.count<maleGeometry.index.count/10);
const oldMale=new Figure('male',0);
oldMale.preset('walking');
male.restore(oldMale.snapshot());
const malePos=maleGeometry.attributes.position;
let displaced=0;
for(let i=0;i<malePos.count;i+=251){
  const p=new Vector3().fromBufferAttribute(malePos,i);
  const distance=male.mesh.getVertexPosition(i,new Vector3()).distanceTo(p);
  assert.ok(Number.isFinite(distance));
  if(distance>.05) displaced++;
}
assert.ok(displaced>100);
male.preset('standing');
const maleTarget=male.map.L_wrist.getWorldPosition(new Vector3()).add(new Vector3(0,.1,.15));
male.solve('L_hand',maleTarget);
assert.ok(male.map.L_wrist.getWorldPosition(new Vector3()).distanceTo(maleTarget)<.08);
console.log('Male GLB weights, picking mesh, legacy walking pose and hand IK passed.');
const lowMaleGeometry=loadGeometry('low-poly-male-tripo-h3-1-image-to-3d-20261120185056.glb');
const lowMale=new Figure('lowMale',0,new Mesh(lowMaleGeometry,new MeshStandardMaterial()));
for(const side of ['L','R']){
  for(const [end,joint] of [['hand','wrist'],['ankle','ankle']]){
    lowMale.preset('standing');
    const target=lowMale.map[side+'_'+joint].getWorldPosition(new Vector3()).add(new Vector3(0,.1,.1));
    lowMale.solve(side+'_'+end,target);
    assert.ok(lowMale.map[side+'_'+joint].getWorldPosition(new Vector3()).distanceTo(target)<.08);
  }
}
for(const seated of [female,male,lowMale,new Figure('female',0),new Figure('male',0)]){
  seated.group.scale.set(.96,1.1,.96);
  seated.preset('standing');
  const world=name=>seated.map[name].getWorldPosition(new Vector3());
  const heights=['L','R'].map(side=>world(side+'_toes').y);
  seated.preset('sitting');
  for(const [i,side] of ['L','R'].entries()){
    const hip=world(side+'_hip'),knee=world(side+'_knee'),ankle=world(side+'_ankle');
    assert.ok(knee.z>hip.z+.3 && Math.abs(knee.y-hip.y)<.04,'seated thigh extends forward');
    assert.ok(ankle.y<knee.y-.3,'seated shin points down');
    assert.ok(Math.abs(world(side+'_toes').y-heights[i])<1e-5,'foot retains standing floor height');
  }
}
console.log('Seated pose leg direction and floor contact passed for both scans and fallbacks.');

import {readScene} from '../src/scene-state.js';
const hunyuanGeometry=loadGeometry('hunyuan-low-poly-male.glb');
const hunyuan=new Figure('hunyuanMale',0,new Mesh(hunyuanGeometry,new MeshStandardMaterial()));
// Run a sparse model response through the public tool on each actual scan.
for(const actor of [female,male,lowMale,hunyuan]){
  actor.preset('standing');
  const original=actor.snapshot();
  actor.sceneId=1;
  const tools=createSceneTools({items:()=>[actor],busy:()=>false,timeline:{insertSamples:(_,s)=>s}});
  const keys=tools.execute('create_animation',{id:'1',poses:[
    {offsetFrame:0,position:[1,0,0]},{offsetFrame:60,position:[3,0,0]},{offsetFrame:75}
  ]});
  assert.deepEqual(keys.at(-1).asset,keys.at(-2).asset,'arrives and holds');
  const planted=new Set(),forwardSwings=new Set();
  let prior;
  for(const key of keys.filter(k=>k.frame<=60)){
    actor.restore(key.asset);
    const world=name=>actor.map[name].getWorldPosition(new Vector3());
    const ankles=['L','R'].map(side=>world(side+'_ankle'));
    for(const [s,side] of ['L','R'].entries()){
      const wrist=world(side+'_wrist'),shoulder=world(side+'_shoulder');
      assert.ok(shoulder.y-wrist.y>.38 && Math.abs(shoulder.z-wrist.z)<.14,'relaxed arm alongside body');
      if(ankles[1-s].x-ankles[s].x>.12 && wrist.x-shoulder.x>.065)forwardSwings.add(side);
      if(prior && ankles[s].distanceTo(prior[s])<.003 && ankles[1-s].distanceTo(prior[1-s])>.035)
        planted.add(side);
    }
    prior=ankles;
  }
  assert.equal(planted.size,2,'both feet take a supporting step');
  assert.equal(forwardSwings.size,2,'each arm swings forward with the opposite foot');
  actor.restore(original);
  const jump=tools.execute('create_animation',{id:'1',movement:'jump',jumpHeight:.25,
    poses:[{offsetFrame:0,position:[0,0,0]},{offsetFrame:48,position:[0,0,.6]}],
    performance:[{offsetFrame:24,joints:[{joint:'head',yaw:15},{joint:'pelvis',yaw:5}]}]});
  const feet=key=>{
    actor.restore(key.asset);
    return ['L','R'].map(s=>actor.map[s+'_ankle'].getWorldPosition(new Vector3()));
  };
  const start=feet(jump[0]),finish=feet(jump.at(-1)),peak=feet(jump.find(k=>k.frame===24));
  for(let s=0;s<2;s++){
    assert.ok(peak[s].y>start[s].y+.23,'both feet clear the floor at the apex');
    assert.ok(finish[s].distanceTo(start[s].clone().add(new Vector3(0,0,.6)))<.003,'lands on the waypoint');
  }
  actor.restore(original);
}
console.log('Waypoint gait, arm counter-swing, foot plants and arrival hold passed on all four scan rigs.');
for(const figure of [female,male,lowMale,hunyuan,legacy,oldMale]){
  figure.preset('standing');
  const initial=figure.snapshot();
  figure.group.scale.set(.93,1.12,.93);
  figure.group.rotation.y=-.9;
  figure.map.pelvis.rotation.y=1.6;
  figure.map.spine3.rotation.y=-.24;
  figure.update();
  for(const [side,sign] of [['L',1],['R',-1]]){
    const hip=figure.map[side+'_hip'], knee=figure.map[side+'_knee'];
    const waist=figure.map.pelvis.localToWorld(new Vector3(sign*.16,.12,.055));
    const elbow=figure.map[side+'_elbow'], wrist=figure.map[side+'_wrist'];
    const chest=figure.map.spine3;
    const elbowX=()=>sign*chest.worldToLocal(elbow.getWorldPosition(new Vector3())).x;
    figure.solve(side+'_hand',waist);
    assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(waist)<.002,'wrist reaches waist on rotated rig');
    assert.ok(elbowX()>sign*chest.worldToLocal(wrist.getWorldPosition(new Vector3())).x+.05,'elbow flares outward');
    const inwardPole=chest.localToWorld(new Vector3(-sign*.7,-.1,-.06));
    figure.solve(side+'_hand',waist,inwardPole);
    assert.ok(elbowX()>=-1e-7,'inward elbow drag stops at torso midline');
    assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(waist)<.002,'elbow swivel keeps wrist at waist');
    const rest=knee.position.clone().normalize();
    hip.quaternion.setFromAxisAngle(rest,sign*2.7);
    figure.restore(figure.snapshot());
    const forward=new Vector3(0,0,1).applyQuaternion(hip.quaternion);
    assert.ok(forward.z>Math.cos(36*Math.PI/180),'standing knee faces with the rotated pelvis');
    const backward=hip.parent.localToWorld(hip.position.clone().add(new Vector3(0,.4,-.45)));
    figure.solve(side+'_ankle',backward);
    const thigh=knee.position.clone().applyQuaternion(hip.quaternion).normalize();
    assert.ok(thigh.y<0,'rear ankle drag cannot fold thigh up behind pelvis');
  }
  figure.restore(initial);
}
console.log('Pelvis-relative hip limits, waist reaches and same-side elbow swivels passed.');
for(const figure of [female,male,lowMale,hunyuan,legacy,oldMale]){
  figure.preset('standing');
  const saved=figure.snapshot();
  figure.group.rotation.y=.37;
  figure.group.scale.set(.96,1.09,.96);
  for(const side of ['L','R']){
    const hip=figure.map[side+'_hip'], knee=figure.map[side+'_knee'];
    const ankle=figure.map[side+'_ankle'], toes=figure.map[side+'_toes'];
    hip.rotation.y=side==='L'?1.2:-1.2;
    knee.rotation.set(.8,.7,-.4);
    for(const [pitch,yaw,roll] of [[0,2.9,.2],[.96,-.44,-.52],[-.5,-2.9,.8]]){
      ankle.rotation.set(pitch,yaw,roll);
      // Restoring a scene and applying a timeline sample share this path.
      figure.restore(figure.snapshot());
      const toe=knee.worldToLocal(toes.getWorldPosition(new Vector3())).sub(ankle.position);
      assert.ok(Math.abs(Math.atan2(toe.x,toe.z))<=20*Math.PI/180+1e-7,'foot follows the knee heading');
      assert.ok(Math.abs(knee.rotation.y)<.053 && Math.abs(knee.rotation.z)<.053,'knee remains a hinge');
      assert.ok(Math.abs(knee.rotation.x-.8)<1e-6,'knee retains its bend');
      const corrected=ankle.quaternion.clone();
      figure.update();
      assert.ok(corrected.angleTo(ankle.quaternion)<1e-6,'foot stays stable on subsequent frames');
    }
  }
  figure.restore(saved);
}
console.log('Knee hinge and toe heading limits passed for all four scans and both procedural rigs.');
assert.equal(hunyuan.bones.length,29);
assert.ok(hunyuan.map.penis_base.parent===hunyuan.map.pelvis);
assert.ok(hunyuan.map.penis_mid.parent===hunyuan.map.penis_base);
assert.ok(hunyuan.map.penis_tip.parent===hunyuan.map.penis_mid);
assert.ok(hunyuan.map.L_testicle.parent===hunyuan.map.pelvis);
assert.ok(hunyuan.map.R_testicle.parent===hunyuan.map.pelvis);
{
  const locked=['L_testicle','R_testicle','penis_mid','penis_tip'];
  const rigTools=createSceneTools({items:()=>[hunyuan]});
  hunyuan.sceneId=31;
  const id='31';
  const joints=rigTools.execute('inspect_joints',{id}).joints;
  const old=hunyuan.snapshot();
  const handles=hunyuan.parts.map(part=>part.userData.name);
  for(const joint of locked){
    assert.ok(!Object.hasOwn(joints,joint) && !handles.includes(joint));
    assert.throws(()=>rigTools.execute('rotate_joint',{id,joint,pitch:20}),/no independent rotation/);
    assert.throws(()=>rigTools.execute('stage_figure',{id,joints:[{joint,yaw:30}]}),/no independent rotation/);
    old.bones[joint].q=[.5,0,0,Math.sqrt(.75)];
  }
  assert.ok(handles.includes('penis_base') && Object.hasOwn(joints,'penis_base'));
  hunyuan.restore(old);
  for(const joint of [...locked,'penis_base'])assert.deepEqual(hunyuan.map[joint].quaternion.toArray(),[0,0,0,1]);
}
const hunyuanWeights=hunyuanGeometry.attributes.skinWeight;
const hunyuanIndex=hunyuanGeometry.attributes.skinIndex;
const hunyuanPos=hunyuanGeometry.attributes.position;
const shaftAxis=new Vector3(0,.112,.226).normalize(),shaftOrigin=new Vector3(0,.847,.148);
// The upper silhouette used to bulge near the attachment. Sample the crest
// at three stations so an isolated peak (or a flat spot) cannot return.
const dorsalAxis=new Vector3(0,shaftAxis.z,-shaftAxis.y);
for(const start of [0,.025,.055]){
  let crest=-Infinity;
  for(let i=0;i<hunyuanPos.count;i++){
    const offset=new Vector3().fromBufferAttribute(hunyuanPos,i).sub(shaftOrigin);
    const along=offset.dot(shaftAxis);
    if(along>=start && along<start+.012 && Math.abs(offset.x)<.012 && Math.abs(offset.dot(dorsalAxis))<.06)
      crest=Math.max(crest,offset.dot(dorsalAxis));
  }
  assert.ok(Math.abs(crest-.033)<.002,'upper shaft follows an even cylindrical profile');
}
const oldTip=new Vector3(-.0003576863,.9593432546,.3735283315);
const tipOnMesh=new Vector3().fromBufferAttribute(hunyuanPos,4257);
// Replay the two reported base rotations. Compare the exposed surface with
// rigid rotation about the actual pivot, including the sculpted ventral patch.
const savedBase=hunyuan.snapshot();
const baseJoint=hunyuan.map.penis_base,restPivot=baseJoint.getWorldPosition(new Vector3());
for(const q of [[.54909109,.01815659,.07913022,.83180991],[-.30102470,-.04626055,.06271089,.95042698]]){
  baseJoint.quaternion.fromArray(q).normalize();
  hunyuan.update();
  let checked=0;
  for(let i=0;i<hunyuanPos.count;i++){
    const point=new Vector3().fromBufferAttribute(hunyuanPos,i);
    if(point.z<.171 || point.y<.81 || point.y>.97 || Math.abs(point.x)>.05)continue;
    const expected=point.sub(restPivot).applyQuaternion(baseJoint.quaternion).add(restPivot);
    assert.ok(hunyuan.mesh.getVertexPosition(i,new Vector3()).distanceTo(expected)<.0001,'shaft and underside follow base within 0.1 mm');
    checked++;
  }
  assert.ok(checked>250);
}
hunyuan.restore(savedBase);
assert.ok(oldTip.clone().addScaledVector(shaftAxis,-.0762).distanceTo(tipOnMesh)<1e-6,'tip retracts three inches along the original centerline');
const pivot=new Vector3(0,.842,.118).addScaledVector(shaftAxis,-.0254);
assert.ok(hunyuan.map.penis_base.getWorldPosition(new Vector3()).distanceTo(pivot)<1e-6,'base pivot moves one inch toward the crotch');
assert.ok(hunyuan.map.L_testicle.getWorldPosition(new Vector3()).distanceTo(new Vector3(.016,.778,.102))<1e-6);
for(let i=0;i<hunyuanWeights.count;i++){
  assert.ok(Math.abs(hunyuanWeights.getX(i)+hunyuanWeights.getY(i)+hunyuanWeights.getZ(i)+hunyuanWeights.getW(i)-1)<1e-5);
}
const penisNames=new Set(['penis_base','penis_mid','penis_tip']);
const penisIds=new Set([...penisNames].map(n=>hunyuan.bones.indexOf(hunyuan.map[n])));
function penisWeight(i){
  let w=0;
  for(let s=0;s<4;s++) if(penisIds.has(hunyuanIndex.getComponent(i,s))) w+=hunyuanWeights.getComponent(i,s);
  return w;
}
let shaftBound=0, tipBound=0, thighLeak=0, bellyLeak=0;
let tipIndex=0, tipZ=-Infinity;
for(let i=0;i<hunyuanPos.count;i++){
  const x=hunyuanPos.getX(i), y=hunyuanPos.getY(i), z=hunyuanPos.getZ(i);
  const w=penisWeight(i);
  if(z>.20 && Math.abs(x)<.03 && y>.84 && y<.96){if(w>.6) shaftBound++;}
  if(z>.27 && Math.abs(x)<.03 && y>.88 && y<.96){if(w>.8) tipBound++; if(z>tipZ){tipZ=z;tipIndex=i;}}
  if(Math.abs(x)>.08 && y>.65 && y<.95 && w>.15) thighLeak++;
  if(y>1.05 && y<1.2 && z<.15 && w>.05) bellyLeak++;
}
assert.ok(shaftBound>80,'shaft vertices follow the new chain');
let midFull=0, midCount=0;
for(let i=0;i<hunyuanPos.count;i++){
  const relative=new Vector3().fromBufferAttribute(hunyuanPos,i).sub(shaftOrigin);
  const distance=relative.dot(shaftAxis);
  if(distance>.072 && distance<.105 && relative.addScaledVector(shaftAxis,-distance).length()<.045){
    midCount++; if(penisWeight(i)>.98)midFull++;
  }
}
assert.ok(midCount>50 && midFull===midCount,'mid-shaft vertices are fully weighted to the chain');
assert.ok(tipBound>10,'tip vertices follow the tip bones');
assert.equal(thighLeak,0,'thighs keep their original weights');
assert.equal(bellyLeak,0,'abdomen keeps its original weights');
// Check the subdivided ventral glans edge loops: midline frenulum ridge projects
// outward beyond the flanking para-frenular sulci, and the flanking ventral glans
// lobes rise on both sides in bilateral symmetry.
{
  const base=new Vector3(0,.847,.148), tip=new Vector3(0,.959,.374);
  const axis=tip.clone().sub(base), axisLen=axis.length();
  axis.normalize();
  const ventral=new Vector3(1,0,0).cross(axis).normalize();
  assert.ok(hunyuanPos.count>13494,'ventral glans has added edge-loop vertices');
  let ridgeV=-Infinity, leftGrooveV=Infinity, rightGrooveV=Infinity, leftLobeV=-Infinity, rightLobeV=-Infinity;
  for(let i=13494;i<hunyuanPos.count;i++){
    // The distal cap translated rigidly; sample the same authored contour.
    const p=new Vector3().fromBufferAttribute(hunyuanPos,i).addScaledVector(axis,.0762);
    const rel=p.clone().sub(base);
    const u=rel.dot(axis)/axisLen, v=rel.dot(ventral);
    if(u<.82 || u>.88)continue;
    if(Math.abs(p.x)<.001)ridgeV=Math.max(ridgeV,v);
    else if(p.x>.003 && p.x<.007)leftGrooveV=Math.min(leftGrooveV,v);
    else if(p.x<-.003 && p.x>-.007)rightGrooveV=Math.min(rightGrooveV,v);
    else if(p.x>.009 && p.x<.015)leftLobeV=Math.max(leftLobeV,v);
    else if(p.x<-.009 && p.x>-.015)rightLobeV=Math.max(rightLobeV,v);
  }
  assert.ok(ridgeV>leftGrooveV+.002 && ridgeV>rightGrooveV+.002,'frenulum ridge stands proud of flanking grooves');
  assert.ok(leftLobeV>leftGrooveV+.001 && rightLobeV>rightGrooveV+.001,'flanking ventral lobes rise outside the grooves');
  assert.ok(Math.abs(leftGrooveV-rightGrooveV)<1e-4 && Math.abs(leftLobeV-rightLobeV)<1e-4,'ventral glans contours are bilaterally symmetric');
}
// Check the reshaped and rigged testicles: forward Z protrusion is retracted from
// the raw scan (~0.183 m) into a compact rounded contour (< 0.145 m).
{
  let maxSacZ=-Infinity;
  const lTestId=hunyuan.bones.indexOf(hunyuan.map.L_testicle);
  const rTestId=hunyuan.bones.indexOf(hunyuan.map.R_testicle);
  let lBound=0, rBound=0, lSample=-1, rSample=-1;
  for(let i=0;i<hunyuanPos.count;i++){
    const x=hunyuanPos.getX(i), y=hunyuanPos.getY(i), z=hunyuanPos.getZ(i);
    if(y>=.74 && y<=.805 && Math.abs(x)<.038 && z>.085)maxSacZ=Math.max(maxSacZ,z);
    let lw=0, rw=0;
    for(let s=0;s<4;s++){
      const id=hunyuanIndex.getComponent(i,s), w=hunyuanWeights.getComponent(i,s);
      if(id===lTestId)lw+=w;
      if(id===rTestId)rw+=w;
    }
    if(lw>.5){lBound++; if(y>.755 && y<.785 && x>.012 && z>.11)lSample=i;}
    if(rw>.5){rBound++; if(y>.755 && y<.785 && x<-.012 && z>.11)rSample=i;}
    if(Math.abs(x)>.08 && y>.65 && y<.95)assert.ok(lw+rw<.05,'testicle weights do not leak onto thighs');
  }
  assert.ok(Math.abs(maxSacZ-.14283344)<1e-6,'shaft shortening preserves the existing scrotal contour');
  assert.ok(lBound>40 && rBound>40 && lSample>=0 && rSample>=0,'each testicle is weighted to its own bone');
  const lRest=hunyuan.mesh.getVertexPosition(lSample,new Vector3());
  const rRest=hunyuan.mesh.getVertexPosition(rSample,new Vector3());
  hunyuan.map.L_testicle.rotation.set(.35,.25,0);
  hunyuan.update();
  hunyuan.mesh.skeleton.update();
  const lMoved=hunyuan.mesh.getVertexPosition(lSample,new Vector3());
  const rStill=hunyuan.mesh.getVertexPosition(rSample,new Vector3());
  assert.ok(lMoved.distanceTo(lRest)<1e-4 && rStill.distanceTo(rRest)<1e-4,'both lobes stay at rest relative to the pelvis');
  hunyuan.preset('standing');
  hunyuan.map.penis_mid.rotation.x=-50*Math.PI/180;
  hunyuan.update();
  hunyuan.mesh.skeleton.update();
  assert.equal(hunyuan.map.penis_mid.quaternion.w,1);
  assert.equal(hunyuan.map.penis_base.quaternion.w,1,'old mid rotations cannot drive the base');
  hunyuan.map.penis_base.rotation.x=-.35;
  hunyuan.update();
  const webLow=hunyuan.mesh.getVertexPosition(7007,new Vector3());
  const webMid=hunyuan.mesh.getVertexPosition(7005,new Vector3());
  const webHigh=hunyuan.mesh.getVertexPosition(7008,new Vector3());
  assert.ok(webMid.y>webLow.y+.006 && webHigh.y>webMid.y+.012,'ventral penoscrotal web rises monotonically without a flat gap');
  hunyuan.preset('standing');
  hunyuan.mesh.skeleton.update();
}
const restTip=hunyuan.mesh.getVertexPosition(tipIndex,new Vector3());
hunyuan.map.penis_base.rotation.set(-40*Math.PI/180,30*Math.PI/180,0);
hunyuan.update();
hunyuan.mesh.skeleton.update();
const bentTip=hunyuan.mesh.getVertexPosition(tipIndex,new Vector3());
assert.ok(bentTip.distanceTo(restTip)>.08,'bent chain moves the tip');
assert.ok(bentTip.y>restTip.y+.03,'raised chain lifts the tip');
assert.ok(Math.abs(bentTip.x-restTip.x)>.03,'side bend moves the tip sideways');
let thighMoved=0;
for(let i=0;i<hunyuanPos.count;i++){
  const x=hunyuanPos.getX(i), y=hunyuanPos.getY(i), z=hunyuanPos.getZ(i);
  if(Math.abs(x)<.1 || y<.5 || y>1.0 || z>.12) continue;
  const rest=new Vector3().fromBufferAttribute(hunyuanPos,i);
  const now=hunyuan.mesh.getVertexPosition(i,new Vector3());
  if(now.distanceTo(rest)>.008) thighMoved++;
}
assert.equal(thighMoved,0,'bending the chain does not pull the thighs');
hunyuan.preset('standing');
const femaleRig=new Figure('female',0);
function loadLegacyScene(scene){
  const loaded=readScene(scene,femaleRig);
  readScene(scene,hunyuan); // hunyuan has extra bones; they must stay optional
  const man=loaded.assets.find(a=>a.kind==='hunyuanMale');
  assert.equal(Object.keys(man.bones).length,24);
  hunyuan.restore(man);
  // After loading an old scene, new bones remain at rest.
  for(const name of ['penis_base','penis_mid','penis_tip','L_testicle','R_testicle']){
    const q=hunyuan.map[name].quaternion;
    assert.ok(Math.abs(q.x)+Math.abs(q.y)+Math.abs(q.z)<1e-6 && Math.abs(q.w-1)<1e-6);
  }
}
// Built-in 24-bone legacy scene so the rest-bone check always runs.
{
  const optional=new Set(['penis_base','penis_mid','penis_tip','L_testicle','R_testicle']);
  const snap=new Figure('hunyuanMale',0).snapshot();
  const bones=Object.fromEntries(Object.entries(snap.bones).filter(([n])=>!optional.has(n)));
  assert.equal(Object.keys(bones).length,24);
  loadLegacyScene({version:3,assets:[{...snap,id:1,bones}],active:1});
}
for(const file of ['../../comfy/forehead-stomp-2.json','../../comfy/run5/pose-v2.json']){
  const fixturePath=path.resolve(path.dirname(fileURLToPath(import.meta.url)),file);
  if(!fs.existsSync(fixturePath)){
    console.log('skipped legacy fixture (not found): '+fixturePath);
    continue;
  }
  loadLegacyScene(JSON.parse(fs.readFileSync(fixturePath,'utf8')));
}
console.log('Hunyuan penis rig, weights, deformation and legacy scene load passed.');

for(const actor of [female,male,lowMale,hunyuan]){
  for(const preset of motionPresets){
    actor.preset('standing');actor.group.scale.set(1.08,1.04,1.08);
    actor.group.position.set(.7,.15,-.3);actor.group.rotation.y=.6;actor.update();
    const before=actor.snapshot();
    const point=name=>actor.map[name].getWorldPosition(new Vector3());
    const support=(preset.side==='L'?'R':'L')+'_toes',swing=preset.side+'_ankle';
    const planted=point(support),restY=point(swing).y;
    const samples=bakeMotion(actor,preset);
    assert.deepEqual(actor.snapshot(),before);
    let clearance=0,landing=null,impactBodyY=0,firstWrist;
    for(const {frame,asset} of samples){
      actor.restore(asset);
      assert.ok(point(support).distanceTo(planted)<.012,preset.id+' planted foot on '+actor.kind);
      assert.ok(actor.bones.every(b=>b.quaternion.toArray().every(Number.isFinite)));
      const ankle=point(swing);clearance=Math.max(clearance,ankle.y-restY);
      if(frame===0)firstWrist=point(preset.side+'_wrist');
      if(frame===preset.peak && preset.category==='Punching'){
        assert.ok(firstWrist.distanceTo(point(preset.side+'_wrist'))>.14,preset.id+' wrist arc');
        assert.ok(point(preset.side+'_wrist').y<point('head').y+.04,preset.id+' wrist height');
      }
      if(frame===preset.contact){landing=ankle;impactBodyY=point('pelvis').y;}
      if(landing)assert.ok(ankle.distanceTo(landing)<.005,preset.id+' landing drift');
      if(frame===preset.contact+4)assert.ok(point('pelvis').y<impactBodyY-.004,preset.id+' delayed compression');
    }
    if(preset.category!=='Punching')assert.ok(clearance>.15,preset.id+' raised foot');
  }
}
console.log('All 11 motions passed on four scaled, rotated scan rigs, including planted feet and stomp recovery.');
