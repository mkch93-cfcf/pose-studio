import assert from 'node:assert/strict';
import fs from 'node:fs';
import {BufferAttribute,BufferGeometry,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {Figure} from '../src/rig.js';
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
  geometry.setIndex(new BufferAttribute(arrayFor(primitive.indices,Uint32Array,1),1));
  return geometry;
}
const geometry=loadGeometry("tripo-h3-1-image-to-3d-20261120163652.glb");
const female=new Figure('female',-.8,new Mesh(geometry,new MeshStandardMaterial()));
const proxy=female.pickMesh;
assert.ok(proxy.geometry.index.count < geometry.index.count/20);
const weights=geometry.attributes.skinWeight;
for(let i=0;i<weights.count;i++){
  assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<1e-5);
}
const stand=female.snapshot();
const legacy=new Figure('female',-.8);
legacy.preset('walking');
female.restore(legacy.snapshot());
const pos=geometry.attributes.position;
for(const [side,sign] of [['L',1],['R',-1]]){
  const ankle=female.bones.indexOf(female.map[side+'_ankle']);
  const bands=[0,0,0];
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i);
    if(y<.004 || y>.103 || pos.getZ(i)>-.087 || sign*pos.getX(i)<=0)continue;
    assert.equal(geometry.attributes.skinIndex.getX(i),ankle);
    assert.equal(weights.getX(i),1);
    const radius=Math.hypot(pos.getX(i)-sign*.099,pos.getZ(i)+.098);
    assert.ok(Math.abs(radius-.0035)<1e-6,'7 mm front-set cigarette heel');
    bands[Math.floor(y/.035)]++;
  }
  assert.ok(bands.every(count=>count>10),'shaft sampled at three heights');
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
for (const side of ['L','R']) {
  female.preset('standing');
  female.group.rotation.set(.21,.73,-.12);
  female.group.scale.set(.95,1.1,.95);
  female.update();
  const hip=female.map[side+'_hip'];
  const ankle=female.map[side+'_ankle'];
  for(const offset of [new Vector3(0,.68,.33),new Vector3(side==='L'?.29:-.29,.67,.03)]) {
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
