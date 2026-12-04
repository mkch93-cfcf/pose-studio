import {studies,applyStudy} from './reference-poses.js';
import {femaleModelPoses,applyModelPose} from './female-model-poses.js';
import {stompingPoses} from './stomping-poses.js';
import {fitMaleSkeleton,skinMaleMesh,refitHunyuanShaft} from './default-male.js';
import {solveLimb,limitHipSwing,limitAnkle,keepElbowOnSide} from './limb-ik.js';
import {femaleStandingHeight,pumpPlatformHeight,platformPumpGeometry,fitFemaleSkeleton,skinFemaleMesh,pickingGeometry,refitFemaleStature,reshapeFemaleBody} from './default-female.js';
import * as T from 'three';
import {weldSeam,femaleTorso,femaleHead,femaleLimbRadius,femaleLimbDepth,mannequinMaterial,ivoryPump} from './female-form.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),rad=T.MathUtils.degToRad;
export const LIMITS={pelvis:[[-45,45],[-180,180],[-45,45]],spine1:[[-25,30],[-20,20],[-20,20]],spine2:[[-25,30],[-20,20],[-20,20]],spine3:[[-20,25],[-25,25],[-20,20]],neck:[[-35,40],[-45,45],[-30,30]],head:[[-30,30],[-35,35],[-25,25]],clavicle:[[-15,25],[-25,25],[-30,30]],shoulder:[[-170,60],[-80,80],[-100,100]],elbow:[[-150,0],[-5,5],[-5,5]],wrist:[[-70,70],[-60,60],[-25,25]],knee:[[0,150],[-3,3],[-3,3]],ankle:[[-35,20],[-20,20],[-12,12]],toes:[[-30,45],[-5,5],[-5,5]],penis_base:[[-65,70],[-70,70],[-45,45]]};
const jointAngles=new T.Euler();
export function limitBone(bone){
  if(bone.name.endsWith('_hip')){limitHipSwing(bone);return;}
  const key=bone.name.replace(/^[LR]_/,''), limits=bone.userData.limits??LIMITS[key];
  if(!limits)return;
  if(key==='ankle'){
    const toes=bone.children.find(child=>child.isBone && child.name.endsWith('_toes'));
    if(toes){limitAnkle(bone,toes,limits);return;}
  }
  const {x,y,z}=jointAngles.setFromQuaternion(bone.quaternion,'XYZ');
  const clamp=(value,range)=>T.MathUtils.clamp(value,rad(range[0]),rad(range[1]));
  const pitch=clamp(x,limits[0]), yaw=clamp(y,limits[1]), roll=clamp(z,limits[2]);
  if(Math.max(Math.abs(x-pitch),Math.abs(y-yaw),Math.abs(z-roll))>1e-8)
    bone.rotation.set(pitch,yaw,roll,'XYZ');
}
const scanGeometry=new WeakMap();
function bodyMaterial(kind){
  if(kind==='female' || kind==='femalePlatform')return mannequinMaterial();
  if(kind==='lowMale' || kind==='hunyuanMale')return mannequinMaterial(0x88afc9);
  return new T.MeshStandardMaterial({color:0x5789ac,roughness:1,metalness:0,envMapIntensity:.35,side:T.DoubleSide});
}
export class Figure{
 constructor(kind,x,scan=null){this.kind=kind;this.group=new T.Group();this.group.position.x=x;this.bones=[];this.map={};this.parts=[];this.chains={};this.pins={};this.female=kind==='female' || kind==='femalePlatform';const f=this.female;
 const platformHeight=kind==='femalePlatform'?pumpPlatformHeight:0;
 let scanData;
 const add=(name,parent,pos)=>{const b=new T.Bone();b.name=name;b.position.copy(pos);(parent?this.map[parent]:this.group).add(b);this.bones.push(b);this.map[name]=b;return b;};
 add('pelvis',null,V(0,f?.95:.96,0));add('spine1','pelvis',V(0,.105,0));add('spine2','spine1',V(0,.115,0));add('spine3','spine2',V(0,.12,0));add('neck','spine3',V(0,.14,0));add('head','neck',V(0,.075,0));
 for(const [s,sign]of [['L',1],['R',-1]]){add(`${s}_clavicle`,'spine3',V(sign*(f?.05:.06),f?.085:.07,0));add(`${s}_shoulder`,`${s}_clavicle`,V(sign*(f?.07:.14),0,0));add(`${s}_elbow`,`${s}_shoulder`,V(sign*(f?.02:.045),-.285,0));add(`${s}_wrist`,`${s}_elbow`,V(0,-.255,0));add(`${s}_hand`,`${s}_wrist`,V(0,-.09,0));add(`${s}_hip`,'pelvis',V(sign*(f?.083:.09),-.035,f?.025:0));add(`${s}_knee`,`${s}_hip`,V(f?sign*.004:0,-(f?.39:.425),0));add(`${s}_ankle`,`${s}_knee`,V(f?sign*.006:0,-(f?.39:.425),0));add(`${s}_toes`,`${s}_ankle`,V(0,-(f?.10:.04),.15));this.chains[`${s}_hand`]=[`${s}_shoulder`,`${s}_elbow`,`${s}_wrist`];this.chains[`${s}_ankle`]=[`${s}_hip`,`${s}_knee`,`${s}_ankle`];if(f){
 this.map[s+'_hip'].userData.flexibleHip=true;
 this.map[s+'_knee'].userData.limits=[[0,165],[-3,3],[-3,3]];
 this.map[s+'_ankle'].userData.limits=[[-45,55],[-20,20],[-12,12]];
 this.map[s+'_toes'].userData.limits=[[-55,65],[-8,8],[-8,8]];
 }}
 if(kind==='hunyuanMale'){
  add('penis_base','pelvis',V(0,-.058,.143));
  add('penis_mid','penis_base',V(0,.038,.087));
  add('penis_tip','penis_mid',V(0,.053,.111));
  add('L_testicle','pelvis',V(.016,-.122,.127));
  add('R_testicle','pelvis',V(-.016,-.122,.127));
  // Keep the weighted bones and attachment points in the original skeleton.
  for(const name of ['penis_mid','penis_tip','L_testicle','R_testicle'])this.map[name].userData.rotationLocked=true;
 }
 this.poseBones=this.bones.filter(b=>!b.userData.rotationLocked);
 this.group.updateMatrixWorld(true);this.rest={};for(const b of this.bones)this.rest[b.name]=b.position.clone();if(scan){
   this.legacyRest=this.rest;
   if(f) fitFemaleSkeleton(this);
   else fitMaleSkeleton(this);
   this.map.pelvis.position.y+=platformHeight;
   this.rest=Object.fromEntries(this.bones.map(b=>[b.name,b.position.clone()]));

   if(!scanGeometry.has(scan)){
     const geometry=f?skinFemaleMesh(scan.geometry,this.bones):skinMaleMesh(scan.geometry,this.bones,kind);
     scanGeometry.set(scan,{geometry,picker:pickingGeometry(geometry)});
   }
   scanData=scanGeometry.get(scan);
   if(platformHeight){
     if(!scanData.platform){
       const geometry=platformPumpGeometry(scanData.geometry);
       scanData.platform={geometry,picker:pickingGeometry(geometry)};
     }
     scanData=scanData.platform;
   }
   this.geometry=scanData.geometry;
   this.material=bodyMaterial(kind);
 }else{
   this.buildProceduralMesh(platformHeight);
   if(f){
     // The fallback pumps are separate meshes attached to the ankle bones.
     this.geometry.computeBoundingBox();
     const soleY=new T.Box3().setFromObject(this.group).min.y;
     const gain=femaleStandingHeight+platformHeight-(this.geometry.boundingBox.max.y-soleY);
     reshapeFemaleBody(this.geometry,gain);
     this.legacyRest=this.rest;
     refitFemaleStature(this.bones,gain);
     if(platformHeight){
       this.geometry.translate(0,platformHeight,0);
       this.map.pelvis.position.y+=platformHeight;
     }
     this.rest=Object.fromEntries(this.bones.map(b=>[b.name,b.position.clone()]));
   }
 }
 if(kind==='hunyuanMale'){
   this.legacyRest??=this.rest;
   refitHunyuanShaft(this);
   this.rest=Object.fromEntries(this.bones.map(b=>[b.name,b.position.clone()]));
 }
 this.mesh=new T.SkinnedMesh(this.geometry,this.material);this.group.add(this.mesh);this.group.updateMatrixWorld(true);this.mesh.bind(new T.Skeleton(this.bones));this.mesh.castShadow=true;this.mesh.receiveShadow=true;this.mesh.userData.figure=this;
 if(scan){
   this.mesh.frustumCulled=false;
   this.pickMesh=new T.SkinnedMesh(scanData.picker,this.material);
   this.pickMesh.visible=false;
   this.pickMesh.userData.figure=this;
   this.group.add(this.pickMesh);
   this.pickMesh.bind(this.mesh.skeleton,this.mesh.bindMatrix);
   this.pickMesh.boundingSphere=new T.Sphere(V(0,.85,0),3);
 }
 this.handles=new T.Group();this.group.add(this.handles);for(const b of this.poseBones){const m=new T.Mesh(new T.SphereGeometry(.018,12,8),new T.MeshBasicMaterial({color:0x466f60,depthTest:false,transparent:true,opacity:.7}));m.renderOrder=5;m.userData={figure:this,name:b.name};this.handles.add(m);this.parts.push(m);}this.preset('standing');
 }
 buildProceduralMesh(platformHeight){const f=this.female;const geos=[];const world=n=>this.map[n].getWorldPosition(V()).sub(this.group.position);const skin=(g,weights)=>{const ids=[],ws=[];for(let i=0;i<g.attributes.position.count;i++){const p=V().fromBufferAttribute(g.attributes.position,i);const a=weights(p);ids.push(...a.map(q=>this.bones.indexOf(this.map[q[0]])),...Array(4-a.length).fill(0));ws.push(...a.map(q=>q[1]),...Array(4-a.length).fill(0));}g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(ws,4));geos.push(g);};
 const blob=(name,center,scale)=>{const g=new T.SphereGeometry(1,24,18);g.scale(...scale);g.translate(...center.toArray());skin(g,()=>[[name,1]]);};
 // Continuous ring surfaces across every elbow and knee; weights blend over joints.
 const tube=(names,radii)=>{const points=names.map(world);const pos=[],uv=[],idx=[],weights=[];const samples=f?72:36,sides=f?32:24;for(let j=0;j<=samples;j++){const t=j/samples*(points.length-1),k=Math.min(points.length-2,Math.floor(t)),u=t-k;const p=points[k].clone().lerp(points[k+1],u);const tangent=points[k+1].clone().sub(points[k]).normalize();const side=V(0,0,1).cross(tangent).normalize();const front=tangent.clone().cross(side).normalize();const r=f?femaleLimbRadius(names[0].endsWith('hip'),t):T.MathUtils.lerp(radii[k],radii[k+1],u);for(let i=0;i<=sides;i++){const a=i/sides*Math.PI*2;pos.push(...p.clone().addScaledVector(side,Math.cos(a)*r).addScaledVector(front,Math.sin(a)*(f?r*femaleLimbDepth(names[0].endsWith('hip'),t):r*.9)).toArray());uv.push(i/sides,j/samples);const joint=Math.round(t),blend=.24;let w;if(joint>0&&Math.abs(t-joint)<blend){const v=T.MathUtils.smoothstep(t,joint-blend,joint+blend);w=[[names[joint-1],1-v],[names[joint],v]];}else w=[[names[Math.min(names.length-1,Math.max(0,Math.floor(t)))],1]];weights.push(w);if(j<samples&&i<sides){const a0=j*(sides+1)+i;idx.push(a0,a0+sides+1,a0+1,a0+1,a0+sides+1,a0+sides+2);}}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();if(f)weldSeam(g,samples,sides);let n=0;skin(g,()=>weights[n++]);};
 const torso=[[.86,f?.135:.12,.085],[.94,f?.16:.14,.10],[1.04,f?.12:.13,.09],[1.13,f?.105:.145,.085],[1.23,f?.145:.185,.105],[1.33,f?.155:.19,.105],[1.40,.075,.065],[1.47,.05,.05]];const p=[],uv=[],ix=[];for(let j=0;j<torso.length;j++){const[y,rx,rz]=torso[j];for(let i=0;i<=32;i++){const a=i/32*Math.PI*2;p.push(Math.cos(a)*rx,y,Math.sin(a)*rz);uv.push(i/32,j/(torso.length-1));if(j<torso.length-1&&i<32){let k=j*33+i;ix.push(k,k+1,k+33,k+1,k+34,k+33);}}}const coarseTorso=new T.BufferGeometry();const tg=f?femaleTorso():coarseTorso;if(!f){tg.setAttribute('position',new T.Float32BufferAttribute(p,3));tg.setAttribute('uv',new T.Float32BufferAttribute(uv,2));tg.setIndex(ix);tg.computeVertexNormals();}skin(tg,p=>{const ns=['pelvis','spine1','spine2','spine3','neck'];const ys=ns.map(n=>world(n).y);let k=0;while(k<ys.length-2&&p.y>ys[k+1])k++;const t=T.MathUtils.clamp((p.y-ys[k])/(ys[k+1]-ys[k]),0,1);return[[ns[k],1-t],[ns[k+1],t]];});
 if(f)skin(femaleHead(world('head').add(V(0,.095,0))),()=>[['head',1]]);else blob('head',world('head').add(V(0,.095,0)),[.085,.115,.09]);
 for(const s of ['L','R']){tube([`${s}_shoulder`,`${s}_elbow`,`${s}_wrist`,`${s}_hand`],[f?.064:.076,.043,.029,.035]);if(!f)blob(`${s}_hand`,world(`${s}_hand`).add(V(0,-.035,0)),[.039,.08,.022]);else {
const hand=world(`${s}_hand`);blob(`${s}_hand`,hand.clone(),[.024,.036,.013]);
for(let digit=0;digit<4;digit++){
const length=[.05,.062,.058,.045][digit],dx=(digit-1.5)*.0105;
const curve=new T.CatmullRomCurve3([hand.clone().add(V(dx,-.026,0)),hand.clone().add(V(dx,-.047,.006)),hand.clone().add(V(dx,-.034-length,.022))]);
skin(new T.TubeGeometry(curve,12,.0052,8,false),()=>[[`${s}_hand`,1]]);
blob(`${s}_hand`,curve.getPoint(1),[.0052,.006,.0052]);}
const sign=s==='L'?1:-1;const thumb=new T.CatmullRomCurve3([hand.clone().add(V(-sign*.025,.013,0)),hand.clone().add(V(-sign*.043,-.012,.012)),hand.clone().add(V(-sign*.044,-.038,.018))]);
skin(new T.TubeGeometry(thumb,12,.008,10,false),()=>[[`${s}_hand`,1]]);blob(`${s}_hand`,thumb.getPoint(1),[.008,.008,.008]);
}tube([`${s}_hip`,`${s}_knee`,`${s}_ankle`],[f?.092:.085,.055,.033]);if(!f)blob(`${s}_hip`,world(`${s}_hip`),[.095,.12,.095]);else blob(`${s}_shoulder`,world(`${s}_shoulder`),[.037,.037,.0425]);if(!f)blob(`${s}_ankle`,world(`${s}_ankle`).add(V(0,-.028,.065)),[.049,.037,.125]);else ivoryPump(this.map[`${s}_ankle`],platformHeight);}
 this.geometry=mergeGeometries(geos);geos.forEach(g=>g.dispose());this.material=bodyMaterial(this.kind);}
 shoe(ankle){const mat=new T.MeshStandardMaterial({color:0x5b5050,roughness:.65});const shape=new T.Shape();shape.moveTo(-.04,-.025);shape.quadraticCurveTo(-.055,.07,0,.205);shape.quadraticCurveTo(.055,.07,.04,-.025);shape.closePath();const geo=new T.ExtrudeGeometry(shape,{depth:.02,bevelEnabled:true,bevelThickness:.008,bevelSize:.007,bevelSegments:3,steps:1});geo.rotateX(Math.PI/2);const a=geo.attributes.position;for(let i=0;i<a.count;i++){const z=a.getZ(i);a.setY(i,a.getY(i)-Math.max(0,z)*.55);}geo.computeVertexNormals();const shoe=new T.Mesh(geo,mat);ankle.add(shoe);shoe.castShadow=true;const heel=new T.Mesh(new T.CylinderGeometry(.013,.003,.105,12),mat);heel.position.set(0,-.063,-.012);ankle.add(heel);heel.castShadow=true;const upper=new T.Mesh(new T.SphereGeometry(1,24,14),mat);upper.scale.set(.045,.028,.08);upper.position.set(0,-.065,.115);upper.rotation.x=.32;ankle.add(upper);upper.castShadow=true;}
 constrainLimbs(){
   for(const side of ['L','R']){
     limitHipSwing(this.map[side+'_hip']);
     limitBone(this.map[side+'_knee']);
     limitBone(this.map[side+'_ankle']);
     limitBone(this.map[side+'_toes']);
     keepElbowOnSide(this.map[side+'_shoulder'],this.map[side+'_elbow']);
   }
   if(this.map.penis_base){
     limitBone(this.map.penis_base);
     for(const bone of this.bones)if(bone.userData.rotationLocked)bone.quaternion.identity();
   }
 }
 update(){this.constrainLimbs();this.group.updateMatrixWorld(true);for(const h of this.parts)h.position.copy(this.group.worldToLocal(this.map[h.userData.name].getWorldPosition(V())));}
 preset(p){
 const modelPose=femaleModelPoses.find(pose=>pose.id===p)??stompingPoses.find(pose=>pose.id===p);
 if(modelPose){applyModelPose(this,modelPose);return;}
 if(p.startsWith('study-')){
   const study=studies[Number(p.slice(6))];
   if(study){this.group.position.y=0;applyStudy(this,study);return;}
 }
 for(const b of this.bones){b.quaternion.identity();b.position.copy(this.rest[b.name]);}this.group.rotation.set(0,0,0);this.group.position.y=0;this.pins={};const r=(n,x,y=0,z=0)=>this.map[n].rotation.set(rad(x),rad(y),rad(z));if(p==='walking'||p==='running'){const a=p==='running'?60:25;r('L_hip',a);r('R_hip',-25);r('L_knee',p==='running'?70:12);r('R_knee',p==='running'?100:25);r('L_shoulder',-a);r('R_shoulder',a);r('L_elbow',-65);r('R_elbow',-65);}if(p==='kick' && this.female){
 r('R_hip',-158,0,-22);r('R_knee',7);r('R_ankle',25);
 r('spine1',3,0,8);r('R_shoulder',-18,0,-52);r('L_shoulder',-24,0,55);
 }if(p==='sitting'){
   // Lower the pelvis by the length of the shorter thigh's vertical span.
   // Bend each thigh forward enough to keep its foot at its standing height.
   const drop=Math.min(-this.rest.L_knee.y,-this.rest.R_knee.y);
   for(const side of ['L','R']){
     const thigh=this.rest[side+'_knee'];
     const radius=Math.hypot(thigh.y,thigh.z);
     const seatedY=thigh.y+drop;
     const seatedZ=Math.sqrt(Math.max(0,radius*radius-seatedY*seatedY));
     const hipAngle=Math.atan2(thigh.y,thigh.z)-Math.atan2(seatedY,seatedZ);
     this.map[side+'_hip'].rotation.x=hipAngle;
     this.map[side+'_knee'].rotation.x=-hipAngle;
     r(side+'_shoulder',-17,0,side==='L'?7:-7);
     r(side+'_elbow',-64);
   }
   this.group.position.y=-drop*this.group.scale.y;
 }if(p==='supine'){this.group.rotation.x=-Math.PI/2;this.group.position.y=.115;this.group.position.z=1; r('L_shoulder',0,0,8);r('R_shoulder',0,0,-8);}this.update();}
 solve(name,target,poleOverride){
   const key=name.endsWith('wrist')?name.replace('wrist','hand'):name;
   const chain=this.chains[key];
   if(!chain)return;
   const [root,joint,end]=chain.map(n=>this.map[n]);
   this.group.updateMatrixWorld(true);
   const arm=key.endsWith('hand');
   let pole=poleOverride;
   if(arm && !pole){
     const chest=this.map.spine3;
     const shoulder=chest.worldToLocal(root.getWorldPosition(V()));
     // Choose the bend direction relative to the chest, even when the
     // character is turned or lying down.
     pole=chest.localToWorld(shoulder.add(V(key.startsWith('L_')?1:-1,0,-.35)));
   }
   const range=(joint.userData.limits??LIMITS[arm?'elbow':'knee'])[0];
   solveLimb(root,joint,end,target,pole,range[0],range[1]);
   this.update();
 }
 snapshot(){return{kind:this.kind,visible:this.group.visible,position:this.group.position.toArray(),rotation:this.group.quaternion.toArray(),scale:this.group.scale.toArray(),bones:Object.fromEntries(this.bones.map(b=>[b.name,{p:(this.legacyRest?b.position.clone().sub(this.rest[b.name]).add(this.legacyRest[b.name]):b.position).toArray(),q:b.quaternion.toArray()}])),pins:Object.fromEntries(Object.entries(this.pins).map(([n,v])=>[n,v.toArray()]))};}
 restore(s){this.group.visible=s.visible;this.group.position.fromArray(s.position);this.group.quaternion.fromArray(s.rotation);this.group.scale.fromArray(s.scale);for(const[n,v]of Object.entries(s.bones)){if(this.map[n]){this.map[n].position.fromArray(v.p);if(this.legacyRest)this.map[n].position.sub(this.legacyRest[n]).add(this.rest[n]);this.map[n].quaternion.fromArray(v.q);}}this.pins=Object.fromEntries(Object.entries(s.pins||{}).map(([n,p])=>[n,V(...p)]));this.update();}
}
