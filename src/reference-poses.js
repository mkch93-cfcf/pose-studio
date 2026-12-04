import {MathUtils, Quaternion, Vector3} from 'three';

// Static figure studies, in the same order as the supplied image references.
export const studies = [
  {label:'High diagonal extension', support:'L', joints:{
    R_hip:[-126,-12,-49], R_knee:[8], R_ankle:[-12], spine2:[-5,9,-9],
    R_shoulder:[16,0,-49], L_shoulder:[-17,-18,49], L_elbow:[-110], head:[0,-10]
  }},
  {label:'Raised knee with bent arms', support:'L', joints:{
    R_hip:[-145,12,-9], R_knee:[147], R_ankle:[8], L_hip:[-12], L_knee:[19],
    spine1:[-9,0,7], R_shoulder:[-23,-22,-44], R_elbow:[-112], L_shoulder:[4,0,32], L_elbow:[-35]
  }},
  {label:'Folded knee balance', support:'L', joints:{
    R_hip:[-116,6,-12], R_knee:[151], R_ankle:[25], L_hip:[-28], L_knee:[52],
    spine2:[8,-8], head:[12], R_shoulder:[16,0,-28], L_shoulder:[-20,0,33], L_elbow:[-31]
  }},
  {label:'Airborne leg extension', support:'L', lift:.22, joints:{
    R_hip:[-119,8,-15], R_knee:[5], R_ankle:[-12], L_hip:[-27], L_knee:[84], L_ankle:[24],
    R_shoulder:[11,0,-43], L_shoulder:[-25,0,78], L_elbow:[-118], spine2:[-5,12]
  }},
  {label:'Upright knee lift', support:'L', joints:{
    R_hip:[-127,8,-9], R_knee:[136], R_ankle:[12], spine2:[-3,5], R_shoulder:[8,0,-16], L_shoulder:[2,0,9]
  }},
  {label:'Side extension with reach', support:'R', joints:{
    L_hip:[-10,4,121], L_knee:[4], L_ankle:[-8], spine1:[1,3,21], spine2:[0,2,18],
    L_shoulder:[-6,3,80], R_shoulder:[-10,4,-32], R_elbow:[-120], head:[0,12,-15]
  }},
  {label:'Low crossed knee', support:'L', joints:{
    R_hip:[-59,16,7], R_knee:[90], R_ankle:[18], spine2:[6,3], head:[14],
    R_shoulder:[8,0,-29], L_shoulder:[-6,0,32], L_elbow:[-16]
  }},
  {label:'Forward step-over', support:'L', joints:{
    R_hip:[-80,8,-6], R_knee:[111], R_ankle:[22], L_hip:[-10], L_knee:[13],
    spine1:[16], spine2:[11,6], head:[11], R_shoulder:[29,0,-25], R_elbow:[-17], L_shoulder:[4,0,13]
  }},
  {label:'Compact crouched balance', support:'L', joints:{
    R_hip:[-116,8,-14], R_knee:[85], R_ankle:[-29], L_hip:[-34], L_knee:[69],
    spine1:[22], spine2:[16,6], neck:[9], R_shoulder:[34,0,-29], R_elbow:[-23], L_shoulder:[16,0,14]
  }},
  {label:'Standing split with reach', support:'L', joints:{
    R_hip:[-163,6,-16], R_knee:[3], R_ankle:[18], spine1:[-4,0,5],
    L_shoulder:[-22,0,119], L_elbow:[-10], R_shoulder:[-15,0,-68], R_elbow:[-111], head:[0,9]
  }},
  {label:'Low guard', ground:true, joints:{
    spine1:[16], spine2:[9,8], head:[-13], L_hip:[-42,12,16], R_hip:[-46,-8,-19],
    L_knee:[63], R_knee:[68], L_ankle:[-22], R_ankle:[-21],
    L_shoulder:[-26,-10,23], R_shoulder:[-22,14,-30], L_elbow:[-103], R_elbow:[-77]
  }},
  {label:'Side-on guard', ground:true, joints:{
    pelvis:[0,42], spine2:[4,-18], head:[0,-18], L_hip:[-30,7,9], R_hip:[15,-9,-12],
    L_knee:[34], R_knee:[22], R_ankle:[-17], L_shoulder:[-61,-15,9],
    L_elbow:[-59], L_wrist:[-22], R_shoulder:[-30,19,-11], R_elbow:[-116]
  }},
  {label:'High boxing guard', ground:true, joints:{
    L_hip:[-11,4,12], R_hip:[-5,-7,-13], L_knee:[18], R_knee:[16],
    L_ankle:[-8], R_ankle:[-9], spine2:[3,-5], head:[6],
    L_shoulder:[-34,-26,7], R_shoulder:[-38,28,-8], L_elbow:[-128], R_elbow:[-124]
  }},
  {label:'Supine with raised forearms', ground:true, joints:{
    pelvis:[-90], L_shoulder:[-8,32,42], R_shoulder:[-8,-30,-43],
    L_elbow:[-88], R_elbow:[-91], L_hip:[0,6,3], R_hip:[0,-6,-4]
  }},
  {label:'Prone with head turned', ground:true, armDirections:[[.22,-.9,-.32],[-.76,-.5,-.17]], joints:{
    pelvis:[90], neck:[0,28], head:[-4,46], L_shoulder:[38,-66,14],
    R_shoulder:[38,66,-14], L_elbow:[-62], R_elbow:[-65], L_ankle:[31], R_ankle:[32]
  }},
  {label:'Prone with hands behind back', ground:true, armDirections:[[.22,-.9,-.32],[-.76,-.5,-.17]], joints:{
    pelvis:[90], neck:[-4], L_shoulder:[38,-67,15], R_shoulder:[41,66,-14],
    L_elbow:[-66], R_elbow:[-64], L_ankle:[32], R_ankle:[32]
  }},
  {label:'Prone with hands at forehead', ground:true, armDirections:[[.8,.6,.04],[-.85,.51,.08]], joints:{
    pelvis:[90], L_shoulder:[-5,-80,97], R_shoulder:[-5,80,-97],
    L_elbow:[-122], R_elbow:[-122], L_ankle:[24], R_ankle:[24], L_hip:[0,0,5], R_hip:[0,0,-5]
  }},
  {label:'Reclined single-leg lift', ground:true, joints:{
    pelvis:[-52], spine1:[9], neck:[19], head:[9], R_hip:[-97,-4,-8], R_knee:[12],
    L_hip:[-94,0,18], L_knee:[114], L_ankle:[19], R_shoulder:[56,0,-20],
    L_shoulder:[62,0,20], R_elbow:[-59], L_elbow:[-54]
  }},
  {label:'Side-lying curl', ground:true, joints:{
    pelvis:[0,0,90], spine1:[19], spine2:[19], neck:[19], head:[15],
    L_hip:[-101,0,3], R_hip:[-104,0,-3], L_knee:[130], R_knee:[135],
    L_shoulder:[-56,-18,9], R_shoulder:[-63,20,-10], L_elbow:[-122], R_elbow:[-120]
  }},
  {label:'Rising from one knee', ground:true, joints:{
    pelvis:[17], spine1:[16], spine2:[12], head:[-11], R_hip:[-13,0,-7], R_knee:[105],
    R_ankle:[-22], L_hip:[-114,0,14], L_knee:[105], L_ankle:[-6],
    R_shoulder:[-45,0,-5], R_elbow:[-6], R_wrist:[-48], L_shoulder:[-23,0,15], L_elbow:[-25]
  }},
  {label:'Supine with arms at sides', ground:true, joints:{
    pelvis:[-90], L_shoulder:[3,6,4], R_shoulder:[3,-6,-4], L_elbow:[-6], R_elbow:[-6],
    L_hip:[0,5,2], R_hip:[0,-5,-2]
  }},
  {label:'Rear leg extension', support:'R', joints:{
    L_hip:[63,12,65], L_knee:[5], L_ankle:[11], spine1:[12,-7], spine2:[5,-13],
    L_shoulder:[10,0,86], R_shoulder:[-5,0,-82], R_elbow:[-29], head:[0,-18]
  }}
];

export function applyStudy(figure,study) {
  for(const bone of figure.bones) {
    bone.position.copy(figure.rest[bone.name]);
    bone.quaternion.identity();
  }
  figure.pins={};
  const ankle=figure.map[study.support+'_ankle'];
  const localAnkle=()=>figure.group.worldToLocal(ankle.getWorldPosition(new Vector3()));
  const anchor=ankle && localAnkle();
  for(const [name,[x,y=0,z=0]] of Object.entries(study.joints)) {
    figure.map[name].rotation.set(...[x,y,z].map(MathUtils.degToRad));
  }
  if(study.armDirections) {
    const pelvisRotation=figure.map.pelvis.getWorldQuaternion(new Quaternion());
    for(const side of ['L','R']) {
      const chain=['shoulder','elbow','wrist'].map(n=>figure.map[side+'_'+n]);
      study.armDirections.forEach(([x,y,z],i)=>{
        const bone=chain[i];
        const direction=new Vector3(side==='L'?x:-x,y,z).normalize()
          .applyQuaternion(pelvisRotation).applyQuaternion(bone.parent.getWorldQuaternion(new Quaternion()).invert());
        bone.quaternion.setFromUnitVectors(chain[i+1].position.clone().normalize(),direction);
      });
    }
  }
  if(study.ground) {
    // Find the floor from the posed surface so knees, elbows and heels can
    // support a figure as well as the soles of its feet.
    figure.constrainLimbs();
    figure.group.updateMatrixWorld(true);
    const surface=figure.pickMesh ?? figure.mesh;
    const vertex=new Vector3();
    let lowest=Infinity;
    for(let i=0;i<surface.geometry.attributes.position.count;i++){
      surface.getVertexPosition(i,vertex).applyMatrix4(surface.matrixWorld);
      lowest=Math.min(lowest,vertex.y);
    }
    figure.group.position.y-=lowest;
  } else if(study.lift) {
    figure.map.pelvis.position.y+=study.lift;
  } else {
    const orientation=figure.group.getWorldQuaternion(new Quaternion());
    ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new Quaternion()).invert().multiply(orientation));
    figure.map.pelvis.position.add(anchor.sub(localAnkle()));
  }
  figure.update();
}
