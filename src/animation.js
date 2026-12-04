/*! mp4-muxer
MIT License

Copyright (c) 2023 Vanilagy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
import {Quaternion} from 'three';
import {ArrayBufferTarget, Muxer} from 'mp4-muxer';
import {defaultRatio,ratios,outputSize,drawFrame} from './camera-frame.js';
import {readScene} from './scene-state.js';

export const fps=30;
export const defaultDuration=10*fps;
const blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function rotation(a,b,t){
  const out=[];
  Quaternion.slerpFlat(out,0,a,0,b,0,t);
  return out;
}

export function cameraView(camera,orbit){
  return {target:orbit.target.toArray(),rotation:camera.quaternion.toArray(),
    distance:camera.position.distanceTo(orbit.target),fov:camera.fov};
}
export function setView(camera,orbit,view){
  orbit.target.fromArray(view.target);
  camera.quaternion.fromArray(view.rotation);
  camera.position.set(0,0,view.distance).applyQuaternion(camera.quaternion).add(orbit.target);
  camera.fov=view.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function interpolateAsset(v,w,t){
  if(w?.kind!==v.kind)return v;
  const result={...v,position:blend(v.position,w.position,t),rotation:rotation(v.rotation,w.rotation,t),
    scale:blend(v.scale,w.scale,t)};
  if(v.bones){
    result.bones={};
    for(const [name,bone] of Object.entries(v.bones)){
      const next=w.bones[name];
      result.bones[name]=next?{p:blend(bone.p,next.p,t),q:rotation(bone.q,next.q,t)}:bone;
    }
  }
  return result;
}

export function sample(keys,frame){
  const end=keys.findIndex(k=>k.frame>=frame);
  if(end<0)return keys.at(-1);
  if(end===0 || keys[end].frame===frame)return keys[end];
  const a=keys[end-1],b=keys[end],t=(frame-a.frame)/(b.frame-a.frame);
  const following=new Map(b.scene.assets.map(v=>[v.id,v]));
  const assets=a.scene.assets.map(v=>interpolateAsset(v,following.get(v.id),t));
  return {scene:{...a.scene,assets},view:{
    target:blend(a.view.target,b.view.target,t),rotation:rotation(a.view.rotation,b.view.rotation,t),
    distance:a.view.distance+(b.view.distance-a.view.distance)*t,fov:a.view.fov+(b.view.fov-a.view.fov)*t
  }};
}

export const assetTrack=id=>'asset:'+id;
export const hasTrack=(key,track)=>!key.tracks || key.tracks.includes(track);

// Split shared keys before making room on one actor's track. Other actors and
// the camera keep their timing, including rows implicit in older scene keys.
export function insertMotionKeys(keys,start,samples,view,trackIds){
  const actor=samples[0].asset.id,track=assetTrack(actor);
  const out=start+samples.at(-1).frame+1;
  const first=keys.find(k=>k.frame>=start && hasTrack(k,track));
  const shift=first?Math.max(0,out-first.frame):0;
  const byFrame=new Map(),actorKeys=[];
  for(const key of keys){
    if(!shift || key.frame<start || !hasTrack(key,track)){byFrame.set(key.frame,key);continue;}
    const others=(key.tracks??trackIds).filter(id=>id!==track);
    if(others.length)byFrame.set(key.frame,{...key,tracks:others});
    actorKeys.push({frame:key.frame+shift,view:key.view,assets:key.scene.assets.filter(a=>a.id===actor)});
  }
  for(const {frame,asset} of samples)actorKeys.push({frame:start+frame,view,assets:[asset]});
  for(const point of actorKeys){
    const at=byFrame.get(point.frame);
    const scene=at?.scene??{version:3,active:actor,assets:[]};
    byFrame.set(point.frame,{frame:point.frame,view:at?.view??point.view,
      scene:{...scene,assets:[...scene.assets.filter(a=>a.id!==actor),...point.assets]},
      tracks:[...(at?.tracks??[]),track]});
  }
  return [...byFrame.values()].sort((a,b)=>a.frame-b.frame);
}

// Each row interpolates between its own keys. Unkeyed rows keep their edit state.
export function sampleTracks(keys,frame,base,baseView){
  const cameraKeys=keys.filter(k=>hasTrack(k,'camera')).map(k=>({...k,scene:{assets:[]}}));
  const view=cameraKeys.length?sample(cameraKeys,frame).view:baseView;
  const ids=new Set(base.assets.map(a=>a.id));
  for(const k of keys)for(const a of k.scene.assets)ids.add(a.id);
  const assets=[];
  for(const id of ids){
    const track=assetTrack(id);
    const points=keys.filter(k=>hasTrack(k,track)).map(k=>({...k,scene:{assets:k.scene.assets.filter(a=>a.id===id)}}));
    const asset=points.length?sample(points,frame).scene.assets[0]:base.assets.find(a=>a.id===id);
    if(asset)assets.push(asset);
  }
  return {view,scene:{...base,assets}};
}

function validView(v){
  const vec=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
  return v && vec(v.target,3)&&vec(v.rotation,4)&&Math.abs(Math.hypot(...v.rotation)-1)<.01
    && Number.isFinite(v.distance)&&v.distance>0 && Number.isFinite(v.fov)&&v.fov>0&&v.fov<180;
}
export function readAnimation(data,rig){
  if(data===undefined)return {duration:defaultDuration,workArea:[0,defaultDuration],cursor:0,keys:[]};
  const {duration,cursor,keys,view}=data;
  if(!Number.isSafeInteger(duration)||duration<2||!Number.isInteger(cursor)||cursor<0||cursor>duration||
    !Array.isArray(keys)||!validView(view))throw Error('Invalid animation timeline');
  const workArea=data.workArea===undefined?[0,duration]:data.workArea;
  if(!Array.isArray(workArea)||workArea.length!==2||!workArea.every(Number.isSafeInteger)||
    workArea[0]<0||workArea[0]>=workArea[1]||workArea[1]>duration)throw Error('Invalid animation work area');
  let previous=-1;
  const checked=keys.map(key=>{
    if(!Number.isInteger(key.frame)||key.frame<=previous||key.frame>duration||!validView(key.view))
      throw Error('Invalid animation keyframe');
    previous=key.frame;
    if(key.tracks!==undefined && (!Array.isArray(key.tracks)||!key.tracks.length||
      !key.tracks.every(t=>t==='camera'||/^asset:[1-9]\d*$/.test(t))))throw Error('Invalid animation track');
    return {frame:key.frame,view:key.view,scene:readScene(key.scene,rig),tracks:key.tracks};
  });
  if(data.editorView && !validView(data.editorView))throw Error('Invalid model view');
  if(data.ratio!==undefined&&!ratios.includes(data.ratio))throw Error('Invalid camera ratio');
  return {duration,workArea:[...workArea],cursor,keys:checked,view,ratio:data.ratio??defaultRatio,editorView:data.editorView,mode:data.mode==='camera'?'camera':'model'};
}

export async function encodeMovie(source,count,render,cancelled,progress,frameBounds){
  if(!globalThis.VideoEncoder)throw Error('MP4 export needs a browser with WebCodecs, such as desktop Edge or Chrome.');
  const canvas=document.createElement('canvas');
  const {width,height}=outputSize(frameBounds(),true);
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false});
  const base={width,height,framerate:fps,bitrate:Math.max(1500000,Math.round(width*height*4)),latencyMode:'realtime'};
  let config,codec;
  for(const [name,format] of [['avc1.420028','avc'],['vp09.00.40.08','vp9']]){
    const candidate={...base,codec:name};
    if(format==='avc')candidate.avc={format:'avc'};
    if((await VideoEncoder.isConfigSupported(candidate)).supported){config=candidate;codec=format;break;}
  }
  if(!config)throw Error('This browser has no supported MP4 video encoder.');
  const target=new ArrayBufferTarget();
  const muxer=new Muxer({target,video:{codec,width,height,frameRate:fps},fastStart:'in-memory'});
  let failure;
  const encoder=new VideoEncoder({output:(chunk,meta)=>{try{muxer.addVideoChunk(chunk,meta);}catch(e){failure=e;}},
    error:e=>{failure=e;}});
  try{
    encoder.configure(config);
    for(let i=0;i<count;i++){
      if(cancelled())return null;
      if(failure)throw failure;
      render(i);
      drawFrame(ctx,source,frameBounds());
      const stamp=n=>Math.round(n*1e6/fps);
      const frame=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)});
      try{encoder.encode(frame,{keyFrame:i%(2*fps)===0});}finally{frame.close();}
      if(encoder.encodeQueueSize>=6)await encoder.flush();
      if(i%3===0){progress(i+1,count);await new Promise(resolve=>setTimeout(resolve,0));}
    }
    await encoder.flush();
    if(failure)throw failure;
    if(cancelled())return null;
    muxer.finalize();
    return new Blob([target.buffer],{type:'video/mp4'});
  }finally{if(encoder.state!=='closed')encoder.close();}
}
