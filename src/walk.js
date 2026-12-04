import {MathUtils, Quaternion, Vector3} from 'three';
import {poseArm} from './performance.js';

const sides=['L','R'];
const up=new Vector3(0,1,0);
const smooth=t=>t*t*(3-2*t);
const turn=(a,b,t)=>a+t*Math.atan2(Math.sin(b-a),Math.cos(b-a));

// Integrate a short acceleration/deceleration ramp, keeping each timed waypoint exact.
function travel(t,start,stop){
  const ramp=.16;
  let distance=t;
  if(start)distance-=t<ramp?t-t*t/(2*ramp):ramp/2;
  if(stop && t>1-ramp)distance-=(t-1+ramp)**2/(2*ramp);
  return distance/(1-(Number(start)+Number(stop))*ramp/2);
}

function makeWalk(figure,points,{strideScale=1,armSwing=1,leadFoot='L'}){
  const {map,rest,group}=figure;
  const leg=rest.L_knee.length()+rest.L_ankle.length();
  const stepLength=leg*Math.abs(group.scale.z)*.65*strideScale;
  const anchors=sides.map(side=>{
    const offset=new Vector3();
    for(let bone=map[side+'_ankle'];bone.isBone;bone=bone.parent)offset.add(rest[bone.name]);
    return offset.multiply(group.scale);
  });
  const path=points.map(p=>({...p,distance:0}));
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    const delta=b.position.clone().sub(a.position);
    b.distance=a.distance+Math.hypot(delta.x,delta.z);
    a.direction=Math.atan2(delta.x,delta.z);
  }
  const last=path.at(-1),length=last.distance;
  for(let i=0;i<path.length;i++){
    const p=path[i];
    p.facing=p.heading!==undefined?MathUtils.degToRad(p.heading):
      i===0?p.direction:p===last?path[i-1].direction:turn(path[i-1].direction,p.direction,.5);
  }
  const steps=Math.max(2,Math.ceil(length/stepLength)+1),stride=length/(steps-1);
  function at(distance){
    const i=path.findIndex((p,i)=>i>0 && p.distance>=distance);
    const b=i<0?last:path[i],a=path[(i<0?path.length-1:i)-1];
    const t=MathUtils.clamp((distance-a.distance)/(b.distance-a.distance),0,1);
    return {position:a.position.clone().lerp(b.position,t),yaw:turn(a.facing,b.facing,t)};
  }
  function footfall(j){return MathUtils.clamp((j+1)*stride,0,length);}
  function pose(frame){
    const i=path.findIndex((p,i)=>i>0 && p.frame>=frame);
    const b=path[i],a=path[i-1],t=(frame-a.frame)/(b.frame-a.frame);
    const distance=MathUtils.lerp(a.distance,b.distance,travel(t,i===1,b===last));
    // The first foot leaves a parallel stance and the last one closes it.
    // Each of those half strides advances the body half as far as a full step.
    const center=at(distance),station=distance/stride;
    const phase=station<.5?2*station:distance>length-stride/2?
      steps-2*(length-distance)/stride:station+.5;
    const j=Math.min(steps-1,Math.floor(phase));
    const u=MathUtils.clamp(phase-j,0,1),lift=Math.sin(Math.PI*u)**2;
    const active=(j+Number(leadFoot==='R'))%2;
    const feet=sides.map((_,s)=>active===s?MathUtils.lerp(footfall(j-2),footfall(j),smooth(u)):footfall(j-1));
    const swing=(feet[0]-feet[1])/Math.max(stride,stepLength*.6);
    const amplitude=Math.min(1,stride/stepLength);
    group.position.copy(t===0?a.position:t===1?b.position:center.position);
    group.rotation.set(0,center.yaw,0);
    map.pelvis.position.copy(rest.pelvis);
    map.pelvis.position.x+=(active===0?-1:1)*leg*.025*lift*amplitude;
    map.pelvis.position.y-=leg*(.025+amplitude*(.045-.028*lift));
    map.pelvis.rotation.set(0,-.055*swing,0);
    map.spine3.rotation.set(.035*lift*amplitude,.10*swing,0);
    for(const [s,side] of sides.entries()){
      const sign=s===0?1:-1,station=at(feet[s]);
      const target=anchors[s].clone().applyAxisAngle(up,station.yaw).add(station.position);
      if(active===s)target.y+=leg*Math.abs(group.scale.y)*.09*amplitude*lift;
      figure.solve(side+'_ankle',target);
      const ankle=map[side+'_ankle'];
      ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new Quaternion()).invert())
        .multiply(new Quaternion().setFromAxisAngle(up,station.yaw));
      if(active===s)ankle.rotateX(.15*Math.sin(2*Math.PI*u)*amplitude);
      poseArm(figure,side,-.93,.08-sign*.24*swing*armSwing);
    }
    figure.update();
  }
  return {pose,steps,length};
}

// A stationary interval ends a walk. Consecutive moving intervals share a stride
// phase, including when the model supplies intermediate waypoints around a corner.
export function walkingFrames(figure,poses,positions,gait={}){
  let position=figure.group.position.toArray();
  const points=poses.filter((p,i)=>i===0 || i===poses.length-1 || positions.get(p) || p.heading!==undefined ||
    !(p.joints || p.limbs)).map(p=>{
    position=positions.get(p)??position;
    return {frame:p.offsetFrame,position:new Vector3(...position),heading:p.heading};
  });
  const frames=new Map();
  const moving=i=>i+1<points.length && Math.hypot(points[i+1].position.x-points[i].position.x,
    points[i+1].position.z-points[i].position.z)>.005;
  for(let i=0;i<points.length-1;){
    if(!moving(i)){i++;continue;}
    const start=i;
    while(moving(i))i++;
    const walk=makeWalk(figure,points.slice(start,i+1),gait);
    for(const p of poses)if(p.offsetFrame>=points[start].frame && p.offsetFrame<=points[i].frame)
      frames.set(p.offsetFrame,walk.pose);
    for(let k=start;k<i;k++){
      const a=points[k],b=points[k+1];
      const share=Math.hypot(b.position.x-a.position.x,b.position.z-a.position.z)/walk.length;
      const count=Math.min(b.frame-a.frame,Math.ceil(walk.steps*share*6));
      if(frames.size+count>2048)throw Error('Split this long walking route into shorter clips.');
      for(let n=0;n<=count;n++)frames.set(a.frame+Math.round((b.frame-a.frame)*n/count),walk.pose);
    }
    // Prepare an actor who is waiting at the first waypoint in the same relaxed stance.
    if(start>0 && frames.keys().next().value===points[start].frame && points.slice(0,start+1).every(p=>
      p.position.equals(points[start].position) && p.heading===points[start].heading)){
      for(const p of points.slice(0,start))frames.set(p.frame,()=>walk.pose(points[start].frame));
    }
  }
  return frames;
}
