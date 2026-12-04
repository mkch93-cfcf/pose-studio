import {MathUtils, Matrix4, Quaternion, Vector3} from 'three';
import {applyStudy} from './reference-poses.js';

// In reference-sheet order. Arm targets are relative to the pelvis, in metres:
// wrist position, a point toward the elbow, and the direction of the fingers.
const hipHand=side=>({
  wrist:[side*.162,.12,.046], elbow:[side*.32,.23,-.09], fingers:[-side*.58,-.18,.50]
});
const relaxedArm=(side,forward,height)=>({
  wrist:[side*.166,height,forward],elbow:[side*.179,.17,forward-.058],fingers:[-side*.09,-.98,.12]
});
export const femaleModelPoses=[
  {id:'model-hair',label:'Hand to hair',joints:{
    pelvis:[-2,56,-3],spine2:[-5,-9,3],neck:[1,-18,1],head:[3,-19,-3],
    R_hip:[1,-6,4],R_knee:[3],R_ankle:[-4],L_hip:[-18,-4,-4],L_knee:[26],L_ankle:[-9]
  },arms:{R:hipHand(-1),L:{wrist:[.103,.479,.05],elbow:[.21,.15,.025],fingers:[-.16,.94,-.26]}}},
  {id:'model-heel-back',label:'Heel kicked back',joints:{
    pelvis:[-3,-56,4],spine2:[-4,12,-3],neck:[0,21,-2],head:[2,20,3],
    R_hip:[1,5,-2],R_knee:[4],R_ankle:[-4],L_hip:[-27,2,-7],L_knee:[90],L_ankle:[8,0,3]
  },arms:{L:hipHand(1),R:{wrist:[-.15,-.055,.035],elbow:[-.20,.21,-.04],fingers:[.12,-.98,.13]}}},
  {id:'model-crossed-knees',label:'Hands at waistband',joints:{
    pelvis:[-2,-13,5],spine1:[-2,4,3],spine2:[2,7,4],neck:[0,3,-6],head:[4,1,-4],
    L_hip:[-2,3,-9],L_knee:[6],L_ankle:[-4,0,5],R_hip:[-24,-5,4],R_knee:[32],R_ankle:[-10,0,-5]
  },arms:{
    R:{wrist:[-.158,.102,.067],elbow:[-.27,.22,-.085],fingers:[.55,-.62,.26]},
    L:{wrist:[.154,.116,.073],elbow:[.25,.22,-.07],fingers:[-.56,-.67,.21]}
  }},
  {id:'model-knee-lift',label:'Crossed knee lift',joints:{
    pelvis:[-5,55,-4],spine1:[-4,-6,2],spine2:[-4,-7,2],neck:[2,-19,1],head:[3,-16,-2],
    L_hip:[5,-3,3],L_knee:[5],L_ankle:[-6],R_hip:[-52,-9,10],R_knee:[92],R_ankle:[10,4,-5]
  },arms:{R:hipHand(-1),L:{wrist:[.155,.043,.034],elbow:[.19,.23,-.11],fingers:[-.39,-.83,.22]}}},
  {id:'model-waist-turn',label:'Waist turn with bent elbows',joints:{
    pelvis:[-5,-123,0],spine1:[-3,9,-2],spine2:[-3,13,1],spine3:[0,9,0],
    L_clavicle:[-4,4,9],neck:[1,33,-4],head:[-2,37,3],
    L_hip:[-12,-6,3],L_knee:[9],L_ankle:[-1.5],R_hip:[9,4,-5],R_knee:[3],R_ankle:[-15.4]
  },arms:{
    L:{wrist:[.144,.168,.157],elbow:[.24,.22,-.13],fingers:[-.25,-.91,.23]},
    R:{wrist:[-.060,.095,.133],elbow:[-.26,.12,-.095],fingers:[.78,-.16,.20]}
  }},
  {id:'model-relaxed-lookback',label:'Relaxed look over shoulder',joints:{
    pelvis:[-2,-160,6.4],spine1:[0,12,-2],spine2:[2,19,-2],spine3:[0,13,0],
    neck:[0,38,3],head:[4,40,-2],
    L_hip:[-3,-8,3],L_knee:[5],L_ankle:[-6.6],R_hip:[12,7,-12],R_knee:[6],R_ankle:[-19.5]
  },arms:{
    L:{wrist:[.154,-.012,.120],elbow:[.19,.17,-.07],fingers:[-.09,-.95,.22]},
    R:{wrist:[-.125,-.025,.061],elbow:[-.155,.18,-.03],fingers:[.25,-.91,.17]}
  }},
  {id:'model-raised-forearm',label:'Look back with raised forearm',joints:{
    pelvis:[-4,-151,7.2],spine1:[-2,10,-3],spine2:[-3,16,-3],spine3:[0,11,0],
    L_clavicle:[-3,1,8],neck:[1,40,-8],head:[4,42,-3],
    L_hip:[-4,-5,3],L_knee:[5],L_ankle:[-7.4],R_hip:[13,9,-14],R_knee:[8],R_ankle:[-23.3]
  },arms:{
    L:{wrist:[.143,.431,.197],elbow:[.23,.15,.128],fingers:[-.08,.96,.16]},
    R:{wrist:[.037,.112,.117],elbow:[-.185,.151,.082],fingers:[.91,.15,-.17]}
  }},
  {id:'model-back-hip',label:'Rear stance with hand on hip',joints:{
    pelvis:[-5,160,-1.4],spine1:[-2,-6,3],spine2:[-2,-16,3],spine3:[1,-9,-1],
    R_clavicle:[-2,1,-5],neck:[1,-40,3],head:[3,-40,3],
    L_hip:[5,-7,11],L_knee:[5],L_ankle:[-15.5,0,-5],R_hip:[-4,5,-8],R_knee:[6],R_ankle:[-8.3,0,4]
  },arms:{
    L:{wrist:[.134,.091,-.093],elbow:[.33,.235,-.129],fingers:[-.32,-.86,.18]},
    R:{wrist:[-.155,-.055,.068],elbow:[-.184,.18,-.089],fingers:[.08,-.97,.15]}
  }},
  {id:'model-low-back-clasp',label:'Hands clasped behind back',joints:{
    pelvis:[-3,174,-3],spine1:[-2,-4,3],spine2:[0,-9,4],spine3:[1,-9,0],
    neck:[11,-31,-4],head:[12,-35,-2],
    L_hip:[0.6,2,13.2],L_knee:[4.6],L_ankle:[-10],R_hip:[-13.9,-4,6.9],R_knee:[21.2],R_ankle:[-12]
  },arms:{
    L:{wrist:[.078,-.014,-.145],elbow:[.247,.184,-.074],fingers:[-.55,-.78,-.13]},
    R:{wrist:[-.004,-.007,-.158],elbow:[-.17,.166,-.115],fingers:[.55,-.79,.08]}
  }},
  {id:'model-rear-toe-cross',label:'Rear turn with crossed toe',joints:{
    pelvis:[-3,-129,-0.6],spine1:[0,4,3],spine2:[-2,9,-2],L_clavicle:[0,4,5],
    neck:[10,24,-4],head:[14,32,-4],
    R_hip:[0.9,4,9.2],R_knee:[0],R_ankle:[-6.1],L_hip:[-15.4,-4,-6],L_knee:[48],L_ankle:[12]
  },arms:{L:relaxedArm(1,.101,-.025),R:relaxedArm(-1,.058,-.069)}},
  {id:'model-waist-cross',label:'Waist hold with crossed legs',joints:{
    pelvis:[-2,-12,4.3],spine1:[-2,6,2],spine2:[1,6,-3],
    neck:[6,19,-4],head:[12,15,-6],
    L_hip:[-0.1,-6,-11.8],L_knee:[0],L_ankle:[-1.7],R_hip:[-21.3,3,16.2],R_knee:[22.5],R_ankle:[28.8]
  },arms:{L:hipHand(1),R:relaxedArm(-1,.028,-.066)}},
  {id:'model-waist-toe',label:'Three-quarter waist hold',joints:{
    pelvis:[-4,-42,6.6],spine1:[-2,4,-3],spine2:[-3,7,-2],
    neck:[2,15,2],head:[4,17,3],
    L_hip:[0.6,-4,-14.2],L_knee:[0],L_ankle:[-1],R_hip:[-22.4,-2,6],R_knee:[47.8],R_ankle:[27]
  },arms:{L:hipHand(1),R:relaxedArm(-1,.06,-.051)}},
  {id:'model-close-heel-bow',label:'Close heels with bowed head',joints:{
    pelvis:[-3,151,-0.1],spine1:[-3,-6,1],spine2:[3,-10,-3],spine3:[4,-4,1],
    R_clavicle:[-3,0,-5],neck:[16,-25,4],head:[20,-29,2],
    L_hip:[-1.9,1,-4.8],L_knee:[0],L_ankle:[-3.9],R_hip:[-2.4,-1,3.1],R_knee:[0],R_ankle:[-1.6]
  },arms:{
    R:{wrist:[-.141,.076,.176],elbow:[-.186,.183,-.083],fingers:[.12,-.96,.14]},
    L:{wrist:[.055,.112,.157],elbow:[.19,.18,-.069],fingers:[-.7,-.53,.15]}
  }},
  {id:'model-rear-cross-stride',label:'Rear turn with crossed stride',joints:{
    pelvis:[-1,-147,0.9],spine1:[-2,6,3],spine2:[3,11,-1],spine3:[3,5,0],
    neck:[12,21,-4],head:[16,29,-4],
    L_hip:[6.5,-4,-8.4],L_knee:[1],L_ankle:[-11.9],R_hip:[-17.2,4,5.3],R_knee:[0],R_ankle:[14.3]
  },arms:{L:relaxedArm(1,.031,-.045),R:relaxedArm(-1,-.014,-.072)}},
  {id:'model-wide-downlook',label:'Wide stance with lowered chin',joints:{
    pelvis:[-2,-166,2.2],spine1:[0,3,-2],spine2:[2,8,3],spine3:[2,2,-2],
    neck:[14,27,-5],head:[17,26,-3],
    L_hip:[-5.7,-13,0.4],L_knee:[5.9],L_ankle:[-3.7],R_hip:[-12.5,1,1.6],R_knee:[19],R_ankle:[-10.3]
  },arms:{L:relaxedArm(1,.054,-.055),R:relaxedArm(-1,-.02,-.064)}},
  {id:'model-staggered-glance',label:'Staggered heels with side glance',joints:{
    pelvis:[-4,-137,-4.9],spine1:[-2,-5,1],spine2:[-2,-6,-1],spine3:[1,3,-2],
    neck:[7,28,-2],head:[9,30,1],
    L_hip:[-12.5,-6,2.6],L_knee:[8.6],L_ankle:[0],R_hip:[-5.6,5,1.6],R_knee:[0],R_ankle:[1.6]
  },arms:{
    L:relaxedArm(1,.081,-.064),R:relaxedArm(-1,.056,-.051)
  }}
];

function armFrame(segment,hinge){
  const along=segment.clone().normalize();
  const axis=hinge.clone().addScaledVector(along,-hinge.dot(along)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(axis,along,axis.clone().cross(along)));
}

function placeArm(figure,side,target){
  const [shoulder,elbow,wrist,hand]=['shoulder','elbow','wrist','hand'].map(n=>figure.map[side+'_'+n]);
  // Solve in the shoulder parent's frame so scene rotation and nonuniform build
  // scale do not change where the hand meets the hip or temple.
  const fromPelvis=v=>shoulder.parent.worldToLocal(figure.map.pelvis.localToWorld(v));
  const goal=fromPelvis(new Vector3(...target.wrist));
  const fingers=fromPelvis(new Vector3(...target.wrist).add(new Vector3(...target.fingers))).sub(goal);
  const toward=goal.clone().sub(shoulder.position).normalize();
  const pole=fromPelvis(new Vector3(...target.elbow)).sub(shoulder.position);
  pole.addScaledVector(toward,-pole.dot(toward)).normalize();
  const upper=elbow.position.length(), lower=wrist.position.length();
  const reach=MathUtils.clamp(goal.distanceTo(shoulder.position),Math.abs(upper-lower)+.001,upper+lower-.001);
  const along=(reach*reach+upper*upper-lower*lower)/(2*reach);
  const upperArm=toward.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)));
  const forearm=toward.multiplyScalar(reach).sub(upperArm);
  const hinge=upperArm.clone().cross(forearm).normalize();
  shoulder.quaternion.copy(armFrame(upperArm,hinge)).multiply(armFrame(elbow.position,new Vector3(-1,0,0)).invert());
  forearm.applyQuaternion(shoulder.quaternion.clone().invert()).normalize();
  elbow.quaternion.setFromUnitVectors(wrist.position.clone().normalize(),forearm);
  fingers.applyQuaternion(shoulder.quaternion.clone().multiply(elbow.quaternion).invert()).normalize();
  wrist.quaternion.setFromUnitVectors(hand.position.clone().normalize(),fingers);
}

export function applyModelPose(figure,pose){
  figure.group.position.y=0;
  applyStudy(figure,{ground:true,joints:pose.joints});
  for(const [side,target] of Object.entries(pose.arms))placeArm(figure,side,target);
  figure.update();
}
