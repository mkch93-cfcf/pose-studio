import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const halfWidth=4.65;
const back=-6.25;
const front=4.15;
const cellFront=-2.85;
const wallHeight=3.02;

export function makePrisonBasement(){
  const room=new T.Group();
  room.name='Prison basement';
  room.visible=false;

  const material=(color,roughness=.94,metalness=0)=>new T.MeshStandardMaterial({
    color,roughness,metalness,flatShading:true
  });
  const palette=colors=>colors.map(color=>material(color));
  const wall=palette([0x484945,0x4c4e49,0x53544d,0x565950,0x5d5c51,0x414743]);
  const floor=palette([0x4a4b46,0x50504a,0x55554f,0x5a594f,0x454945,0x4e514a]);
  const trim=palette([0x646359,0x6b695d,0x585a52,0x565851,0x5f6056]);
  const vault=palette([0x3c403d,0x434642,0x464743,0x4b4b44]);
  const mortar=material(0x292c28);
  const iron=material(0x262a2a,.68,.48);
  const edgeIron=material(0x47413a,.73,.35);
  const oak=material(0x40312a);
  const oldOak=material(0x514035);
  const flame=new T.MeshBasicMaterial({color:0xffcb76,toneMapped:false});
  const receiveOnly=new Map();
  const shadowCasters=new Map();
  let seed=137;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const choose=values=>values[Math.floor(random()*values.length)];

  // Batch the static parts by material and shadow behavior.
  function add(geometry,mat,x=0,y=0,z=0,castShadow=true){
    geometry.translate(x,y,z);
    const batches=castShadow?shadowCasters:receiveOnly;
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(geometry);
  }
  function box(mat,x,y,z,w,h,d,yaw=0){
    const geometry=new T.BoxGeometry(w,h,d);
    if(yaw)geometry.rotateY(yaw);
    add(geometry,mat,x,y,z);
  }
  function polygon(points,mat,z,depth){
    const shape=new T.Shape();
    points.forEach(([x,y],i)=>i===0?shape.moveTo(x,y):shape.lineTo(x,y));
    shape.closePath();
    add(new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}),mat,0,0,z);
  }
  function face(vertices,indices){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices.flat(),3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  function tile(w,h,relief){
    const x=w/2,y=h/2;
    const clip=Math.min(x,y)*(.12+.16*random());
    const rim=[[-x+clip,-y],[x-clip,-y],[x,-y+clip],[x,y-clip],
      [x-clip,y],[-x+clip,y],[-x,y-clip],[-x,-y+clip]];
    const vertices=[...rim.map(([u,v])=>[u,v,0]),
      ...rim.map(([u,v])=>[u*(1-clip/x*.6),v*(1-clip/y*.6),relief])];
    const indices=[];
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      indices.push(i,j,j+8,i,j+8,i+8);
    }
    for(let i=1;i<7;i++)indices.push(8,i+8,i+9);
    return face(vertices,indices);
  }

  // Set the floor surface at the posing plane and stagger the flagstone joints.
  const floorBase=new T.PlaneGeometry(2*halfWidth,front-back);
  floorBase.rotateX(-Math.PI/2);
  add(floorBase,mortar,0,-.024,(front+back)/2,false);
  for(let z=back,row=0;z<front-.01;row++){
    const depth=Math.min(front-z,.78+.22*random());
    for(let x=-halfWidth,i=0;x<halfWidth-.01;i++){
      const width=Math.min(halfWidth-x,i===0&&row%2?.42:.83+.41*random());
      if(width>.06 && depth>.06){
        const slab=tile(width-.021,depth-.024,.011+.008*random());
        slab.rotateX(-Math.PI/2);
        add(slab,choose(floor),x+width/2,-.021,z+depth/2,false);
      }
      x+=width;
    }
    z+=depth;
  }
  function masonry(x,z,width,height,yaw,bottom=0){
    const plane=new T.PlaneGeometry(width,height).rotateY(yaw);
    add(plane,mortar,x,bottom+height/2,z,false);
    for(let y=0,row=0;y<height-.01;row++){
      const course=Math.min(height-y,.30+.085*random());
      for(let u=-width/2,i=0;u<width/2-.01;i++){
        const run=Math.min(width/2-u,i===0&&row%2?.36:.63+.34*random());
        if(run>.06 && course>.04){
          const block=tile(run-.023,course-.019,.027+.023*random()).rotateY(yaw);
          const along=u+run/2;
          add(block,choose(wall),x+along*Math.cos(yaw),bottom+y+course/2,z-along*Math.sin(yaw),false);
        }
        u+=run;
      }
      y+=course;
    }
  }
  masonry(0,back,2*halfWidth,wallHeight,0);
  for(const side of [-1,1]){
    // Inward-facing side walls leave the room open to the orbit camera.
    masonry(side*halfWidth,(front+back)/2,front-back,wallHeight,-side*Math.PI/2);
    for(const z of [1.7,-.7,cellFront]){
      for(let y=.21;y<wallHeight;y+=.42)box(choose(trim),side*4.51,y,z,.24,.40,.38);
    }
  }
  for(const x of [-1.35,1.325]){
    box(mortar,x,1.49,(back+cellFront)/2,.31,2.98,cellFront-back);
    for(const side of [-1,1])masonry(x+side*.157,(back+cellFront)/2,cellFront-back,2.98,side*Math.PI/2);
  }

  // The faceted barrel vault is open from above. Its ribs frame the main floor.
  function ceiling(z0,z1,spring,rise,materials){
    for(let i=0;i<12;i++){
      const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
      const xl=-halfWidth*Math.cos(a),xr=-halfWidth*Math.cos(b);
      const yl=spring+rise*Math.sin(a),yr=spring+rise*Math.sin(b);
      add(face([[xl,yl,z0],[xr,yr,z0],[xr,yr,z1],[xl,yl,z1]],[0,1,2,0,2,3]),
        choose(materials),0,0,0,false);
    }
  }
  for(let z=back;z<front;z+=.84)ceiling(z,Math.min(z+.817,front),wallHeight,1.48,vault);
  for(const z of [3.8,1.7,-.7,cellFront,-4.9])ceiling(z-.12,z+.12,wallHeight-.13,1.43,trim);

  function arch(x,rise,radius,spring){
    const ring=.28;
    const angleAt=i=>i*Math.PI/11;
    const point=(a,r,h)=>[x+r*Math.cos(a),spring+h*Math.sin(a)];
    const slabStart=cellFront-.21;
    const top=Math.min(wallHeight,spring+rise+ring+.08);
    for(let i=0;i<11;i++){
      const a=angleAt(i),b=angleAt(i+1);
      const outerA=point(a,radius+ring,rise+ring),outerB=point(b,radius+ring,rise+ring);
      polygon([outerA,outerB,[outerB[0],top],[outerA[0],top]],choose(wall),slabStart,.36);
      const gap=.011;
      polygon([point(a+gap,radius,rise),point(a+gap,radius+ring,rise+ring),
        point(b-gap,radius+ring,rise+ring),point(b-gap,radius,rise)],
        choose(trim),slabStart,.45+(i===5?.025:0));
    }
    for(const side of [-1,1]){
      for(let i=0;i<5;i++){
        const course=spring/5;
        box(choose(trim),x+side*(radius+ring/2),course*(i+.5),cellFront+.015,ring,course-.016,.44);
      }
      box(choose(trim),x+side*(radius+ring/2),.095,cellFront+.045,ring+.067,.19,.49);
    }
    if(top<wallHeight)box(choose(wall),x,(top+wallHeight)/2,cellFront-.03,2*(radius+ring),wallHeight-top,.35);
  }
  const bays=[{x:-2.70,radius:1.06,rise:.89},{x:0,radius:1.06,rise:.89},{x:2.65,radius:.86,rise:.77}];
  const spring=1.78;
  let edge=-halfWidth;
  for(const {x,radius,rise} of bays){
    const outside=radius+.28;
    if(x-outside>edge)box(choose(wall),(edge+x-outside)/2,wallHeight/2,cellFront-.017,x-outside-edge,wallHeight,.38);
    arch(x,rise,radius,spring);
    edge=x+outside;
  }
  box(choose(wall),(edge+halfWidth)/2,wallHeight/2,cellFront-.017,halfWidth-edge,wallHeight,.38);
  box(choose(trim),0,wallHeight-.036,cellFront+.022,2*halfWidth,.105,.46);

  function gate(x,yaw){
    const width=1.97;
    const hinge=x-width/2;
    const depth=cellFront+.13;
    const place=(mat,u,y,w,h,d)=>box(mat,hinge+u*Math.cos(yaw),y,depth-u*Math.sin(yaw),w,h,d,yaw);
    for(const u of [0,width])place(edgeIron,u,.88,.063,1.68,.074);
    for(const y of [.10,.96,1.66])place(edgeIron,width/2,y,width,.055,.066);
    for(let i=1;i<=7;i++)place(iron,width*i/8,.88,.036,1.58,.045);
    place(edgeIron,width-.14,1.025,.27,.15,.086);
    for(const y of [.36,1.41])place(edgeIron,0,y,.12,.13,.11);
    for(let i=-3;i<=3;i++){
      const dx=i*.244;
      const height=.83*Math.sqrt(1-(dx/1.06)**2);
      box(iron,x+dx,spring+height/2-.055,depth,.038,height,.055);
    }
  }
  gate(-2.70,-.56);
  gate(0,0);

  // A short return stair and dark timber door suggest an exit above the basement.
  for(let i=0;i<8;i++){
    const height=(i+1)*.18;
    box(choose(trim),2.65,height/2,cellFront-.38-i*.31,1.48,height,.325);
  }
  box(choose(trim),2.65,.72,-5.89,1.48,1.44,.65);
  box(mortar,2.65,2.159,-6.19,1.47,1.43,.13);
  for(let i=0;i<6;i++)box(i%2?oak:oldOak,2.65+(i-2.5)*.212,2.135,-6.104,.198,1.37,.09);
  for(const y of [1.68,2.51])box(iron,2.65,y,-6.035,1.31,.09,.06);

  function lantern(x,z){
    const y=1.96;
    box(edgeIron,x,y+.18,z-.09,.11,.14,.29);
    box(iron,x,y+.125,z,.22,.06,.20);
    box(iron,x,y-.15,z,.19,.06,.18);
    for(const dx of [-.083,.083])for(const dz of [-.071,.071])box(iron,x+dx,y-.01,z+dz,.023,.26,.022);
    const glow=new T.OctahedronGeometry(.092).scale(.79,1.32,.79);
    add(glow,flame,x,y-.013,z,false);
    const light=new T.PointLight(0xffab58,16,5.1,2);
    light.position.set(x,y,z+.13);
    room.add(light);
  }
  lantern(-3.91,cellFront+.36);
  lantern(1.34,cellFront+.36);

  // Keep the center clear for the cast. The set dressing stays along the walls.
  box(oldOak,-3.85,.39,-4.77,.56,.10,1.57);
  for(const z of [-5.36,-4.2])box(oak,-3.85,.17,z,.49,.34,.10);
  const barrelX=3.94,barrelZ=-1.14;
  add(new T.CylinderGeometry(.276,.245,.59,9),oldOak,barrelX,.295,barrelZ);
  for(const y of [.12,.48])add(new T.CylinderGeometry(.281,.281,.046,9),edgeIron,barrelX,y,barrelZ);
  box(iron,-2.69,.003,.16,.63,.035,.56);
  for(let i=0;i<5;i++)box(mortar,-2.69+(i-2)*.105,.022,.16,.052,.01,.42);
  for(let i=0;i<24;i++){
    const side=i%2?-1:1;
    const rubble=new T.DodecahedronGeometry(.035+.083*random());
    rubble.scale(1,.53,.77).rotateY(random()*Math.PI);
    add(rubble,choose(trim),side*(3.8+.69*random()),.027,-5.83+8.9*random());
  }

  const key=new T.SpotLight(0xb6ccff,48,13,.55,.74,2);
  key.position.set(-2.3,3.7,2.25);
  key.target.position.set(.35,.73,-.55);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.camera.near=.5;
  key.shadow.normalBias=.026;
  room.add(key,key.target);
  const stairLight=new T.PointLight(0x91bee0,12,4.1,2);
  stairLight.position.set(2.68,2.65,-5.43);
  room.add(stairLight);

  for(const [batches,castShadow] of [[receiveOnly,false],[shadowCasters,true]]){
    for(const [mat,geometries] of batches){
      const prepared=geometries.map(g=>(g.index?g.toNonIndexed():g).deleteAttribute('uv'));
      const mesh=new T.Mesh(mergeGeometries(prepared),mat);
      mesh.castShadow=castShadow;
      mesh.receiveShadow=true;
      room.add(mesh);
      for(const geometry of new Set([...prepared,...geometries]))geometry.dispose();
    }
  }
  return room;
}
