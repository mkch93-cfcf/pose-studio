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

// Distances in the original fitted Hunyuan scan, in metres along the shaft.
const shaftOrigin=new Vector3(0,.847,.148);
const shaftAxis=new Vector3(0,.112,.226).normalize();
const oldShaftPivot=new Vector3(0,.842,.118);
const inch=.0254, shorteningEnd=.18;
function shaftRetraction(distance){
  return 3*inch*MathUtils.smoothstep(distance,0,shorteningEnd);
}

export function refitHunyuanShaft(figure){
  const {penis_base:base,penis_mid:mid,penis_tip:tip}=figure.map;
  // Convert the desired axial displacements to parent-relative bone offsets.
  const middle=oldShaftPivot.clone().sub(shaftOrigin).add(mid.position).dot(shaftAxis);
  const midShift=shaftRetraction(middle),tipShift=shaftRetraction(middle+tip.position.dot(shaftAxis));
  base.position.addScaledVector(shaftAxis,-inch);
  mid.position.addScaledVector(shaftAxis,inch-midShift);
  tip.position.addScaledVector(shaftAxis,midShift-tipShift);
}

function shortenHunyuanShaft(geometry){
  const {position,normal}=geometry.attributes;
  const relative=new Vector3(),n=new Vector3();
  for(let i=0;i<position.count;i++){
    relative.fromBufferAttribute(position,i).sub(shaftOrigin);
    const d=relative.dot(shaftAxis);
    // This cylinder encloses the shaft and clears the adjacent body surfaces.
    if(d<=0 || d>.27 || relative.addScaledVector(shaftAxis,-d).lengthSq()>.055**2)continue;
    const shift=shaftRetraction(d);
    position.setY(i,position.getY(i)-shift*shaftAxis.y);
    position.setZ(i,position.getZ(i)-shift*shaftAxis.z);
    if(normal && d<shorteningEnd){
      // Inverse-transpose of the axial compression; retain authored tip normals.
      const t=d/shorteningEnd,stretch=1-3*inch*6*t*(1-t)/shorteningEnd;
      n.fromBufferAttribute(normal,i);
      n.addScaledVector(shaftAxis,n.dot(shaftAxis)*(1/stretch-1)).normalize();
      normal.setXYZ(i,n.x,n.y,n.z);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// Round the exposed shaft in cross-sections perpendicular to its fitted axis.
// Ease into the pubic attachment and stop before the sculpted glans.
function roundHunyuanShaft(geometry){
  const {position,normal}=geometry.attributes;
  const dorsal=new Vector3(0,shaftAxis.z,-shaftAxis.y);
  const center=shaftOrigin.clone().addScaledVector(dorsal,.005);
  const offset=new Vector3(),radial=new Vector3(),n=new Vector3();
  const smooth=MathUtils.smoothstep;
  for(let i=0;i<position.count;i++){
    offset.fromBufferAttribute(position,i).sub(center);
    const along=offset.dot(shaftAxis);
    if(along<=-.045 || along>=.103)continue;
    radial.copy(offset).addScaledVector(shaftAxis,-along);
    const radius=radial.length();
    if(radius<.001 || radius>=.072)continue;
    radial.divideScalar(radius);
    const exposed=smooth(along,-.045,-.004)*(1-smooth(along,.082,.103))
      *smooth(position.getZ(i),.085,.115)*(1-smooth(radius,.052,.072));
    // Keep the underside anchored at the root; the dorsal hump needs
    // correction farther back than the rest of the circumference.
    const blend=exposed*Math.max(smooth(radial.dot(dorsal),-.2,.55),smooth(along,.016,.047));
    if(blend===0)continue;
    const shift=(.028-radius)*blend;
    offset.fromBufferAttribute(position,i).addScaledVector(radial,shift);
    position.setXYZ(i,offset.x,offset.y,offset.z);
    if(normal){
      n.fromBufferAttribute(normal,i).lerp(radial,blend).normalize();
      normal.setXYZ(i,n.x,n.y,n.z);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export function fitMaleSkeleton(figure) {
  const points = new Map(Object.entries(midline).map(([n,p])=>[n,new Vector3(...p)]));
  for (const [name,[x,y,z]] of Object.entries(figure.kind==='male'?left:lowMaleLeft)) {
    points.set('L_'+name,new Vector3(x,y,z));
    points.set('R_'+name,new Vector3(-x,y,z));
  }
  if (figure.kind==='hunyuanMale') {
    // Original bind landmarks, before the shaft and its pivot are refitted.
    points.set('penis_base',oldShaftPivot);
    points.set('penis_mid',new Vector3(0,.880,.205));
    points.set('penis_tip',new Vector3(0,.933,.316));
    points.set('L_testicle',new Vector3(.016,.778,.102));
    points.set('R_testicle',new Vector3(-.016,.778,.102));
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
  if(kind==='hunyuanMale') {
    shapeHunyuanVentralGlans(geometry);
    shapeHunyuanTesticles(geometry);
  }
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
  if(kind==='hunyuanMale'){
    shortenHunyuanShaft(geometry);
    skinHunyuanPenis(pos,bones,indices,weights);
    roundHunyuanShaft(geometry);
    smoothFoldedShaftFaces(geometry);
  }
  geometry.setAttribute('skinIndex',new Uint8BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  return geometry;
}

// Unfold narrow triangles in the scan's shaft surface in the plane of their
// authored normals. Keep the original vertex/face IDs for surface attachments.
function smoothFoldedShaftFaces(geometry){
  const {position,normal}=geometry.attributes;
  if(!normal)return;
  const index=geometry.index.array,faces=[];
  for(let i=0;i<index.length;i+=3){
    const ids=[index[i],index[i+1],index[i+2]];
    if(ids.every(id=>position.getZ(id)>.145 && position.getZ(id)<.30 &&
      Math.abs(position.getX(id))<.05 && position.getY(id)>.80 && position.getY(id)<.96))faces.push(ids);
  }
  const points=[new Vector3(),new Vector3(),new Vector3()];
  const gradients=[new Vector3(),new Vector3(),new Vector3()];
  const n=new Vector3(),ab=new Vector3(),ac=new Vector3(),tmp=new Vector3();
  for(let pass=0;pass<20;pass++){
    let corrected=0;
    for(const ids of faces){
      n.set(0,0,0);
      ids.forEach((id,j)=>{
        points[j].fromBufferAttribute(position,id);
        n.add(tmp.fromBufferAttribute(normal,id));
      });
      n.normalize();
      ab.subVectors(points[1],points[0]);ac.subVectors(points[2],points[0]);
      const area=tmp.crossVectors(ab,ac).dot(n);
      if(area>=0)continue;
      // The signed-area gradient of each corner points across its opposite edge.
      let sum=0;
      for(let j=0;j<3;j++){
        gradients[j].subVectors(points[(j+1)%3],points[(j+2)%3]).cross(n);
        sum+=gradients[j].lengthSq();
      }
      if(sum<1e-12)continue;
      const step=(.01*(ab.lengthSq()+ac.lengthSq())-area)/sum;
      ids.forEach((id,j)=>{
        const p=points[j].addScaledVector(gradients[j],step);
        position.setXYZ(id,p.x,p.y,p.z);
      });
      corrected++;
    }
    if(!corrected)break;
  }
}

// Weight the finished mesh in its bind pose. The base is the sole shaft control.
function skinHunyuanPenis(pos,bones,indices,weights) {
  const ids=Object.fromEntries(bones.map((b,i)=>[b.name,i]));
  const smooth=MathUtils.smoothstep;

  function currentPairs(i) {
    const pairs=[];
    for(let s=0;s<4;s++) {
      const w=weights[4*i+s];
      if(w<=0) continue;
      const name=bones[indices[4*i+s]]?.name;
      if(name) pairs.push([name,w]);
    }
    return pairs;
  }
  function writePairs(i,pairs) {
    const merged=new Map();
    for(const [n,w] of pairs) {
      if(w>1e-6 && ids[n]!==undefined) merged.set(n,(merged.get(n)||0)+w);
    }
    const list=[...merged.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=list.reduce((s,[,w])=>s+w,0)||1;
    for(let s=0;s<4;s++) {
      if(s<list.length){indices[4*i+s]=ids[list[s][0]];weights[4*i+s]=list[s][1]/sum;}
      else{indices[4*i+s]=0;weights[4*i+s]=0;}
    }
  }

  // Bind the left and right testicles to L_testicle and R_testicle parented at
  // the pelvis, with a smooth blend across the median raphe and into the pelvis
  // at the upper/posterior scrotal root while leaving the inner thighs untouched.
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    if(y<.730 || y>.820 || z<.065 || Math.abs(x)>.0435) continue;
    // Exclude inner-thigh vertices behind the lateral scrotal groove.
    if(Math.abs(x)>.026 && z<.086+.30*(Math.abs(x)-.026)) continue;

    let infl=smooth(z,.066,.088)*(1-smooth(y,.808,.820));
    if(infl<.02) continue;

    // Cross-blend L_testicle (+X) and R_testicle (-X) across the median raphe (x = 0)
    // and blend into pelvis at the upper scrotal neck.
    const leftShare=smooth(x,-.007,.007);
    const rootPelvis=.25*smooth(y,.792,.818)+.22*(1-smooth(z,.068,.094));
    const sacShare=Math.max(0,1-rootPelvis);
    const testicleWeights=[
      ['L_testicle',sacShare*leftShare],
      ['R_testicle',sacShare*(1-leftShare)],
      ['pelvis',1-sacShare]
    ];
    const orig=currentPairs(i).map(([n,w])=>[n,w*(1-infl)]);
    writePairs(i, orig.concat(testicleWeights.map(([n,w])=>[n,w*infl])));
  }

  // Blend the attachment around the pivot on all sides. Beyond that
  // transition every section, including the underside, rotates as one piece.
  const offset=new Vector3();
  for(let i=0;i<pos.count;i++){
    offset.fromBufferAttribute(pos,i).sub(shaftOrigin);
    const along=offset.dot(shaftAxis);
    const radius=offset.addScaledVector(shaftAxis,-along).length();
    const weight=smooth(pos.getZ(i),.076,.158)*(1-smooth(radius,.044,.082))
      *smooth(pos.getY(i),.778,.818);
    if(weight<=0)continue;
    const pairs=currentPairs(i).map(([name,w])=>[name,w*(1-weight)]);
    pairs.push(['penis_base',weight]);
    writePairs(i,pairs);
  }
}

// Reshape the Hunyuan low-poly male's overly protruding testicles into a compact,
// rounded pendulous scrotum tucked naturally under the shaft base, with a subtle
// median raphe crease between the left and right testicles and a smooth penoscrotal
// web transition into the ventral shaft so no step or gap forms below the shaft.
function shapeHunyuanTesticles(geometry) {
  const pos=geometry.attributes.position;
  const normal=geometry.attributes.normal;
  const base=new Vector3(0,.847,.148);
  const tip=new Vector3(0,.959,.374);
  const axis=tip.clone().sub(base);
  const axisLen=axis.length();
  axis.normalize();
  const ventral=new Vector3(1,0,0).cross(axis).normalize();
  const smooth=MathUtils.smoothstep;
  const gauss=(v,c,s)=>Math.exp(-(((v-c)/s)**2));
  const touched=new Set();

  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    if(y<.732 || y>.922 || z<.064 || Math.abs(x)>.0435) continue;
    // Exclude inner-thigh vertices behind the lateral scrotal groove (whose normals
    // point inward toward the midline and which lie at z < 0.086).
    if(Math.abs(x)>.025 && z<.086 && (!normal || x*normal.getX(i)<-.1)) continue;

    const relX=x-base.x, relY=y-base.y, relZ=z-base.z;
    const t=relX*axis.x+relY*axis.y+relZ*axis.z;
    const u=t/axisLen;
    const v=relX*ventral.x+relY*ventral.y+relZ*ventral.z;

    // 1. Dorsal root fillet (upper blue/yellow area): fill the V-cleft between
    // the lower abdomen (y ~ 0.855..0.922, z ~ 0.09..0.19) and the dorsal shaft root
    // by lifting the dorsal root vertices upward along +Y and forward along +Z so
    // the dorsal contour slopes smoothly from the pubic wall (y ~ 0.902, z ~ 0.115)
    // up into the mid-shaft (y ~ 0.916, z ~ 0.215) without an inward pocket or step.
    if(y>.855 && y<.924 && z>.095 && z<.215 && v<-.008 && Math.abs(x)<.030) {
      const zMask=smooth(z,.096,.122)*(1-smooth(z,.188,.215));
      const xMask=1-smooth(Math.abs(x),.016,.030);
      const vMask=smooth(-v,.008,.024);
      const tSpan=MathUtils.clamp((z-.115)/(.212-.115),0,1);
      // Target dorsal roof height bridges monotonically from y = 0.896 at z = 0.115
      // to y = 0.916 at z = 0.212 with a slight transverse arch across X.
      const targetDorsalY=MathUtils.lerp(.896,.916,tSpan) - .006*(Math.abs(x)/.026)**2;
      if(targetDorsalY>y) {
        const fillW=zMask*xMask*vMask*(1-smooth(y,.912,.924));
        const newY=MathUtils.lerp(y,targetDorsalY,.85*fillW);
        const newZ=z+.008*Math.sin(Math.PI*tSpan)*fillW;
        pos.setXYZ(i,x,newY,newZ);
        touched.add(i);
      }
      continue;
    }
    if(y>.860) continue;

    // On the lower shaft above the scrotum (y > 0.812), only reshape the ventral
    // penoscrotal web (v > 0.002) so the dorsal and lateral shaft root stays untouched.
    const ventralWebMask=y>.812 ? smooth(v,.002,.015) : 1;
    if(ventralWebMask<=1e-4) continue;

    const maskZ=smooth(z,.066,.086);
    // Retract the scrotum up to y = 0.818 while keeping the ventral shaft above
    // y = 0.818 untouched by scrotal retraction, and then fill the penoscrotal
    // web (y ~ 0.785..0.855) smoothly along the diagonal line from the front of
    // the testicles (z ~ 0.128 at y = 0.780) up to the ventral shaft (z ~ 0.218 at y = 0.855).
    const maskTop=(1-smooth(y,.802,.818))*ventralWebMask;
    const mask=maskZ*maskTop;

    // 2. Retract the protruding anterior scrotal lobe (originally z up to 0.1834)
    // into a compact, rounded U-profile at the bottom.
    const zAnchor=.068;
    const dz=z-zAnchor;
    const yRel=(Math.min(y,.816)-.785)/.038;
    const lowerCurve=y<.785 ? .24*Math.min(1.35,yRel*yRel)*smooth(z,.095,.160) : 0;
    const rapheCleft=.040*gauss(x,0,.0055)*smooth(z,.095,.155)*(1-smooth(y,.802,.818));
    const frontSoft=1-.10*smooth(z,.145,.183)*(1-smooth(y,.795,.818));
    const zScale=MathUtils.clamp((.58 - lowerCurve - rapheCleft)*frontSoft, .30, .64);
    const targetZ=zAnchor + dz*zScale;
    let newZ=MathUtils.lerp(z,targetZ,mask);

    // Fill the penoscrotal V-notch (y ~ 0.782..0.852) outward to the diagonal
    // line from the front of the testicles (y = 0.782, z = 0.127) to the ventral
    // shaft (y = 0.852, z = 0.212), without pushing any vertex further forward
    // than its already-smooth outer envelope.
    let webDropY=0;
    if(y>.782 && y<.852 && z>.118 && Math.abs(x)<.028) {
      const tWeb=MathUtils.clamp((y-.782)/(.852-.782),0,1);
      const wMask=Math.sin(Math.PI*tWeb)*smooth(z,.120,.145)*(1-smooth(Math.abs(x),.015,.028))*ventralWebMask;
      const targetWebZ=MathUtils.lerp(.127,.212,tWeb) - .014*(Math.abs(x)/.026)**2;
      if(targetWebZ>newZ) {
        newZ=MathUtils.lerp(newZ,targetWebZ,.75*wMask);
      }
      webDropY=-.0055*Math.sin(Math.PI*tWeb)*wMask;
    }

    // 3. Round the bottom contour into a smooth U-curve centered at z ~ 0.098.
    const zMid=.098;
    const endLift=.0115*Math.min(1.6,((newZ-zMid)/.028)**2)*(1-smooth(y,.738,.780))*smooth(z,.088,.165);
    const roofWeld=.0045*smooth(y,.788,.812)*(1-smooth(y,.816,.826))*smooth(z,.110,.175);
    const rapheGrooveY=.0018*gauss(x,0,.005)*(1-smooth(y,.742,.772))*smooth(z,.095,.165);
    const newY=y + mask*(endLift + roofWeld + rapheGrooveY) + webDropY;

    // 4. Gently compact the lateral width toward two rounded left/right testicle lobes.
    const xScale=MathUtils.lerp(.87 - .04*(1-smooth(y,.745,.775)), 1, smooth(y,.804,.822));
    const newX=MathUtils.lerp(x,x*xScale,mask);

    pos.setXYZ(i,newX,newY,newZ);
    touched.add(i);
  }

  // Smooth both the dorsal pubic fillet (y ~ 0.870..0.922, z ~ 0.11..0.21) and
  // the ventral penoscrotal transition band (y ~ 0.778..0.864, z > 0.105) across
  // connected mesh edges so there are no sharp steps or creases.
  {
    const indices=geometry.index.array;
    const adj=new Map();
    for(let t=0;t<indices.length;t+=3) {
      const a=indices[t], b=indices[t+1], c=indices[t+2];
      for(const [u,w] of [[a,b],[b,c],[c,a]]) {
        if(!touched.has(u)) continue;
        if(!adj.has(u)) adj.set(u,new Set());
        adj.get(u).add(w);
      }
    }
    for(let pass=0;pass<3;pass++) {
      const nextY=new Float32Array(pos.count);
      const nextZ=new Float32Array(pos.count);
      for(const i of touched) {
        nextY[i]=pos.getY(i);
        nextZ[i]=pos.getZ(i);
        const y=nextY[i], z=nextZ[i], x=pos.getX(i);
        const ventralBlend=smooth(y,.778,.804)*(1-smooth(y,.842,.864))*smooth(z,.105,.130)*(1-smooth(Math.abs(x),.022,.034));
        const dorsalBlend=smooth(y,.872,.890)*(1-smooth(y,.912,.924))*smooth(z,.115,.135)*(1-smooth(z,.195,.215))*(1-smooth(Math.abs(x),.018,.030));
        const blend=Math.max(ventralBlend,dorsalBlend);
        if(blend<=1e-4) continue;
        const nbrs=adj.get(i);
        if(!nbrs || !nbrs.size) continue;
        let sy=0, sz=0;
        for(const n of nbrs) {sy+=pos.getY(n); sz+=pos.getZ(n);}
        sy/=nbrs.size; sz/=nbrs.size;
        nextY[i]=MathUtils.lerp(y,sy,.52*blend);
        nextZ[i]=MathUtils.lerp(z,sz,.52*blend);
      }
      for(const i of touched) pos.setXYZ(i,pos.getX(i),nextY[i],nextZ[i]);
    }
  }

  // Include the 1-ring boundary neighbors (such as the penoscrotal junction row at
  // y ~ 0.822..0.828) in the normal recomputation so the transition between the
  // ventral shaft base and the reshaped scrotum shades seamlessly without a dark crease.
  if(normal && touched.size) {
    const indices=geometry.index.array;
    const normMap=new Map();
    for(const i of touched) normMap.set(i,new Vector3());
    for(let t=0;t<indices.length;t+=3) {
      const ia=indices[t], ib=indices[t+1], ic=indices[t+2];
      if(touched.has(ia) || touched.has(ib) || touched.has(ic)) {
        if(!normMap.has(ia)) normMap.set(ia,new Vector3());
        if(!normMap.has(ib)) normMap.set(ib,new Vector3());
        if(!normMap.has(ic)) normMap.set(ic,new Vector3());
      }
    }
    const a=new Vector3(), b=new Vector3(), c=new Vector3();
    for(let t=0;t<indices.length;t+=3) {
      const ia=indices[t], ib=indices[t+1], ic=indices[t+2];
      const na=normMap.get(ia), nb=normMap.get(ib), nc=normMap.get(ic);
      if(!na && !nb && !nc) continue;
      a.fromBufferAttribute(pos,ia);
      b.fromBufferAttribute(pos,ib).sub(a);
      c.fromBufferAttribute(pos,ic).sub(a);
      const face=b.cross(c);
      na?.add(face); nb?.add(face); nc?.add(face);
    }
    for(const [i,n] of normMap) {
      if(n.lengthSq()===0) continue;
      n.normalize();
      normal.setXYZ(i,n.x,n.y,n.z);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// Add localized edge-loop subdivision and ventral glans contouring on the
// Hunyuan low-poly male so the frenulum ridge and flanking ventral grooves/lobes
// read clearly in a low-poly faceted/creased style.
function shapeHunyuanVentralGlans(geometry) {
  const base=new Vector3(0,.847,.148);
  const tip=new Vector3(0,.959,.374);
  const axis=tip.clone().sub(base);
  const axisLen=axis.length();
  axis.normalize();
  const ventral=new Vector3(1,0,0).cross(axis).normalize();
  const smooth=MathUtils.smoothstep;

  function coords(x,y,z) {
    const relX=x-base.x, relY=y-base.y, relZ=z-base.z;
    const u=(relX*axis.x+relY*axis.y+relZ*axis.z)/axisLen;
    const v=relX*ventral.x+relY*ventral.y+relZ*ventral.z;
    return {x,y,z,u,v};
  }

  const positions=Array.from(geometry.attributes.position.array);
  const hasNormal=!!geometry.attributes.normal;
  const normals=hasNormal?Array.from(geometry.attributes.normal.array):[];
  const oldIndices=geometry.index.array;

  // Identify the ventral glans patch (the 15 interior vertices including 4259 and
  // their surrounding triangles, plus the overlapping decimation triangles) and
  // replace it with a clean, bilaterally symmetric edge-loop grid welded to the
  // exact 19-vertex boundary loop up to the meatus tip (4257).
  const coreInterior=new Set([4236,4238,4237,4217,4262,4279,4278,4250,4261,4282,4251,4281,4288,4260,4259]);
  const extraPatchTris=new Set([7855,7971,8007,8004,7962,8088,8102]);
  const rightWall=[4350,4277,4263,4244,4242,4240,4252,4249];
  const leftWall =[4218,4206,4264,4286,4284,4290,4285,4289];
  const boundarySet=new Set([4235,4255,4257,4280,...rightWall,...leftWall]);

  // Verify the expected boundary vertices exist on this mesh before replacing.
  if(positions.length/3<=4435) return;

  const indices=[];
  for(let t=0;t<oldIndices.length;t+=3) {
    const tid=t/3;
    const a=oldIndices[t], b=oldIndices[t+1], c=oldIndices[t+2];
    if(extraPatchTris.has(tid) || coreInterior.has(a) || coreInterior.has(b) || coreInterior.has(c)) continue;
    indices.push(a,b,c);
  }

  const touchedVerts=new Set(boundarySet);
  function addVertex(x,y,z) {
    const id=positions.length/3;
    positions.push(x,y,z);
    if(hasNormal) normals.push(0,0,1);
    touchedVerts.add(id);
    return id;
  }
  function getPos(id) {
    return new Vector3(positions[3*id],positions[3*id+1],positions[3*id+2]);
  }
  function sampleWall(wall,t) {
    const s=MathUtils.clamp(t,0,1)*(wall.length-1);
    const k=Math.min(wall.length-2,Math.floor(s));
    return getPos(wall[k]).lerp(getPos(wall[k+1]),s-k);
  }

  const gauss=(v,c,s)=>Math.exp(-(((v-c)/s)**2));
  // Smooth baseline ventral projection along the glans midline and transverse arch.
  function sculptedPoint(rowT,colFrac,basePos) {
    const c=coords(basePos.x,basePos.y,basePos.z);
    const u=c.u;
    const af=Math.abs(colFrac);
    const rowMask=Math.sin(Math.PI*MathUtils.clamp(rowT,0,1))**.42;
    const colMask=1-af**2.35;
    const mask=rowMask*colMask;

    const vMid=
      u<.78 ? MathUtils.lerp(.0194,.0208,smooth(u,.723,.78)) :
      u<.855? MathUtils.lerp(.0208,.0253,smooth(u,.78,.855)) :
      u<.92 ? MathUtils.lerp(.0253,.0190,smooth(u,.855,.92)) :
              MathUtils.lerp(.0190,.0085,smooth(u,.92,.981));
    const arch=vMid*(1-.35*(af**1.85));
    const vBase=MathUtils.lerp(c.v,arch,1-(1-rowMask*colMask)**2.2);

    // 1. Frenulum ridge along the sagittal midline (colFrac = 0), emerging from
    // the sub-coronal shaft (u~0.725) and running as a crisp low-poly cord into the
    // ventral V-cleft of the glans up to the sub-meatal notch (u~0.96).
    const frenulumLen=smooth(u,.724,.758)*(1-smooth(u,.92,.968));
    const ridgeProfile=Math.max(0,1-(af/.19)**1.25);
    const ridge=ridgeProfile*frenulumLen;

    // 2. Flanking para-frenular sulci (grooves) at colFrac ~ +-0.23 and sub-meatal V-notch.
    const groovePeak=.23+.03*(1-smooth(u,.76,.92));
    const groove=gauss(af,groovePeak,.095)*smooth(u,.728,.768)*(1-smooth(u,.938,.975));
    const notch=gauss(colFrac,0,.17)*smooth(u,.915,.952)*(1-smooth(u,.962,.988));

    // 3. Flanking ventral glans wings / corona lobes at colFrac ~ +-0.52, with a
    // distinct sub-coronal sulcus recess behind the coronal margin (u~0.77).
    const lobePeak=.52+.04*(1-smooth(u,.78,.93));
    const lobe=gauss(af,lobePeak,.185)*smooth(u,.78,.83)*(1-smooth(u,.915,.968));
    const sulcus=gauss(u,.768,.015)*smooth(af,.16,.34)*(1-smooth(af,.78,.96));

    const dv=(vBase-c.v) + mask*(.0033*ridge - .0031*groove - .0017*notch + .0027*lobe - .0018*sulcus);
    const du=mask*(.0008*ridge - .0010*groove + .0013*lobe - .0010*sulcus);

    return basePos.clone().addScaledVector(ventral,dv).addScaledVector(axis,du);
  }

  // Build 8 axial rows (j = 0..7) and 9 transverse columns (c = 0..8, colFrac in [-1..+1]):
  // c=0: right boundary (-X)
  // c=1: right outer lobe (-0.76)
  // c=2: right lobe crest (-0.52)
  // c=3: right para-frenular groove (-0.23)
  // c=4: central frenulum ridge (0.0)
  // c=5: left para-frenular groove (+0.23)
  // c=6: left lobe crest (+0.52)
  // c=7: left outer lobe (+0.76)
  // c=8: left boundary (+X)
  const colFracs=[-1,-.76,-.52,-.23,0,.23,.52,.76,1];
  const targetUs=[.724,.762,.798,.835,.868,.904,.940,.972];
  const rows=targetUs.length; // 8 rows: j = 0..7
  const grid=[];
  for(let j=0;j<rows;j++) {
    const rowT=j/(rows-1);
    const rId=rightWall[j], lId=leftWall[j];
    const rPos=getPos(rId), lPos=getPos(lId);
    const halfSpan=.5*(Math.abs(lPos.x)+Math.abs(rPos.x));
    const targetU=targetUs[j];
    const row=new Array(9);
    row[0]=rId;
    row[8]=lId;
    for(let c=1;c<8;c++) {
      const f=colFracs[c];
      const af=Math.abs(f);
      if(j===0 && c===4) {
        row[c]=4235;
        continue;
      }
      const lerpT=.5*(f+1);
      const basePt=rPos.clone().lerp(lPos,lerpT);
      const bc=coords(basePt.x,basePt.y,basePt.z);
      if(j===rows-1) {
        // Bow the top row smoothly toward the distal tip 4257 and lift its ventral
        // arch so the tip blends smoothly into the distal meatus cap.
        const apex=getPos(4257);
        basePt.lerp(apex,.36*(1-af**1.4));
        const tc=coords(basePt.x,basePt.y,basePt.z);
        const targetV=.0082*(1-.75*af**1.6);
        basePt.addScaledVector(ventral,targetV-tc.v);
        basePt.x=MathUtils.lerp(basePt.x,f*halfSpan*(1-.25*(1-af)),1-af**1.5);
      } else {
        // Align interior columns to uniform axial u=targetU, symmetric v, and exact bilateral x=f*halfSpan
        const uBlend=1-af**2.4;
        const xBlend=1-af**3.0;
        const vAvg=.5*(coords(rPos.x,rPos.y,rPos.z).v+coords(lPos.x,lPos.y,lPos.z).v);
        basePt.addScaledVector(axis,(targetU-bc.u)*axisLen*uBlend);
        basePt.addScaledVector(ventral,(vAvg-bc.v)*uBlend);
        basePt.x=MathUtils.lerp(basePt.x,f*halfSpan,xBlend);
      }
      const pt=sculptedPoint(rowT,f,basePt);
      if(j<rows-1) pt.x=MathUtils.lerp(basePt.x,f*halfSpan,1-af**3.5);
      row[c]=addVertex(pt.x,pt.y,pt.z);
    }
    grid.push(row);
  }

  // Row j=0 proximal boundary closure:
  const r1=grid[1];
  indices.push(
    4350, 4235, r1[2],
    4350, r1[2], r1[1],
    4350, r1[1], r1[0],
    4235, r1[3], r1[2],
    4235, r1[4], r1[3],
    4235, r1[5], r1[4],
    4235, r1[6], r1[5],
    4235, 4218, r1[6],
    4218, r1[7], r1[6],
    4218, r1[8], r1[7]
  );

  // Connect rows j = 1..6 to j+1 with symmetric outward-facing quad strips.
  // Align each quad diagonal with the V-chevron flow of the coronal rim and frenulum.
  for(let j=1;j<rows-1;j++) {
    const curr=grid[j], next=grid[j+1];
    for(let c=0;c<8;c++) {
      const a=curr[c], b=curr[c+1], d=next[c], e=next[c+1];
      if(c<4) {
        indices.push(a,b,d, b,e,d);
      } else {
        indices.push(a,b,e, a,e,d);
      }
    }
  }

  // Distal apex closure from row 7 (j = rows-1) to the distal tip arch (4255 -> 4257 -> 4280):
  const rTop=grid[rows-1];
  indices.push(
    rTop[0], rTop[1], 4255,
    rTop[1], rTop[2], 4255,
    rTop[2], 4257, 4255,
    rTop[2], rTop[3], 4257,
    rTop[3], rTop[4], 4257,
    rTop[4], rTop[5], 4257,
    rTop[5], rTop[6], 4257,
    rTop[6], 4280, 4257,
    rTop[6], rTop[7], 4280,
    rTop[7], rTop[8], 4280
  );

  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);

  if(hasNormal) {
    const posAttr=geometry.attributes.position;
    const normMap=new Map();
    for(const i of touchedVerts) normMap.set(i,new Vector3());
    const a=new Vector3(), b=new Vector3(), c=new Vector3();
    for(let t=0;t<indices.length;t+=3) {
      const ia=indices[t], ib=indices[t+1], ic=indices[t+2];
      const na=normMap.get(ia), nb=normMap.get(ib), nc=normMap.get(ic);
      if(!na && !nb && !nc) continue;
      a.fromBufferAttribute(posAttr,ia);
      b.fromBufferAttribute(posAttr,ib).sub(a);
      c.fromBufferAttribute(posAttr,ic).sub(a);
      const face=b.cross(c);
      na?.add(face); nb?.add(face); nc?.add(face);
    }
    for(const [i,n] of normMap) {
      if(n.lengthSq()===0) continue;
      n.normalize();
      normals[3*i]=n.x; normals[3*i+1]=n.y; normals[3*i+2]=n.z;
    }
    // Enforce bilateral normal symmetry on interior columns (c=1..7) across rows j=1..7
    // and sculpt the vertex normals so the central frenulum ridge, the two flanking
    // para-frenular sulci, and the flanking ventral glans lobes read clearly under
    // any lighting angle in a low-poly style.
    for(let j=1;j<rows;j++) {
      const row=grid[j];
      const mId=row[4];
      normals[3*mId]=0;
      const ml=Math.hypot(normals[3*mId+1],normals[3*mId+2])||1;
      normals[3*mId+1]/=ml; normals[3*mId+2]/=ml;
      for(let c=1;c<4;c++) {
        const rId=row[c], lId=row[8-c];
        const scaleX=c===3?1.35:1.2;
        const nx=.5*(Math.abs(normals[3*lId])+Math.abs(normals[3*rId]))*scaleX;
        let ny=.5*(normals[3*lId+1]+normals[3*rId+1]);
        let nz=.5*(normals[3*lId+2]+normals[3*rId+2]);
        if(c===3) {
          // Tilt groove normals slightly downward/inward so both flanking sulci
          // read as distinct low-poly creases under key and fill lighting.
          ny-=.22;
          nz-=.08;
        } else if(c===2) {
          // Lift lobe-crest normals slightly outward/forward so the flanking
          // ventral glans contours catch a crisp highlight.
          ny+=.10;
          nz+=.12;
        }
        const len=Math.hypot(nx,ny,nz)||1;
        normals[3*rId]=-nx/len; normals[3*rId+1]=ny/len; normals[3*rId+2]=nz/len;
        normals[3*lId]= nx/len; normals[3*lId+1]=ny/len; normals[3*lId+2]=nz/len;
      }
    }
    geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
