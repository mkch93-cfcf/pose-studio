import * as T from 'three';

export function makePhotoStudio(){
  const room=new T.Group(), lights=[];
  const mat=color=>new T.MeshStandardMaterial({color,roughness:.84,flatShading:true});
  const white=mat(0xeeeeec),wall=mat(0xa7a7a5),dark=mat(0x252629),metal=mat(0x45474b);
  const luminous=new T.MeshBasicMaterial({color:0xfffcf5});
  function mesh(parent,geometry,material,x,y,z){
    const m=new T.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);m.receiveShadow=true;return m;
  }
  const box=(p,m,x,y,z,w,h,d)=>mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z);
  function rod(p,a,b,r,m=metal){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),axis=end.clone().sub(start);
    const tube=mesh(p,new T.CylinderGeometry(r,r,axis.length(),8),m,...start.lerp(end,.5).toArray());
    tube.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());return tube;
  }
  box(room,mat(0x454548),0,-.075,.5,8,.14,9);
  // Inward-facing walls let the editor camera look through the shell from outside.
  function panel(x,y,z,w,h,angle,m){
    const plane=mesh(room,new T.PlaneGeometry(w,h),m,x,y,z);plane.rotation.y=angle;return plane;
  }
  for(const [x,z,w,a] of [[0,-4,8,0],[-4,.5,9,Math.PI/2],[4,.5,9,-Math.PI/2],[0,5,8,Math.PI]]){
    panel(x,1.8,z,w,3.6,a,wall);
    panel(x+.004*Math.sin(a),.20,z+.004*Math.cos(a),w,.4,a,mat(0x808082));
  }
  const ceiling=panel(0,3.6,.5,8,9,0,dark);ceiling.rotation.x=Math.PI/2;
  for(const z of [-3.8,-1.6,.6,2.8,4.85])box(room,dark,0,3.52,z,8,.13,.09);
  for(const x of [-2.2,2.2])for(const z of [-2,1.8])box(room,luminous,x,3.49,z,.23,.04,1.6);

  // A single strip of paper sweeps continuously from the wall onto the floor.
  const profile=[[2,.006],[-2.55,.006]];
  for(let i=1;i<=10;i++){
    const a=i*Math.PI/20;profile.push([-2.55-.65*Math.sin(a),.006+.65*(1-Math.cos(a))]);
  }
  profile.push([-3.2,2.95]);
  const vertices=[],indices=[];
  for(const [z,y] of profile)vertices.push(-1.85,y,z,1.85,y,z);
  for(let i=0;i<profile.length-1;i++){const j=2*i;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  const paper=new T.BufferGeometry();paper.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  paper.setIndex(indices);paper.computeVertexNormals();mesh(room,paper,white,0,0,0);
  rod(room,[-1.96,2.96,-3.2],[1.96,2.96,-3.2],.05,dark);

  // Editing station, door and a contact sheet along the return wall.
  box(room,white,-3.35,.78,2.8,1.1,.07,1.9);
  for(const z of [1.93,3.67])box(room,white,-3.35,.38,z,1.06,.76,.045);
  box(room,dark,-3.58,1.14,2.7,.06,.47,.76);
  box(room,mat(0x64889b),-3.54,1.14,2.7,.012,.40,.68);
  box(room,metal,-3.58,.87,2.7,.08,.18,.09);
  box(room,white,-2.55,.45,2.7,.43,.06,.43);
  for(const x of [-2.73,-2.37])for(const z of [2.52,2.88])box(room,white,x,.21,z,.04,.42,.04);
  panel(-3.99,1.05,-1.85,.92,2.1,Math.PI/2,white);
  box(room,metal,-3.94,1,-1.51,.07,.05,.12);
  for(let i=0;i<14;i++){
    const z=.45+(i%5)*.26,y=1.52+Math.floor(i/5)*.28+.045*Math.sin(i);
    panel(-3.99,y,z,.21,.25,Math.PI/2,white);
    panel(-3.98,y+.012,z,.175,.19,Math.PI/2,i%2?metal:dark);
  }

  function stand(label,x,z,height,type){
    const group=new T.Group();room.add(group);group.position.set(x,0,z);
    group.rotation.y=Math.atan2(-x,-z);
    rod(group,[0,.15,0],[0,height,0],.018);
    rod(group,[0,.17,0],[0,height*.55,0],.029,dark);
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3;rod(group,[0,.38,0],[.45*Math.cos(a),.014,.45*Math.sin(a)],.017);
    }
    const offset=type==='boom'?.75:0;
    if(offset)rod(group,[0,height,-.35],[0,height,offset],.023);
    const head=new T.Group();group.add(head);head.position.set(0,height,offset);
    head.rotation.x=type==='boom'?.75:.30;
    const sides=type==='softbox'?4:type==='boom'?12:10;
    const radius=type==='softbox'?.48:type==='boom'?.43:.14;
    const hood=mesh(head,new T.CylinderGeometry(radius,.085,.32,sides),dark,0,0,.13);
    hood.rotation.x=Math.PI/2;
    const face=mesh(head,new T.CircleGeometry(radius*.96,sides),luminous,0,0,.292);
    if(type==='softbox'){hood.rotation.y=Math.PI/4;face.rotation.z=Math.PI/4;
      // Rotate the cross-section about its optical axis.
      hood.rotation.set(Math.PI/2,Math.PI/4,0);head.scale.y=1.22;}
    const lamp=new T.SpotLight(0xfff8ee,10,8,.86,.65,2);
    head.add(lamp,lamp.target);lamp.position.z=.30;lamp.target.position.z=1;
    lights.push({label,group,home:[x,z]});
  }
  stand('Left softbox',-2.1,-.75,1.92,'softbox');
  stand('Right softbox',2.12,-.7,1.95,'softbox');
  stand('Spotlight',-2.7,1.8,2.55,'spot');
  stand('Boom light',2.65,1.85,2.75,'boom');
  room.visible=false;
  return {room,lights};
}
