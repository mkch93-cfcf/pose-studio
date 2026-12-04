import {
  BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  Quaternion, SphereGeometry, Vector3
} from 'three';

const up=new Vector3(0,1,0);

function sculpt(){
  const positions=[], colors=[];
  function triangle(a,b,c,color){
    positions.push(...a,...b,...c);
    const {r,g,b:blue}=new Color(color);
    colors.push(r,g,blue,r,g,blue,r,g,blue);
  }
  function add(geometry,color){
    const {position}=geometry.attributes;
    const indices=geometry.index;
    const point=i=>{
      const index=indices?indices.getX(i):i;
      return [position.getX(index),position.getY(index),position.getZ(index)];
    };
    for(let i=0;i<(indices?.count??position.count);i+=3)triangle(point(i),point(i+1),point(i+2),color);
    geometry.dispose();
  }
  function oval(center,size,color,yaw=0){
    const geometry=new SphereGeometry(1,10,6).scale(...size).rotateY(yaw).translate(...center);
    add(geometry,color);
  }
  function limb(start,end,base,tip,color){
    const from=new Vector3(...start), to=new Vector3(...end);
    const axis=to.clone().sub(from);
    const geometry=new CylinderGeometry(tip,base,axis.length(),6);
    const center=from.add(to).multiplyScalar(.5);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(up,axis.normalize())).translate(...center.toArray());
    add(geometry,color);
  }
  function chain(points,radii,color){
    for(let i=1;i<points.length;i++)limb(points[i-1],points[i],radii[i-1],radii[i],color);
  }
  function fin(outline,front,back,color,shade=color){
    for(let i=0;i<outline.length;i++){
      const a=outline[i],b=outline[(i+1)%outline.length];
      triangle(a,b,front,color);
      triangle(b,a,back,shade);
    }
  }
  function finish(){
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
  }
  return {triangle,oval,limb,chain,fin,finish};
}

function crawdad(model,shell,light,dark){
  model.oval([0,.135,.10],[.144,.100,.228],shell);
  model.oval([0,.117,.252],[.106,.076,.103],light);
  for(let i=0;i<5;i++){
    const width=.133-i*.014;
    model.oval([0,.091-i*.006,-.075-i*.073],[width,.073-i*.008,.082],i%2?light:shell);
  }
  for(let i=-2;i<=2;i++){
    model.oval([i*.052,.034,-.464+Math.abs(i)*.018],[.047,.027,.116],i%2?light:dark,i*.20);
  }
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const z=.18-i*.083;
      model.chain([[side*.10,.112,z],[side*(.218-i*.009),.062,z-.024],[side*(.284-i*.014),.014,z-.087]],
        [.022,.013,.006],dark);
    }
    const wrist=[side*.217,.042,.353];
    model.chain([[side*.103,.126,.232],[side*.213,.077,.264],wrist],[.035,.027,.024],shell);
    model.oval([side*.222,.044,.427],[.065,.042,.119],light,side*.08);
    model.chain([[side*.266,.043,.461],[side*.287,.031,.530],[side*.242,.016,.599]],[.038,.028,.005],shell);
    model.chain([[side*.189,.041,.462],[side*.170,.030,.521],[side*.196,.016,.568]],[.030,.022,.005],dark);
    model.oval([side*.073,.177,.292],[.022,.025,.022],0x211819);
    model.chain([[side*.092,.138,.286],[side*.166,.165,.375],[side*.274,.112,.548]],[.013,.008,.002],light);
  }
}

function crab(model,shell,light,dark){
  model.oval([0,.098,.014],[.304,.110,.217],light);
  model.oval([0,.146,-.012],[.346,.131,.238],shell);
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const z=.15-i*.105;
      const knee=side*(.482+.035*Math.sin(i));
      model.chain([[side*.264,.105,z],[knee,.105,z-.012],[knee+side*.093,.015,z-.108]],
        [.033,.024,.008],i%2?shell:dark);
    }
    const wrist=[side*.330,.056,.294];
    model.chain([[side*.195,.121,.159],[side*.340,.103,.194],wrist],[.056,.041,.037],dark);
    model.oval([side*.327,.051,.357],[.107,.050,.106],light,side*.27);
    model.chain([[side*.409,.051,.378],[side*.441,.038,.445],[side*.357,.017,.497]],
      [.051,.035,.006],shell);
    model.chain([[side*.263,.048,.375],[side*.242,.032,.429],[side*.295,.018,.469]],
      [.041,.028,.007],dark);
    model.limb([side*.114,.155,.168],[side*.132,.217,.226],.022,.014,light);
    model.oval([side*.136,.220,.233],[.022,.025,.025],0x251a17);
  }
}

function turtle(model,shell,light,dark){
  const sides=12;
  const layers=[[.07,.235,.308],[.133,.288,.350],[.195,.270,.327],[.251,.216,.271],[.288,.106,.147]];
  const rings=layers.map(([y,x,z],level)=>Array.from({length:sides},(_,i)=>{
    const angle=(i+(level>2?.5:0))*2*Math.PI/sides;
    return [x*Math.cos(angle),y,z*Math.sin(angle)-.024];
  }));
  for(let row=0;row<rings.length-1;row++){
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      const a=rings[row][i],b=rings[row][j],c=rings[row+1][i],d=rings[row+1][j];
      const tint=row===0?dark:(i+row)%3===0?light:shell;
      model.triangle(a,c,b,tint);
      model.triangle(b,c,d,row===0 && i%2===0?shell:tint);
    }
  }
  for(let i=0;i<sides;i++)model.triangle(rings.at(-1)[i],[0,.304,-.024],rings.at(-1)[(i+1)%sides],i%3?light:shell);

  // In the fully tucked pose, a recessed plastron closes the underside.
  const rim=rings[0];
  const center=[0,.019,-.024];
  const plastron=rim.map(([x,,z])=>[x*.91,center[1],center[2]+(z-center[2])*.93]);
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    model.triangle(plastron[i],rim[i],plastron[j],0xaa9564);
    model.triangle(plastron[j],rim[i],rim[j],0x887750);
    model.triangle(plastron[i],plastron[j],center,0xaa9564);
  }
}

const koi={
  rings:[[.48,.026,.032,-.012],[.41,.088,.069,0],[.31,.120,.108,.009],[.19,.133,.126,.018],
    [.055,.125,.120,.014],[-.07,.102,.097,.010],[-.19,.076,.075,.002],[-.28,.054,.052,-.002],[-.366,.030,.031,0]],
  colors:[0xf2e4ce,0xce4d25,0xf0a15f,0xd8cab4],
  markings:[[1,2],[0,1,2,3],[1,2,3],[],[1,2,3],[2,3,4],[8,9,0],[8,9]],
  fin:0xe2b995, finShade:0xae6342, fork:.077, tailHeight:.186, dorsalHeight:.224, dorsalEnd:-.14,
  eye:[.104,.039,.354], eyeSize:.019
};
const carp={
  rings:[[.48,.027,.031,-.029],[.396,.086,.077,-.004],[.286,.121,.127,.016],[.153,.137,.167,.036],
    [.015,.132,.158,.028],[-.112,.115,.129,.014],[-.22,.085,.088,.003],[-.301,.054,.054,0],[-.377,.034,.034,0]],
  colors:[0xa99862,0x5f6040,0xbcab77,0xc2af8a],
  fin:0x9f8145,finShade:0x68543e,fork:.061,tailHeight:.176,dorsalHeight:.258,dorsalEnd:-.229,
  eye:[.103,.032,.340],eyeSize:.020
};
const catfish={
  rings:[[.492,.052,.025,-.031],[.433,.127,.055,-.023],[.324,.174,.083,-.013],[.20,.157,.097,0],
    [.06,.134,.097,.007],[-.10,.099,.087,.009],[-.223,.071,.068,.005],[-.312,.049,.047,0],[-.389,.032,.030,0]],
  colors:[0x6f8585,0x45595d,0x829491,0xb0b8a5],
  fin:0x52686c,finShade:0x3d4d51,fork:.021,tailHeight:.132,dorsalHeight:.177,dorsalEnd:-.027,
  eye:[.136,.025,.355],eyeSize:.014,whiskers:true
};

function fish(model,profile){
  const sides=10;
  const rings=profile.rings.map(([z,width,height,y])=>Array.from({length:sides},(_,i)=>{
    const angle=i*2*Math.PI/sides;
    return [width*Math.cos(angle),y+height*Math.sin(angle),z];
  }));
  for(let row=0;row<rings.length-1;row++){
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      let palette=i>=6 && i<=8?3:((i+row)%3===0?2:0);
      if(profile.markings?profile.markings[row].includes(i):i>=1 && i<=3)palette=1;
      const tint=profile.colors[palette];
      model.triangle(rings[row][i],rings[row+1][i],rings[row][j],tint);
      model.triangle(rings[row][j],rings[row+1][i],rings[row+1][j],tint);
    }
  }
  const [noseZ,,,noseY]=profile.rings[0];
  const [tailZ,,,tailY]=profile.rings.at(-1);
  for(let i=0;i<sides;i++){
    const next=(i+1)%sides;
    model.triangle([0,noseY,noseZ],rings[0][i],rings[0][next],profile.colors[0]);
    model.triangle([0,tailY,tailZ],rings.at(-1)[next],rings.at(-1)[i],profile.colors[0]);
  }
  model.fin([[0,.037,tailZ+.02],[0,profile.tailHeight,-.552],[0,.054,-.557],
    [0,0,-.557+profile.fork],[0,-.054,-.557],[0,-profile.tailHeight*.91,-.546],[0,-.032,tailZ+.02]],
    [.012,0,-.461],[-.012,0,-.461],profile.fin,profile.finShade);
  model.fin([[0,profile.rings[3][2]+profile.rings[3][3]-.01,.158],[0,profile.dorsalHeight,.085],
    [0,profile.rings[5][2]+profile.rings[5][3]-.018,profile.dorsalEnd]],
    [.015,(profile.dorsalHeight+.14)/2,.063],[-.015,(profile.dorsalHeight+.14)/2,.063],profile.fin,profile.finShade);
  model.fin([[0,-.052,-.176],[0,-.124,-.290],[0,-.044,-.359]],
    [.009,-.077,-.272],[-.009,-.077,-.272],profile.fin,profile.finShade);
  for(const side of [-1,1]){
    const [x,y,z]=profile.eye;
    model.oval([side*x,y,z],[profile.eyeSize*.68,profile.eyeSize,profile.eyeSize],0x242322);
    model.oval([side*(x+.007),y+.003,z+.005],[.006,.006,.006],0xd4bb82);
    model.fin([[side*.108,-.039,.266],[side*.243,-.083,.122],[side*.192,-.077,.015],[side*.104,-.074,.133]],
      [side*.154,-.048,.152],[side*.154,-.078,.152],profile.fin,profile.finShade);
    if(profile.whiskers){
      model.chain([[side*.112,-.034,.429],[side*.241,-.045,.462],[side*.350,-.035,.359],[side*.404,-.059,.244]],
        [.014,.009,.005,.002],0x99a39a);
      model.chain([[side*.078,-.046,.465],[side*.174,-.082,.474],[side*.235,-.102,.422]],
        [.011,.006,.002],0x99a39a);
      model.chain([[side*.042,-.051,.477],[side*.091,-.099,.502],[side*.120,-.117,.448]],
        [.009,.005,.002],0x89958c);
    }
  }
}

const fishAsset=(label,length,profile)=>({label,length,fish:true,build:model=>fish(model,profile)});

export const fishJointNames=['body','tail'];
export const animalAssets=new Map([
  ['crawdad10',{label:'Crawdad · 10 cm',length:.10,build:m=>crawdad(m,0x973e28,0xba5636,0x74392d)}],
  ['crawdad17',{label:'Crawdad · 17 cm',length:.17,build:m=>crawdad(m,0x974e3c,0xc47b54,0x704437)}],
  ['crabMedium',{label:'Crab · Medium',length:.14,axis:'x',build:m=>crab(m,0xb76f44,0xcc8e52,0x8c5440)}],
  ['crabLarge',{label:'Crab · Large',length:.24,axis:'x',build:m=>crab(m,0x984144,0xbd6354,0x76363b)}],
  ['koi',fishAsset('Koi · 20 cm',.20,koi)],
  ['carp',fishAsset('Carp · 30 cm',.30,carp)],
  ['catfish',fishAsset('Catfish · 50 cm',.50,catfish)],
  ['turtle12',{label:'Turtle · 12 cm',length:.12,build:m=>turtle(m,0x6f633c,0x978054,0x4f4d30)}],
  ['turtle20',{label:'Turtle · 20 cm',length:.20,build:m=>turtle(m,0x666c42,0x8e9461,0x414e36)}],
  ['turtle30',{label:'Turtle · 30 cm',length:.30,build:m=>turtle(m,0x534e38,0x777054,0x414632)}]
]);

export function buildAnimalModel({length,axis='z',build,fish:rigged}){
  const model=sculpt();
  build(model);
  const geometry=model.finish();
  geometry.computeBoundingBox();
  const {min,max}=geometry.boundingBox;
  const scale=length/(max[axis]-min[axis]);
  const origin=geometry.boundingBox.getCenter(new Vector3());
  origin.y=min.y;
  geometry.translate(-origin.x,-origin.y,-origin.z).scale(scale,scale,scale);
  const joints=rigged?[[0,.01,.10],[0,0,-.24]].map(point=>new Vector3(...point).sub(origin).multiplyScalar(scale)):[];
  return {geometry,joints};
}
