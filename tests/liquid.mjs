import assert from 'node:assert/strict';
import {BufferGeometry,Float32BufferAttribute,Matrix3,Matrix4,Mesh,Scene,SphereGeometry,Vector3} from 'three';
import {createLiquids,liquidDefaults,liquidDrops,nozzleSampler,readLiquids,sampleLiquid} from '../src/liquid.js';
import {Figure} from '../src/rig.js';
import {spillGeometry} from '../src/surface-spill.js';

const base={...liquidDefaults,id:1,location:'studio',start:.5,duration:.1,interval:.5,repeats:3,rate:30};
const [c]=readLiquids([base]);
assert.deepEqual(readLiquids(),[]);
assert.throws(()=>readLiquids([c,c]),/ID/);
assert.throws(()=>readLiquids([{...c,interval:.05}]),/interval/);
const fixed=()=>new Matrix4();
const d=liquidDrops(c,fixed);
assert.equal(d.length,9);
assert.deepEqual(d.map(p=>p.born).filter((_,i)=>i%3===0),[.5,1,1.5]);
assert.deepEqual(d,liquidDrops(c,fixed));
function sampled(clip,drops,t){
  const air=[],pools=[];
  sampleLiquid(clip,drops,t,(d,age)=>air.push([d,age]),(...p)=>pools.push(p));
  return {air,pools};
}
assert.equal(sampled(c,d,.49).air.length,0);
assert.equal(sampled(c,d,.51).air.length,1);
const spill={...c,duration:.2,speed:0,repeats:1,origin:[.5,.01,2],thickness:.8};
const drops=liquidDrops(spill,fixed),early=sampled(spill,drops,1),late=sampled(spill,drops,4);
assert.equal(late.air.length,0);assert.equal(late.pools.length,1);
assert.ok(late.pools[0][2]>early.pools[0][2]);
assert.ok(Math.abs(late.pools[0][0]-.5)<1e-9);
assert.equal(sampled({...spill,pool:false},drops,4).pools.length,0);
const figure=new Figure('female',0);figure.sceneId=4;
const first=figure.snapshot();figure.group.position.x=2;figure.map.R_elbow.rotation.x=-.5;
const second=figure.snapshot(),track=[{frame:0,asset:first},{frame:60,asset:second}];
const hose={...c,source:'4',joint:'R_hand',origin:[0,0,0],start:0,duration:2,repeats:1,rate:30};
const source=nozzleSampler(figure,hose,track);
const path=liquidDrops(hose,source);
assert.ok(path.at(-1).p.x-path[0].p.x>1.8,'spray leaves successive hand positions');
assert.deepEqual(figure.snapshot(),second,'sampling historical joints preserves the live pose');
const scene=new Scene(),system=createLiquids(scene,{items:()=>[figure],trackFor:()=>track,location:()=>'studio'});
system.restore([hose]);system.draw(40);
const mesh=scene.children[0],count=mesh.count,matrices=mesh.instanceMatrix.array.slice(0,count*16);
assert.ok(count>0);system.draw(90);system.draw(40);
assert.equal(mesh.count,count);assert.deepEqual(mesh.instanceMatrix.array.slice(0,count*16),matrices);
system.restore([]);assert.equal(scene.children.length,0);
console.log('Liquid pulses, moving hand source, deterministic scrubbing, spreading and scene cleanup passed.');

// Measure around the sphere from the pole, including its duplicated UV vertices.
const ball=new Mesh(new SphereGeometry(.5,32,20));
const weights=[0,0,0],positions=ball.geometry.attributes.position;
const poleCorner=[0,1,2].findIndex(k=>positions.getY(ball.geometry.index.getX(k))>.49999);
weights[poleCorner]=1;
const anchor={name:'MarkA',target:'asset/1',mesh:0,face:0,weights,side:1};
const wet=spillGeometry(ball,anchor,2,new Matrix4()),wetMetric=wet.attributes.spillMetric;
for(let i=0;i<wetMetric.count;i++){
  const y=wet.attributes.position.getY(i);
  const surfaceDistance=Math.sqrt(new Vector3().fromBufferAttribute(wetMetric,i).lengthSq()+wetMetric.getW(i));
  assert.ok(Math.abs(surfaceDistance-.5*Math.acos(Math.max(-1,Math.min(1,y/.5))))<.012,'distance follows the curved sphere');
}
wet.dispose();
// Two surfaces in the same mesh touch at one vertex but share no edge.
const islands=new Mesh(new BufferGeometry().setAttribute('position',new Float32BufferAttribute([
  0,0,0,1,0,0,0,0,1,  0,0,0,-1,0,0,0,.01,1
],3)));
const island=spillGeometry(islands,{face:0,weights:[.8,.1,.1]},3,new Matrix4());
assert.equal(island.index.count,3);
const surface={...base,repeats:1,start:1,duration:2,surfaceAnchor:anchor,surfaceRadius:.4,surfaceMetric:new Matrix3().toArray()};
assert.deepEqual(readLiquids([surface])[0],surface);
const owner={root:ball,meshes:()=>[ball]};
const spillSystem=createLiquids(scene,{location:()=>'studio',surfaceTarget:()=>owner});
scene.add(ball);spillSystem.restore([surface]);spillSystem.draw(0);
const patch=ball.children[0];assert.equal(patch.visible,false);
spillSystem.draw(60);assert.equal(patch.visible,true);
const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <clipping_planes_fragment>',uniforms:{}};
patch.material.onBeforeCompile(shader);
assert.ok(Math.abs(shader.uniforms.wetRadius.value-.4*Math.SQRT1_2)<1e-7);
ball.position.set(2,1,3);ball.updateMatrixWorld(true);spillSystem.draw(200);
assert.deepEqual(patch.getWorldPosition(new Vector3()).toArray(),[2,1,3]);
assert.equal(shader.uniforms.wetRadius.value,.4);
assert.equal(scene.children.length,1,'no free-falling droplets or floor puddle');
spillSystem.draw(0);assert.equal(patch.visible,false);
spillSystem.restore([]);assert.equal(ball.children.length,0);
console.log('Surface spill arc distance, seam crossing, island boundaries, timeline growth and attachment passed.');
