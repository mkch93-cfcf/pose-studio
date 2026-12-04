import {Euler,MathUtils,Quaternion,Vector3} from 'three';
import {interpolateAsset} from './animation.js';
import {limitBone} from './rig.js';

// Every joint has its own clock. A new wrist cue needn't interrupt a head turn.
export function performanceTracks(figure,cues,end){
  const tracks=new Map(),frames=new Set();
  let previous=-1;
  for(const {offsetFrame,joints} of cues){
    if(offsetFrame<=previous || offsetFrame>end)throw Error('Performance beats must increase within the clip.');
    previous=offsetFrame;
    const seen=new Set();
    for(const {joint,pitch,yaw,roll} of joints){
      if(!Object.hasOwn(figure.map,joint) || seen.has(joint))throw Error('Unknown or repeated performance joint: '+joint);
      if(figure.map[joint].userData.rotationLocked)throw Error('This joint has no independent rotation.');
      if(pitch===undefined && yaw===undefined && roll===undefined)throw Error('Supply a performance angle for '+joint);
      seen.add(joint);
      if(!tracks.has(joint))tracks.set(joint,[]);
      const keys=tracks.get(joint);
      if(!keys.length && offsetFrame>0)keys.push({frame:0,angles:[0,0,0],q:new Quaternion()});
      const prior=keys.at(-1),axes=prior?.angles??[0,0,0];
      const angles=[pitch??axes[0],yaw??axes[1],roll??axes[2]];
      const q=new Quaternion().setFromEuler(new Euler(...angles.map(MathUtils.degToRad)));
      if(prior){
        const span=offsetFrame-prior.frame,subdivisions=Math.min(8,Math.ceil(span/3));
        for(let n=1;n<subdivisions;n++)frames.add(prior.frame+Math.round(span*n/subdivisions));
      }
      frames.add(offsetFrame);
      keys.push({frame:offsetFrame,angles,q});
    }
  }
  return {tracks,frames};
}

// Fill a bind-pose arm on an original standing performance. A previously posed
// arm or pinned hand retains its staging.
export function relaxBindArms(figure){
  for(const side of ['L','R']){
    const chain=figure.chains[side+'_hand'];
    if(figure.pins[side+'_hand'] || !chain.every(n=>Math.abs(figure.map[n].quaternion.w)>.99999))continue;
    poseArm(figure,side,-.94,.08);
  }
}

export function poseArm(figure,side,down,forward){
  const chest=figure.map.spine3,sign=side==='L'?1:-1;
  const shoulder=chest.worldToLocal(figure.map[side+'_shoulder'].getWorldPosition(new Vector3()));
  const reach=figure.rest[side+'_elbow'].length()+figure.rest[side+'_wrist'].length();
  const target=shoulder.clone().addScaledVector(new Vector3(sign*.1,down,forward),reach);
  const pole=shoulder.add(new Vector3(sign*.25,-.3,-.6));
  figure.solve(side+'_hand',chest.localToWorld(target),chest.localToWorld(pole));
}

export function bakePerformance(figure,samples,{tracks,frames},finishPose){
  const times=[...new Set([...frames,...samples.map(s=>s.frame)])].sort((a,b)=>a-b);
  let i=0;
  return times.map(frame=>{
    while(samples[i].frame<frame)i++;
    const next=samples[i],prev=samples[i-1];
    figure.restore(next.frame===frame?next.asset:
      interpolateAsset(prev.asset,next.asset,(frame-prev.frame)/(next.frame-prev.frame)));
    const offsets=new Map();
    for(const [name,keys] of tracks){
      const end=keys.findIndex(k=>k.frame>=frame);
      let q;
      if(end<0)q=keys.at(-1).q;
      else if(keys[end].frame===frame)q=keys[end].q;
      else{
        const a=keys[end-1],b=keys[end];
        q=a.q.clone().slerp(b.q,MathUtils.smoothstep(frame,a.frame,b.frame));
      }
      if(Math.abs(q.w)<1-1e-10)offsets.set(name,q);
    }
    // When the actor turns the hips, keep each foot at its underlying motion
    // target unless the model is explicitly directing that leg.
    const feet=[];
    if(offsets.has('pelvis'))for(const side of ['L','R']){
      const chain=figure.chains[side+'_ankle'];
      if(chain.some(n=>offsets.has(n)))continue;
      const ankle=figure.map[chain[2]];
      feet.push({name:chain[2],ankle,point:ankle.getWorldPosition(new Vector3()),q:ankle.getWorldQuaternion(new Quaternion())});
    }
    for(const [name,q] of offsets){
      const bone=figure.map[name];
      bone.quaternion.multiply(q);
      limitBone(bone);
    }
    for(const {name,ankle,point,q} of feet){
      figure.solve(name,point);
      ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new Quaternion()).invert().multiply(q));
    }
    figure.update();
    finishPose(frame);
    return {frame,asset:{...figure.snapshot(),id:figure.sceneId}};
  });
}
