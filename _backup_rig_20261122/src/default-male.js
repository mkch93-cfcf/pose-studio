import {Float32BufferAttribute, MathUtils, Uint8BufferAttribute, Vector3} from 'three';

// Joint centres measured in the mesh's standing pose after fitting it to 1.73 m.
const midline = {
  pelvis:[0,.90,-.025], spine1:[0,1.035,-.024], spine2:[0,1.17,-.026],
  spine3:[0,1.315,-.032], neck:[0,1.48,-.023], head:[0,1.535,.007]
};
const left = {
  clavicle:[.066,1.405,-.045], shoulder:[.177,1.403,-.052],
  elbow:[.211,1.105,-.054], wrist:[.222,.886,.005], hand:[.217,.812,.022],
  hip:[.089,.874,-.031], knee:[.091,.505,-.036], ankle:[.098,.106,-.083],
  toes:[.111,.036,.043]
};

// The second scan has an A-pose, with its hands well outside the thighs.
const lowMaleLeft={
  clavicle:[.065,1.39,-.052], shoulder:[.17,1.38,-.059],
  elbow:[.273,1.13,-.042], wrist:[.346,.914,.041], hand:[.37,.816,.067],
  hip:[.091,.865,-.014], knee:[.105,.492,-.025], ankle:[.113,.102,-.065],
  toes:[.136,.035,.055]
};

export function fitMaleSkeleton(figure) {
  const points = new Map(Object.entries(midline).map(([n,p])=>[n,new Vector3(...p)]));
  for (const [name,[x,y,z]] of Object.entries(figure.kind==='male'?left:lowMaleLeft)) {
    points.set('L_'+name,new Vector3(x,y,z));
    points.set('R_'+name,new Vector3(-x,y,z));
  }
  for (const bone of figure.bones) {
    bone.position.copy(points.get(bone.name));
    if (bone.parent.isBone) bone.position.sub(points.get(bone.parent.name));
  }
}

export function skinMaleMesh(geometry,bones,kind='male') {
  const lowMale=kind==='lowMale' || kind==='hunyuanMale';
  if(kind==='lowMale')geometry.rotateY(-Math.PI/2);
  geometry.computeBoundingBox();
  const box=geometry.boundingBox, center=box.getCenter(new Vector3());
  const scale=1.73/(box.max.y-box.min.y);
  // Hunyuan is already aligned along +Z with its ankle plane near the source origin.
  geometry.translate(-center.x,-box.min.y,kind==='hunyuanMale'?0:-center.z);
  geometry.scale(scale,scale,scale);
  const pos=geometry.attributes.position;
  const indices=new Uint8Array(pos.count*4), weights=new Float32Array(pos.count*4);
  const ids=Object.fromEntries(bones.map((b,i)=>[b.name,i]));
  const smooth=MathUtils.smoothstep;
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i), width=Math.abs(x);
    const side=x<0?'R_':'L_';
    function set(slot,name,weight) {indices[4*i+slot]=ids[name];weights[4*i+slot]=weight;}
    function blend(a,b,t) {set(0,a,1-t);set(1,b,t);}
    // The arms are separate from the body below the armpits. The gap
    // narrows higher on the torso, where the deltoids blend into the collar.
    const gap=lowMale?MathUtils.lerp(.235,.169,smooth(y,1.04,1.24)):MathUtils.lerp(.17,.151,smooth(y,.95,1.17));
    if(y>.70 && y<(lowMale?1.24:1.19) && width>gap) {
      if(y<.85) blend(side+'hand',side+'wrist',smooth(y,.79,.84));
      else if(y<1) blend(side+'wrist',side+'elbow',smooth(y,lowMale?.89:.861,lowMale?.94:.913));
      else blend(side+'elbow',side+'shoulder',smooth(y,lowMale?1.08:1.05,lowMale?1.18:1.16));
    } else if(y<.96) {
      if(y<.071) blend(side+'ankle',side+'toes',smooth(z,.018,.069));
      else if(y<.23) blend(side+'ankle',side+'knee',smooth(y,.077,.15));
      else if(y<.67) blend(side+'knee',side+'hip',smooth(y,.45,.56));
      else blend(side+'hip','pelvis',smooth(y,.765,.936));
    } else if(y<1.19) {
      if(y<1.10) blend('pelvis','spine1',smooth(y,.965,1.075));
      else blend('spine1','spine2',smooth(y,1.10,1.19));
    } else if(y<1.485) {
      const merge=smooth(y,1.19,1.28);
      const arm=smooth(width,(lowMale?.177:.15)-.043*merge,(lowMale?.18:.153)+.026*merge)*(1-smooth(y,1.41,1.485));
      const collar=smooth(width,.055,.15)*smooth(y,1.25,1.39)*(1-smooth(y,1.44,1.485));
      const spine=smooth(y,1.19,1.32);
      set(0,side+'shoulder',arm);
      set(1,side+'clavicle',(1-arm)*collar);
      set(2,'spine2',(1-arm)*(1-collar)*(1-spine));
      set(3,'spine3',(1-arm)*(1-collar)*spine);
    } else if(y<1.518) blend('spine3','neck',smooth(y,1.485,1.518));
    else blend('neck','head',smooth(y,1.518,1.553));
  }
  geometry.setAttribute('skinIndex',new Uint8BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  return geometry;
}
