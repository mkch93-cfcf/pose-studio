import {MathUtils,Quaternion,Vector3} from 'three';
import {fps} from './animation.js';
import {poseArm} from './performance.js';

// One two-foot jump between ground waypoints. Allocate airborne time from
// height and gravity. Longer clips give the actor time to prepare and recover.
export function jumpFrames(figure,poses,positions,height){
  const first=poses[0],last=poses.at(-1),end=last.offsetFrame;
  if(end<10)throw Error('Allow at least 10 frames for a jump, including takeoff and landing.');
  if(poses.slice(1,-1).some(p=>positions.get(p) || p.heading!==undefined))
    throw Error('Put jump waypoints and headings at the start and end. Use performance beats for airborne gestures.');
  const start=new Vector3().fromArray(positions.get(first)??figure.group.position.toArray());
  const finish=new Vector3().fromArray(positions.get(last)??start.toArray());
  const delta=finish.clone().sub(start);
  const gravity=9.81;
  const rise=Math.max(0,delta.y)+height,fall=rise-delta.y;
  const ascent=Math.sqrt(2*rise/gravity),descent=Math.sqrt(2*fall/gravity);
  const flight=Math.max(4,Math.round((ascent+descent)*fps));
  if(end<flight+6)throw Error('Allow at least '+(flight+6)+' frames for this jump height, or reduce jumpHeight.');
  const takeoff=Math.floor((end-flight)*.5),landing=takeoff+flight;
  const load=Math.max(0,takeoff-12),bottom=Math.max(load+1,takeoff-4);
  const absorb=Math.min(end-1,landing+4),settle=Math.min(end,absorb+10);
  const forward=new Vector3(0,0,1).applyQuaternion(figure.group.quaternion);
  const yaw=first.heading!==undefined?MathUtils.degToRad(first.heading):
    Math.hypot(delta.x,delta.z)>.005?Math.atan2(delta.x,delta.z):
      Math.atan2(forward.x,forward.z);
  const endYaw=last.heading===undefined?yaw:MathUtils.degToRad(last.heading);
  const leg=figure.rest.L_knee.length()+figure.rest.L_ankle.length();
  const feet=['L','R'].map(side=>{
    const local=new Vector3();
    for(let b=figure.map[side+'_ankle'];b.isBone;b=b.parent)local.add(figure.rest[b.name]);
    return local;
  });
  function pose(frame){
    const u=MathUtils.clamp((frame-takeoff)/flight,0,1);
    const tuck=Math.sin(u*Math.PI);
    const dip=frame<=takeoff?MathUtils.smoothstep(frame,load,bottom)*(1-MathUtils.smoothstep(frame,bottom,takeoff)):
      MathUtils.smoothstep(frame,landing,absorb)*(1-MathUtils.smoothstep(frame,absorb,settle));
    figure.group.position.lerpVectors(start,finish,u);
    figure.group.position.y+=.5*gravity*(ascent+descent)**2*u*(1-u);
    figure.group.rotation.set(0,yaw+u*Math.atan2(Math.sin(endYaw-yaw),Math.cos(endYaw-yaw)),0);
    figure.map.pelvis.position.copy(figure.rest.pelvis);
    figure.map.pelvis.position.y-=leg*(.015+.19*dip);
    figure.map.spine3.rotation.x=.22*dip+.05*tuck;
    figure.group.updateMatrixWorld(true);
    for(const [s,side] of ['L','R'].entries()){
      const target=feet[s].clone();
      target.y+=.16*leg*tuck;
      target.z+=.08*leg*tuck;
      figure.solve(side+'_ankle',figure.group.localToWorld(target));
      const ankle=figure.map[side+'_ankle'];
      ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new Quaternion()).invert()).multiply(figure.group.quaternion);
      ankle.rotateX(.16*tuck);
      poseArm(figure,side,-.93+.40*tuck,.08-.37*dip+.58*tuck);
    }
    figure.update();
  }
  const times=new Set([...poses.map(p=>p.offsetFrame),load,bottom,takeoff,landing,absorb,settle]);
  for(let f=load;f<=settle;f+=2)times.add(f);
  return new Map([...times].map(f=>[f,pose]));
}
