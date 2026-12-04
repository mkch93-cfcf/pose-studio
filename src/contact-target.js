import {Vector3} from 'three';

const tips=new WeakMap();

// Locate the frontmost shoe vertex in the bind pose (+Z forward), then sample
// that same vertex on the deformed mesh. The toes bone is at the ball of the foot.
function toeTip(figure,side){
  if(!tips.has(figure))tips.set(figure,{});
  const cache=tips.get(figure);
  if(cache[side])return cache[side];
  const ankle=figure.map[side+'_ankle'],toe=figure.map[side+'_toes'];
  const footBones=[figure.bones.indexOf(ankle),figure.bones.indexOf(toe)];
  const mesh=figure.mesh,{position,skinIndex,skinWeight}=mesh.geometry.attributes;
  let best=-Infinity,source=null,index=-1;
  for(let i=0;i<position.count;i++){
    const z=position.getZ(i);
    if(z<=best)continue;
    for(let k=0;k<4;k++){
      if(skinWeight.getComponent(i,k)>.49 && footBones.includes(skinIndex.getComponent(i,k))){
        best=z;source=mesh;index=i;break;
      }
    }
  }
  // Procedural pumps are separate rigid meshes parented to the ankle.
  const point=new Vector3();
  let bindAnkleZ=0;
  for(let b=ankle;b?.isBone;b=b.parent)bindAnkleZ+=figure.rest[b.name].z;
  for(const part of ankle.children.filter(o=>o.isMesh && !o.userData.surfaceOverlay)){
    part.updateMatrix();
    for(let i=0;i<part.geometry.attributes.position.count;i++){
      const z=part.getVertexPosition(i,point).applyMatrix4(part.matrix).z+bindAnkleZ;
      if(z>best){best=z;source=part;index=i;}
    }
  }
  if(!source)throw Error('No toe contact surface on this mannequin.');
  cache[side]=out=>source.localToWorld(source.getVertexPosition(index,out));
  return cache[side];
}

export function limbGoal(figure,change,markers){
  const {limb,marker,target,depthMm=0}=change;
  const toe=/^[LR]_toe$/.test(limb),palm=/^[LR]_palm$/.test(limb);
  const side=limb[0],chain=toe?side+'_ankle':palm?side+'_hand':limb;
  if(!Object.hasOwn(figure.chains??{},chain))throw Error('Unknown limb '+limb+'. Use inspect_joints.');
  if((marker===undefined)===(target===undefined) || (!marker && change.depthMm!==undefined))
    throw Error('Supply a world target or a reference marker. depthMm applies to a marker.');
  const goal=new Vector3().fromArray(marker?markers.resolve(marker,depthMm).target:target);
  const end=figure.map[figure.chains[chain][2]],contact=palm?figure.map[side+'_hand']:end;
  const position=toe?toeTip(figure,side):out=>contact.getWorldPosition(out);
  return {chain,goal,position,distal:toe||palm};
}

export function solveLimbGoal(figure,{chain,goal,position,distal}){
  const end=figure.map[figure.chains[chain][2]],ankleOrWrist=new Vector3(),delta=new Vector3();
  if(!distal)figure.solve(chain,goal);
  else{
    figure.group.updateMatrixWorld(true);
    // Aiming the ankle changes foot orientation and therefore the toe offset.
    // Refine against the actual contact point and retain the closest legal pose.
    const bones=figure.chains[chain].map(n=>figure.map[n]);
    let error=position(delta).distanceTo(goal);
    let best=bones.map(b=>b.quaternion.clone());
    for(let i=0;i<16 && error>.00025;i++){
      position(delta).sub(goal);
      figure.solve(chain,end.getWorldPosition(ankleOrWrist).sub(delta));
      const next=position(delta).distanceTo(goal);
      // The first knee bend can temporarily swing the shoe away from the
      // target. Use that new toe offset for the next solve as well.
      if(next<error){error=next;best=bones.map(b=>b.quaternion.clone());}
    }
    bones.forEach((b,i)=>b.quaternion.copy(best[i]));figure.update();
  }
  if(figure.pins[chain])figure.pins[chain]=distal?end.getWorldPosition(new Vector3()):goal.clone();
}
