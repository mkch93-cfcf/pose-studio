import {Euler, MathUtils, Quaternion, Vector3} from 'three';

const hinge = new Vector3(1,0,0);
const radians = MathUtils.degToRad;

const footAngles = new Euler(0, 0, 0, 'YXZ');
const restFrame = new Quaternion(), footFrame = new Quaternion();

// Measure heading around the shin and pitch along the foot. Using the
// actual ankle-to-toe offset accounts for the steeper shoes on the female rig.
export function limitAnkle(ankle, toes, limits) {
  const offset = toes.position;
  if (offset.lengthSq() < 1e-12) return;
  const restPitch = Math.atan2(-offset.y, Math.hypot(offset.x, offset.z));
  const restYaw = Math.atan2(offset.x, offset.z);
  restFrame.setFromEuler(footAngles.set(restPitch, restYaw, 0, 'YXZ'));
  footFrame.multiplyQuaternions(ankle.quaternion, restFrame);
  footAngles.setFromQuaternion(footFrame, 'YXZ');
  // Leave some forward reach even at full extension so pointing the toes
  // cannot carry them past vertical and reverse their heading.
  const pitch = MathUtils.clamp(footAngles.x, restPitch + radians(limits[0][0]),
    Math.min(radians(78), restPitch + radians(limits[0][1])));
  const yaw = MathUtils.clamp(footAngles.y, radians(limits[1][0]), radians(limits[1][1]));
  const roll = MathUtils.clamp(footAngles.z, radians(limits[2][0]), radians(limits[2][1]));
  if (Math.max(Math.abs(pitch-footAngles.x), Math.abs(yaw-footAngles.y), Math.abs(roll-footAngles.z)) > 1e-8) {
    ankle.quaternion.setFromEuler(footAngles.set(pitch, yaw, roll, 'YXZ')).multiply(restFrame.invert());
  }
}

const maxHipTwist = radians(35);

function thighTwist(q, rest) {
  const axial = q.x*rest.x + q.y*rest.y + q.z*rest.z;
  return MathUtils.euclideanModulo(2*Math.atan2(axial,q.w)+Math.PI,2*Math.PI)-Math.PI;
}

// Swivelling around the target line leaves the ankle in place. Find the
// swivel that gives the desired axial thigh twist, even for a raised leg.
function limitReachTwist(q, rest, direction) {
  const twist=thighTwist(q,rest);
  if (Math.abs(twist)<=maxHipTwist) return;
  const half=Math.sign(twist)*maxHipTwist/2;
  const residual=p=>(p.x*rest.x+p.y*rest.y+p.z*rest.z)*Math.cos(half)-p.w*Math.sin(half);
  const tangent=new Quaternion(direction.x,direction.y,direction.z,0).multiply(q);
  const swivel=2*Math.atan2(-residual(q),residual(tangent));
  q.premultiply(new Quaternion().setFromAxisAngle(direction,swivel));
}

function chestSide(shoulder) {
  const sign=shoulder.name.startsWith('L_')?1:-1;
  const clavicle=shoulder.parent;
  const outward=new Vector3(sign,0,0).applyQuaternion(clavicle.quaternion.clone().invert());
  const clearance=sign*clavicle.position.x+shoulder.position.dot(outward);
  return {outward,clearance};
}

// Choose the nearest permitted pole on the elbow's swivel circle. This
// keeps the wrist on its target while dragging the elbow to the midline.
function limitElbowPole(shoulder, direction, upper, pole) {
  const {outward,clearance}=chestSide(shoulder);
  const center=direction.clone().multiplyScalar(upper.dot(direction));
  const radius=upper.distanceTo(center);
  const lateral=outward.clone().projectOnPlane(direction);
  const span=radius*lateral.length();
  if(span<1e-8)return;
  const minimum=(-clearance-center.dot(outward))/span;
  lateral.normalize();
  if(pole.dot(lateral)>=minimum)return;
  const tangent=direction.clone().cross(lateral);
  const sign=pole.dot(tangent)<0?-1:1;
  const cosine=Math.min(1,minimum);
  pole.copy(lateral).multiplyScalar(cosine).addScaledVector(tangent,sign*Math.sqrt(1-cosine*cosine));
}

// Direct shoulder edits, saved poses, and unreachable wrist goals also
// pass through the same chest-relative midline boundary.
export function keepElbowOnSide(shoulder, elbow) {
  const {outward,clearance}=chestSide(shoulder);
  const upper=elbow.position.clone().applyQuaternion(shoulder.quaternion);
  const lateral=upper.dot(outward);
  if(clearance+lateral>=-1e-8)return;
  const tangent=upper.clone().projectOnPlane(outward);
  if(tangent.lengthSq()<1e-12)tangent.set(0,-1,0).projectOnPlane(outward);
  const boundary=tangent.normalize().multiplyScalar(Math.sqrt(Math.max(0,upper.lengthSq()-clearance*clearance)))
    .addScaledVector(outward,-clearance);
  shoulder.quaternion.premultiply(new Quaternion().setFromUnitVectors(upper.normalize(),boundary.normalize()));
}

// Solve an X-hinge chain in its parent's coordinates. This includes the
// off-axis rest offsets of the scans and handles scaled, rotated characters.
export function solveLimb(root, joint, end, target, pole, minFlex, maxFlex) {
  const local = p => root.parent.worldToLocal(p.clone()).sub(root.position);
  const goal=local(target);
  if(goal.lengthSq()<1e-12)goal.set(0,-.00001,0);
  const upper=joint.position,lower=end.position;
  const a=upper.y*lower.y+upper.z*lower.z;
  const b=upper.z*lower.y-upper.y*lower.z;
  const c=(goal.lengthSq()-upper.lengthSq()-lower.lengthSq())/2-upper.x*lower.x;
  const bend=Math.acos(MathUtils.clamp(c/Math.hypot(a,b),-1,1));
  const arm=minFlex<0;
  const flex=Math.atan2(b,a)+(arm?-bend:bend);
  joint.quaternion.setFromAxisAngle(hinge,MathUtils.clamp(flex,radians(minFlex),radians(maxFlex)));
  const chain=lower.clone().applyQuaternion(joint.quaternion).add(upper).normalize();
  const direction=goal.normalize(),rest=upper.clone().normalize();
  root.quaternion.setFromUnitVectors(rest,direction)
    .multiply(new Quaternion().setFromUnitVectors(chain,rest));
  if(pole){
    const from=upper.clone().applyQuaternion(root.quaternion).projectOnPlane(direction);
    const to=local(pole).projectOnPlane(direction);
    if(from.lengthSq()>1e-10 && to.lengthSq()>1e-10){
      to.normalize();
      if(arm)limitElbowPole(root,direction,upper.clone().applyQuaternion(root.quaternion),to);
      const swivel=Math.atan2(direction.dot(from.clone().cross(to)),from.dot(to));
      root.quaternion.premultiply(new Quaternion().setFromAxisAngle(direction,swivel));
    }
  }
  if(!arm)limitReachTwist(root.quaternion,rest,direction);
}

// Decompose hip rotation into a swing of the thigh and a twist about its
// own longitudinal axis. Both are measured in the pelvis's local frame.
export function limitHipSwing(hip) {
  const rest=hip.children.find(child=>child.isBone).position.clone().normalize();
  const direction=rest.clone().applyQuaternion(hip.quaternion);
  const angle=rest.angleTo(direction);
  const twist=thighTwist(hip.quaternion,rest);
  const maxSwing=radians(hip.userData.flexibleHip?175:135);
  const tangent=direction.clone().projectOnPlane(rest);
  const horizontal=Math.hypot(tangent.x,tangent.z);
  const side=hip.name.startsWith('L_')?1:-1;
  let allowed=maxSwing;
  if(horizontal>1e-8){
    // Permit high forward and outward lifts while limiting rearward
    // extension and swings across the opposite thigh.
    if(tangent.z<0)allowed=Math.min(allowed,radians(45)*horizontal/-tangent.z);
    if(side*tangent.x<0)allowed=Math.min(allowed,radians(30)*horizontal/(-side*tangent.x));
  }
  if(angle<=allowed+1e-8 && Math.abs(twist)<=maxHipTwist+1e-8)return;
  const axis=rest.clone().cross(direction);
  if(axis.lengthSq()<1e-12)axis.copy(hinge).negate().projectOnPlane(rest);
  hip.quaternion.setFromAxisAngle(axis.normalize(),Math.min(angle,allowed))
    .multiply(new Quaternion().setFromAxisAngle(rest,MathUtils.clamp(twist,-maxHipTwist,maxHipTwist)));
}
