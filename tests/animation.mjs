import assert from 'node:assert/strict';
import {BoxGeometry,Group,Mesh,Vector3} from 'three';
import {defaultDuration,fps,insertMotionKeys,readAnimation,sample,sampleTracks} from '../src/animation.js';
import {Furniture} from '../src/furniture.js';

const start={frame:0,view:{target:[0,0,0],rotation:[0,0,0,1],distance:4,fov:38},
  scene:{version:3,assets:[{id:1,kind:'chair',position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1],visible:true}]}};
const end=structuredClone(start);
end.frame=30;
end.view.target=[2,0,0];
end.view.distance=2;
end.scene.assets[0].position=[0,0,2];
end.scene.assets[0].rotation=[0,1,0,0];
end.scene.assets[0].visible=false;
end.scene.assets.push({...end.scene.assets[0],kind:'table',id:2});
const keys=[start,end], middle=sample(keys,15);
assert.equal(middle.view.distance,3);
assert.deepEqual(middle.view.target,[1,0,0]);
const [chair]=middle.scene.assets;
assert.deepEqual(chair.position,[0,0,1]);
assert.ok(Math.abs(chair.rotation[1]-Math.SQRT1_2)<1e-8);
assert.equal(chair.visible,true);
assert.equal(middle.scene.assets.length,1);
assert.equal(sample(keys,30),end);
assert.equal(sample(keys,90),end);
assert.equal(sample(keys,0),start);
console.log('Camera and furniture interpolation, visibility and keyframe boundaries passed.');

const cameraMiddle=structuredClone(start);
cameraMiddle.frame=15;
cameraMiddle.view.distance=7;
cameraMiddle.tracks=['camera'];
cameraMiddle.scene.assets[0].position=[99,99,99];
const separate=sampleTracks([start,cameraMiddle,end],15,start.scene,start.view);
assert.equal(separate.view.distance,7);
assert.deepEqual(separate.scene.assets[0].position,[0,0,1]);
const modelOnly=sampleTracks([{...end,tracks:['asset:1']}],30,start.scene,start.view);
assert.equal(modelOnly.view,start.view);
assert.equal(modelOnly.scene.assets.length,1);
console.log('Independent camera and model keys passed.');

const poses=[{frame:0,asset:chair},{frame:8,asset:chair}];
const inserted=insertMotionKeys(keys,27,poses,start.view,['camera','asset:1','asset:2']);
assert.deepEqual(inserted.map(k=>k.frame),[0,27,30,35,36]);
assert.deepEqual(inserted.find(k=>k.frame===30).tracks,['camera','asset:2']);
assert.deepEqual(inserted.at(-1).scene.assets,[end.scene.assets[0]]);
assert.equal(sampleTracks(inserted,30,start.scene,start.view).view.distance,2);
assert.deepEqual(keys.map(k=>k.frame),[0,30]);
assert.equal(keys[1].tracks,undefined);
const gap=insertMotionKeys(keys,10,poses,start.view,['camera','asset:1','asset:2']);
assert.equal(gap.at(-1),end);
const joint={p:[0,0,0],q:[0,0,0,1]};
const newer=structuredClone(start),older=structuredClone(end);
newer.scene.assets[0].bones={accessory:joint};older.scene.assets[0].bones={};
assert.deepEqual(sample([newer,older],15).scene.assets[0].bones.accessory,joint);
console.log('Motion insertion preserves other track timings and uses existing gaps.');

assert.equal(defaultDuration,10*fps);
assert.deepEqual(readAnimation(undefined).workArea,[0,300]);
const legacy={duration:120,cursor:12,keys,view:start.view};
assert.deepEqual(readAnimation(legacy).workArea,[0,120]);
const trimmed=readAnimation({...legacy,workArea:[12,13]});
assert.deepEqual(trimmed.workArea,[12,13]);
assert.deepEqual(trimmed.keys.map(k=>k.frame),[0,30]);
for(const workArea of [[0,0],[30,12],[-1,12],[12,121],[.5,12],null]){
  assert.throws(()=>readAnimation({...legacy,workArea}),/work area/);
}
console.log('10-second default, saved work areas, one-frame trims and legacy timelines passed.');

const room=new Group();
const seat=new Mesh(new BoxGeometry(2,2,2));
const base=new Mesh(new BoxGeometry(1,1,1));
seat.position.set(2,2,0);
base.position.set(2,.5,0);
room.add(seat,base);
room.position.set(3,0,4);
room.scale.setScalar(.5);
const roomChair=new Furniture('chair',[seat,base]);
assert.deepEqual(roomChair.group.position.toArray(),[4,0,4]);
assert.deepEqual(seat.getWorldPosition(new Vector3()).toArray(),[4,1,4]);
assert.deepEqual(base.getWorldPosition(new Vector3()).toArray(),[4,.25,4]);
roomChair.group.position.x+=2;
roomChair.update();
assert.deepEqual(seat.getWorldPosition(new Vector3()).toArray(),[6,1,4]);
assert.deepEqual(base.getWorldPosition(new Vector3()).toArray(),[6,.25,4]);
console.log('Imported furniture preserves its starting placement and moves all parts together.');
