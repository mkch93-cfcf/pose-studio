import {BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute, Vector3, MathUtils} from 'three';

// Bind landmarks in studio coordinates, with the scan facing +Z.
const landmarks = {
  pelvis:[0,.95,-.015], spine1:[0,1.055,0], spine2:[0,1.17,0],
  spine3:[0,1.30,-.012], neck:[0,1.465,-.05], head:[0,1.53,-.032]
};
for(const [side,sign] of [['L',1],['R',-1]]){
  const limb={
    clavicle:[.05,1.39,-.045], shoulder:[.149,1.377,-.05],
    elbow:[.309,1.145,-.022], wrist:[.437,.973,.018], hand:[.482,.903,.028],
    hip:[.083,.945,-.018], knee:[.095,.515,-.028], ankle:[.101,.18,-.057],
    toes:[.106,.034,.052]
  };
  for(const [name,[x,y,z]] of Object.entries(limb))landmarks[side+'_'+name]=[sign*x,y,z];
}
const smooth = MathUtils.smoothstep;
const heelRadius=.0035, heelTop=.105, heelZ=-.098;
const originalScanHeight=1.72;
export const femaleStandingHeight=1.82;
export const pumpPlatformHeight=.0508; // Two inches in studio metres.
const scanHeightGain=femaleStandingHeight-originalScanHeight;

// Shares of the added stature, measured on the original 1.72 m bind mesh.
// Smooth each interval into the next so the knee and jaw keep their contours.
const statureBands=[
  [.18,.515,.30], [.515,.945,.40], [.945,1.39,.25], [1.39,1.49,.05]
];
function heightOffset(y,gain) {
  let offset=0;
  for(const [low,high,share] of statureBands)offset+=gain*share*smooth(y,low,high);
  return offset;
}

export function reshapeFemaleBody(geometry,gain) {
  const {position,normal}=geometry.attributes;
  const n=new Vector3();
  for(let i=0;i<position.count;i++){
    const y=position.getY(i);
    position.setY(i,y+heightOffset(y,gain));
    // Transform the authored normal using the slope of the height mapping.
    if(normal)for(const [low,high,share] of statureBands){
      if(y<=low || y>=high)continue;
      const t=(y-low)/(high-low);
      n.fromBufferAttribute(normal,i);
      n.y/=1+gain*share*6*t*(1-t)/(high-low);
      n.normalize();
      normal.setXYZ(i,n.x,n.y,n.z);
      break;
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export function refitFemaleStature(bones,gain) {
  const heights=new Map();
  for(const bone of bones){
    const parentY=heights.get(bone.parent)??0;
    const y=parentY+bone.position.y;
    heights.set(bone,y);
    bone.position.y+=heightOffset(y,gain)-heightOffset(parentY,gain);
  }
}

function shapeHeels(geometry) {
  const {position,normal}=geometry.attributes;
  const changedNormals=new Map();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
    if(y>=.143 || z>=(y<.100?-.089:-.080))continue;
    const cx=Math.sign(x)*.099;
    const sourceZ=-.123+.009*(Math.min(y,heelTop)/heelTop)**2;
    const dx=x-cx, dz=z-sourceZ;
    const distance=Math.hypot(dx,dz);
    const nx=dx/(distance||1), nz=dz/(distance||1);
    if(y<.100){
      const cap=y<.006;
      const r=cap?heelRadius*Math.min(1,distance/.008):heelRadius;
      const height=MathUtils.clamp((y-.006)/(.100-.006),0,1)*heelTop;
      position.setXYZ(i,cx+r*nx,height,heelZ+r*nz);
      if(normal)normal.setXYZ(i,cap?0:nx,cap?-1:0,cap?0:nz);
      continue;
    }
    // Flare outward from the stem tangent, then ease back into the scan
    // at the rounded counter. Fade forward into the unmodified arch.
    const blend=(1-smooth(y,.100,.143))*smooth(-z,.080,.098);
    position.setXYZ(i,MathUtils.lerp(x,cx+heelRadius*nx,blend),
      y+(heelTop-.100)*blend,MathUtils.lerp(z,heelZ+heelRadius*nz,blend));
    if(normal)changedNormals.set(i,new Vector3());
  }
  if(!changedNormals.size)return;

  // Shade the reshaped faces using their new slopes, keeping the scan's
  // authored normals everywhere else.
  const indices=geometry.index.array;
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  for(let j=0;j<indices.length;j+=3){
    const ia=indices[j], ib=indices[j+1], ic=indices[j+2];
    const na=changedNormals.get(ia), nb=changedNormals.get(ib), nc=changedNormals.get(ic);
    if(!na && !nb && !nc)continue;
    a.fromBufferAttribute(position,ia);
    b.fromBufferAttribute(position,ib).sub(a);
    c.fromBufferAttribute(position,ic).sub(a);
    const face=b.cross(c);
    na?.add(face); nb?.add(face); nc?.add(face);
  }
  for(const [i,n] of changedNormals){
    if(n.lengthSq()===0)continue;
    n.normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
}

// Keep the shoe upper and the body rigidly elevated. Stretch a thin band
// around the original outsole, leaving the open arch between sole and stem.
export function platformPumpGeometry(source) {
  const result=new BufferGeometry();
  result.setIndex(source.index);
  for(const [name,attribute] of Object.entries(source.attributes))
    result.setAttribute(name,name==='position' || name==='normal'?attribute.clone():attribute);
  const {position,normal}=result.attributes;
  const n=new Vector3();
  for(let i=0;i<position.count;i++){
    const y=position.getY(i);
    let height=y+pumpPlatformHeight, slope=1;
    if(y<heelTop && position.getZ(i)<-.089){
      slope=1+pumpPlatformHeight/heelTop;
      height=y*slope;
    }else if(y<.018){
      const t=MathUtils.clamp((y-.012)/.006,0,1);
      height=Math.max(0,y-.002*(1-smooth(y,.002,.012)))+pumpPlatformHeight*t*t*(3-2*t);
      slope+=pumpPlatformHeight*6*t*(1-t)/.006;
    }
    position.setY(i,height);
    if(normal && slope!==1){
      n.fromBufferAttribute(normal,i);n.y/=slope;n.normalize();
      normal.setXYZ(i,n.x,n.y,n.z);
    }
  }
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

export function fitFemaleSkeleton(figure) {
  const points = Object.fromEntries(Object.entries(landmarks).map(([name,xyz]) =>
    [name,new Vector3(...xyz)]));
  for (const bone of figure.bones) {
    bone.position.copy(points[bone.name]);
    if (bone.parent.isBone) bone.position.sub(points[bone.parent.name]);
  }
  refitFemaleStature(figure.bones,scanHeightGain);
}

export function skinFemaleMesh(geometry,bones) {
  geometry.computeBoundingBox();
  const {min,max}=geometry.boundingBox;
  const scale=originalScanHeight/(max.y-min.y);
  geometry.translate(0,-min.y,0);
  geometry.scale(scale,scale,scale);
  geometry.rotateY(-Math.PI/2);
  const pos=geometry.attributes.position;
  shapeHeels(geometry);
  const indices=new Uint8Array(pos.count*4), weights=new Float32Array(pos.count*4);
  const ids=Object.fromEntries(bones.map((b,i)=>[b.name,i]));
  for (let i=0; i<pos.count; i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const side=x>0?'L_':'R_';
    const add=(slot,name,weight)=>{
      indices[4*i+slot]=ids[name];
      weights[4*i+slot]=weight;
    };
    const blend=(a,b,t)=>{add(0,a,1-t); add(1,b,t);};
    if (y<1.26 && Math.abs(x)>.16) {
      if (y<.94) blend(side+'hand',side+'wrist',smooth(y,.883,.936));
      else if (y<1.02) blend(side+'wrist',side+'elbow',smooth(y,.951,.994));
      else blend(side+'elbow',side+'shoulder',smooth(y,1.105,1.185));
    } else if (y<.995) {
      if (y<.107) {
        const ball=landmarks[side+'toes'];
        const ankle=landmarks[side+'ankle'];
        const dx=ball[0]-ankle[0], dz=ball[2]-ankle[2];
        const forward=((x-ball[0])*dx+(z-ball[2])*dz)/Math.hypot(dx,dz);
        blend(side+'ankle',side+'toes',(1-smooth(y,.06,.107))*smooth(forward,-.022,.022));
      } else if (y<.2) blend(side+'ankle',side+'knee',smooth(y,.16,.205));
      else if (y<.70) blend(side+'knee',side+'hip',smooth(y,.458,.572));
      else blend(side+'hip','pelvis',smooth(y,.82,.985));
    } else if (y<1.26) {
      if (y<1.115) blend('pelvis','spine1',smooth(y,.995,1.085));
      else blend('spine1','spine2',smooth(y,1.115,1.21));
    } else if (y<1.46) {
      const shoulder=landmarks[side+'shoulder'];
      const elbow=landmarks[side+'elbow'];
      const t=MathUtils.clamp((y-elbow[1])/(shoulder[1]-elbow[1]),0,1);
      const d=Math.hypot(x-MathUtils.lerp(elbow[0],shoulder[0],t),z-MathUtils.lerp(elbow[2],shoulder[2],t));
      const arm=(1-smooth(d,.038,.092))*(1-smooth(y,1.38,1.455));
      const collar=smooth(y,1.27,1.37)*(1-smooth(d,.07,.15))*(1-smooth(y,1.40,1.46));
      const spine=smooth(y,1.26,1.325);
      add(0,side+'shoulder',arm);
      add(1,side+'clavicle',(1-arm)*collar);
      const trunk=(1-arm)*(1-collar);
      add(2,'spine2',trunk*(1-spine));
      add(3,'spine3',trunk*spine);
    } else if (y<1.49) blend('spine3','neck',smooth(y,1.46,1.49));
    else {
      // The scan's chin overhangs the throat at the same height. Bring
      // the head influence down under the jaw and taper it back at the neck.
      const jaw=smooth(z,-.018,.004)*smooth(y,1.491,1.507);
      blend('neck','head',Math.max(jaw,smooth(y,1.5,1.555)));
    }
  }

  geometry.setAttribute('skinIndex',new Uint8BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  // Classify weights in the scan's authored coordinates before refitting.
  reshapeFemaleBody(geometry,scanHeightGain);
  return geometry;
}

// Cluster the scan into 2 cm cells for raycasting. The full surface and its
// original material are used for rendering and PNG export.
export function pickingGeometry(source) {
  const cells=new Map(), mapped=new Uint32Array(source.attributes.position.count);
  const positions=[], bones=[], weights=[], triangles=[];
  const p=source.attributes.position;
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const key=Math.round(x*50)+128 + 256*(Math.round(z*50)+128) + 65536*Math.round(y*50);
    if (!cells.has(key)) {
      cells.set(key,positions.length/3);
      positions.push(x,y,z);
      for(let j=0;j<4;j++) {
        bones.push(source.attributes.skinIndex.getComponent(i,j));
        weights.push(source.attributes.skinWeight.getComponent(i,j));
      }
    }
    mapped[i]=cells.get(key);
  }
  const index=source.index.array;
  for(let i=0;i<index.length;i+=3) {
    const a=mapped[index[i]],b=mapped[index[i+1]],c=mapped[index[i+2]];
    if(a!==b && b!==c && a!==c) triangles.push(a,b,c);
  }
  const result=new BufferGeometry();
  result.setAttribute('position',new Float32BufferAttribute(positions,3));
  result.setAttribute('skinIndex',new Uint8BufferAttribute(bones,4));
  result.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  result.setIndex(triangles);
  return result;
}
