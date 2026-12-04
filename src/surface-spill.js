import {BackSide, Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, FrontSide, Matrix3, Matrix4,
  Mesh, MeshStandardMaterial, SkinnedMesh, Vector3} from 'three';

// Shortest arrival across a triangle given the distances at the ends of an edge.
// Unfold the wave origin across that edge; if its ray misses the segment,
// the shortest available route goes through one of the two corners.
function across(a,b,c){
  const ab=a.p.distanceTo(b.p),ac=a.p.distanceTo(c.p),bc=b.p.distanceTo(c.p);
  const corner=Math.min(a.d+ac,b.d+bc);
  if(!Number.isFinite(a.d+b.d) || ab<1e-10 || Math.abs(a.d-b.d)>=ab)return corner;
  const sx=(a.d*a.d-b.d*b.d+ab*ab)/(2*ab),sy=Math.sqrt(Math.max(0,a.d*a.d-sx*sx));
  const cx=(ac*ac-bc*bc+ab*ab)/(2*ab),cy=Math.sqrt(Math.max(0,ac*ac-cx*cx));
  const crossing=(sx*cy+cx*sy)/(sy+cy);
  return crossing>=0 && crossing<=ab?Math.min(corner,Math.hypot(cx-sx,cy+sy)):corner;
}

export function spillGeometry(source,anchor,radius,world){
  const input=source.geometry,pos=input.attributes.position,index=input.index;
  const count=index?.count??pos.count,vertex=i=>index?index.getX(i):i;
  if(anchor.face*3+2>=count)return null;
  const seed=new Vector3(),tmp=new Vector3();
  for(let j=0;j<3;j++)seed.addScaledVector(tmp.fromBufferAttribute(pos,vertex(anchor.face*3+j)),anchor.weights[j]);
  // Only triangles overlapping the maximum reach can contribute. Use the bind
  // surface as the material coordinates so the wet patch deforms with a skin.
  const center=seed.clone().applyMatrix4(world);
  const box=new Box3(center.clone().addScalar(-radius),center.clone().addScalar(radius))
    .applyMatrix4(world.clone().invert()).expandByScalar(1e-7);
  const flags=new Uint8Array(pos.count);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    flags[i]=(x<box.min.x?1:x>box.max.x?2:0)|(y<box.min.y?4:y>box.max.y?8:0)|(z<box.min.z?16:z>box.max.z?32:0);
  }
  const welded=new Map(),byIndex=new Map(),faces=[];
  let first;
  function node(id){
    if(byIndex.has(id))return byIndex.get(id);
    const p=new Vector3().fromBufferAttribute(pos,id);
    // UV seams, hard normals and sphere poles can have duplicate vertex IDs.
    const key=[p.x,p.y,p.z].map(n=>Math.round(n*1e7)).join(',');
    let n=welded.get(key);
    if(!n){n={p:p.applyMatrix4(world).sub(center),faces:[],d:Infinity};welded.set(key,n);}
    byIndex.set(id,n);return n;
  }
  for(let i=0;i<count;i+=3){
    const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
    if(flags[a]&flags[b]&flags[c])continue;
    const nodes=[node(a),node(b),node(c)];
    if(nodes[0]===nodes[1]||nodes[1]===nodes[2]||nodes[0]===nodes[2])continue;
    const face={offset:i,nodes};
    for(const n of nodes)n.faces.push(face);
    if(i===anchor.face*3)first=face;
  }
  if(!first)return null;
  first.connected=true;faces.push(first);
  for(let i=0;i<faces.length;i++){
    const f=faces[i];
    for(let j=0;j<3;j++){
      const a=f.nodes[j],b=f.nodes[(j+1)%3];
      for(const g of a.faces){
        if(g.connected || !g.nodes.includes(b))continue;
        g.connected=true;faces.push(g);
      }
    }
  }
  for(const n of first.nodes)n.d=n.p.length();
  const work=new Set(first.nodes.flatMap(n=>n.faces.filter(f=>f.connected)));
  for(const f of work){
    work.delete(f);
    for(let j=0;j<3;j++){
      const c=f.nodes[j],d=Math.max(c.p.length(),across(f.nodes[(j+1)%3],f.nodes[(j+2)%3],c));
      if(d+1e-6>=c.d)continue;
      c.d=d;
      for(const next of c.faces)if(next!==f && next.connected)work.add(next);
    }
  }
  const ids=[],remap=new Map(),triangles=[],metric=[];
  for(const f of faces)for(let j=0;j<3;j++){
    const id=vertex(f.offset+j),n=f.nodes[j];
    if(!remap.has(id)){
      remap.set(id,ids.length);ids.push(id);
      metric.push(n.p.x,n.p.y,n.p.z,Math.max(0,n.d*n.d-n.p.lengthSq()));
    }
    triangles.push(remap.get(id));
  }
  function subset(attribute){
    const data=new Float32Array(ids.length*attribute.itemSize);
    ids.forEach((id,i)=>{for(let k=0;k<attribute.itemSize;k++)data[i*attribute.itemSize+k]=attribute.getComponent(id,k);});
    return new BufferAttribute(data,attribute.itemSize);
  }
  const result=new BufferGeometry();result.setIndex(triangles);
  for(const name of ['position','normal','skinIndex','skinWeight']){
    if(input.attributes[name])result.setAttribute(name,subset(input.attributes[name]));
  }
  if(!result.attributes.normal)result.computeVertexNormals();
  for(const name of ['position','normal']){
    if(input.morphAttributes[name])result.morphAttributes[name]=input.morphAttributes[name].map(subset);
  }
  result.morphTargetsRelative=input.morphTargetsRelative;
  result.setAttribute('spillMetric',new Float32BufferAttribute(metric,4));
  return result;
}

export function createSurfaceSpill(source,clip){
  const a=clip.surfaceAnchor,instance=new Matrix4();
  if(source.isInstancedMesh){
    if(a.instance===undefined || a.instance>=source.count)return null;
    source.getMatrixAt(a.instance,instance);
  }
  source.updateWorldMatrix(true,false);
  const metric=new Matrix4().setFromMatrix3(new Matrix3().fromArray(clip.surfaceMetric));
  const geometry=spillGeometry(source,a,clip.surfaceRadius,metric);
  if(!geometry)return null;
  const reach={value:0};
  const material=new MeshStandardMaterial({color:clip.color,roughness:.22,flatShading:true,
    side:a.side===-1?BackSide:FrontSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  material.onBeforeCompile=shader=>{
    shader.uniforms.wetRadius=reach;
    shader.vertexShader='attribute vec4 spillMetric; varying vec4 wetMetric;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nwetMetric=spillMetric;');
    shader.fragmentShader='uniform float wetRadius; varying vec4 wetMetric;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(dot(wetMetric.xyz,wetMetric.xyz)+wetMetric.w>wetRadius*wetRadius) discard;');
  };
  const mesh=source.isSkinnedMesh?new SkinnedMesh(geometry,material):new Mesh(geometry,material);
  if(source.isSkinnedMesh){mesh.bindMode=source.bindMode;mesh.bind(source.skeleton,source.bindMatrix);}
  mesh.morphTargetInfluences=source.morphTargetInfluences;
  mesh.userData.surfaceOverlay=true;mesh.raycast=()=>{};mesh.renderOrder=1;mesh.frustumCulled=false;
  mesh.matrixAutoUpdate=false;mesh.matrix.copy(instance);source.add(mesh);
  return {update(seconds,active){
    mesh.visible=active && seconds>clip.start;
    if(source.isInstancedMesh){
      mesh.visible &&=a.instance<source.count;
      if(mesh.visible){source.getMatrixAt(a.instance,mesh.matrix);mesh.matrixWorldNeedsUpdate=true;}
    }
    if(mesh.visible){mesh.updateMatrixWorld(true);reach.value=clip.surfaceRadius*Math.sqrt(Math.min(1,(seconds-clip.start)/clip.duration));}
  },dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}};
}
