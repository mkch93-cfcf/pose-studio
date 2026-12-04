import * as T from 'three';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

// All dimensions in metres. Smooth profiles replace stacked primitive volumes.
const clamp=T.MathUtils.clamp;
function profile(knots,t){
  let i=0;while(i<knots.length-2&&t>knots[i+1][0])i++;
  const a=knots[i],b=knots[i+1],u=clamp((t-a[0])/(b[0]-a[0]),0,1);
  // Cubic Hermite interpolation with shared slopes produces a smooth silhouette.
  const prev=knots[Math.max(0,i-1)],next=knots[Math.min(knots.length-1,i+2)];
  const m0=(b[1]-prev[1])/(b[0]-prev[0]),m1=(next[1]-a[1])/(next[0]-a[0]);
  return (2*u**3-3*u*u+1)*a[1]+(u**3-2*u*u+u)*(b[0]-a[0])*m0+(-2*u**3+3*u*u)*b[1]+(u**3-u*u)*(b[0]-a[0])*m1;
}
// Limb radii (x half-width) and depth/width ratios, fitted to slices of the reference GLB (see README).
export function femaleLimbRadius(leg,t){
  return profile(leg?[[0,.055],[.1,.066],[.2,.072],[.32,.066],[.45,.061],[.58,.056],[.7,.052],[.81,.047],[.94,.0455],[1,.045],[1.1,.045],[1.26,.048],[1.35,.0475],[1.43,.041],[1.5,.036],[1.6,.031],[1.68,.0275],[1.78,.0255],[1.86,.0252],[2,.0262]]:
    [[0,.037],[.3,.035],[.7,.031],[1,.028],[1.15,.0265],[1.5,.022],[2,.018],[2.5,.019],[3,.016]],t);
}
export function femaleLimbDepth(leg,t){
  return profile(leg?[[0,.7],[.2,.9],[.4,1.1],[.6,1.12],[1,1.12],[1.4,1.15],[1.6,1.12],[1.85,1.06],[2,1.04]]:[[0,1.15],[1,1.2],[1.5,1.3],[2,1.35],[3,1.2]],t);
}
// Torso rows: [y, half width, front, back] in cm, measured from the reference with the axis shifted so the neck is centred.
const TORSO=[[.79,.3,2,2],[.80,1.5,4,4],[.82,3,6,6],[.835,5,7.2,7.5],[.86,8.5,8.0,10.5],[.877,12,8.2,12.4],[.895,14.5,8.2,13.2],[.912,15.7,8.3,13.5],[.93,15.9,8.4,13.7],[.96,15.3,8.8,13.5],[1.0,14.4,9.6,12.4],[1.03,13.7,10.2,11.0],[1.05,13.1,10.6,9.6],[1.084,11.5,11.0,6.8],[1.118,9.9,11.2,5.0],[1.152,8.3,11.3,4.4],[1.187,9.1,11.7,5.8],[1.22,10.2,12.1,7.6],[1.256,11.3,11.8,9.4],[1.29,12.2,12.4,10.9],[1.34,13.5,11.2,11.7],[1.376,14.6,9.4,10.6],[1.40,13.6,8.3,9.6],[1.42,11.4,7.0,8.1],[1.435,8.8,6.0,6.8],[1.448,6.8,5.2,5.6],[1.462,5.4,4.8,4.8],[1.479,4.3,4.5,3.9],[1.50,3.9,4.3,3.2],[1.52,3.7,4.0,2.4],[1.55,3.4,3.8,1.5]];
// Average normals across the duplicated first/last column so a closed ring shades without a seam.
export function weldSeam(g,rows,sides){
  const n=g.attributes.normal,v=new T.Vector3(),w=new T.Vector3();
  for(let j=0;j<=rows;j++){const a=j*(sides+1),b=a+sides;v.fromBufferAttribute(n,a).add(w.fromBufferAttribute(n,b)).normalize();n.setXYZ(a,v.x,v.y,v.z);n.setXYZ(b,v.x,v.y,v.z);}
}
export function femaleTorso(){
  const col=k=>TORSO.map(r=>[r[0],r[k]*.01]),width=col(1),front=col(2),back=col(3);
  const positions=[],uv=[],indices=[],rows=140,sides=64,y0=TORSO[0][0],y1=TORSO.at(-1)[0];
  for(let j=0;j<=rows;j++){
    const y=T.MathUtils.lerp(y0,y1,j/rows),rx=profile(width,y),f=profile(front,y),b=profile(back,y),semi=(f+b)/2,zc=(f-b)/2;
    for(let i=0;i<=sides;i++){
      const a=i/sides*Math.PI*2,x=Math.cos(a)*rx,s=Math.sin(a),front3=Math.max(0,s);
      // Soft bust contour on top of the measured chest depth.
      const chest=.02*Math.exp(-(((y-1.275)/.055)**2))*
        (Math.exp(-(((x-.066)/.045)**2))+Math.exp(-(((x+.066)/.045)**2)))*front3**3;
      positions.push(x,y,zc+s*semi+chest);uv.push(i/sides,j/rows);
      if(j<rows&&i<sides){const k=j*(sides+1)+i;indices.push(k,k+1,k+sides+1,k+1,k+sides+2,k+sides+1);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();weldSeam(g,rows,sides);return g;
}
// Head silhouette multipliers over a unit sphere (indexed by unit height), fitted to the reference head.
const HEAD_R=[[-1,1.1],[-.97,1.1],[-.93,1.1],[-.87,1.05],[-.79,.98],[-.64,.845],[-.5,.81],[-.35,.88],[-.2,.91],[-.04,.92],[.1,.93],[.25,.955],[.4,.99],[.55,1.02],[.7,1.075],[.85,1.12],[1,1.15]];
const HEAD_SZ=[[-1,1.4],[-.97,1.4],[-.93,1.38],[-.87,1.32],[-.79,1.2],[-.64,1.07],[-.5,.97],[-.35,.96],[-.2,.98],[-.04,1.0],[.1,1.03],[.25,1.05],[.4,1.09],[.55,1.13],[.7,1.17],[.85,1.24],[1,1.3]];
const HEAD_ZC=[[-1,4.3],[-.97,4.3],[-.79,4.7],[-.64,5.2],[-.5,5.55],[-.35,5.2],[-.2,4.75],[-.04,4.35],[.1,4.05],[.25,3.9],[.4,3.75],[.55,3.7],[.7,3.55],[.85,3.6],[1,3.6]];
export function femaleHead(center){
  const g=new T.SphereGeometry(1,128,96),p=g.attributes.position;
  const gauss=(v,c,s)=>Math.exp(-(((v-c)/s)**2)),step=T.MathUtils.smoothstep;
  const cy=center.y+.005;
  for(let i=0;i<p.count;i++){
    const nx=p.getX(i),ny=p.getY(i),nz=p.getZ(i),ax=Math.abs(nx);
    // Facial relief is measured in unit-head coordinates (y: +1 crown, -1 chin) and pushes the front surface in or out.
    const face=step(nz,.12,.6);
    const noseH=.009*step(-ny,-.12,.34)**1.2,noseW=.05+.07*step(-ny,0,.38);
    let d=0;const tuck=1-.4*step(-nz,0,.5)*step(-ny,.3,.9);
    d-=.0022*gauss(ax,.40,.17)*gauss(ny,.03,.085);
    d+=.0012*gauss(ny,.16,.06)*gauss(nx,0,.62);
    d+=noseH*gauss(nx,0,noseW)*step(ny,-.50,-.38);
    d+=.0025*gauss(ax,.15,.07)*gauss(ny,-.40,.05);
    d+=.0018*gauss(ny,-.55,.04)*gauss(nx,0,.2);
    d-=.0014*gauss(ny,-.615,.014)*gauss(nx,0,.24);
    d+=.0022*gauss(ny,-.685,.05)*gauss(nx,0,.19);
    d-=.001*gauss(ny,-.775,.04)*gauss(nx,0,.2);
    d+=.004*gauss(ny,-.88,.09)*gauss(nx,0,.22);
    d+=.002*gauss(ax,.56,.16)*gauss(ny,-.12,.11);
    d-=.0012*gauss(ax,.52,.15)*gauss(ny,-.42,.12);
    p.setXYZ(i,center.x+nx*.0865*profile(HEAD_R,ny)*tuck,cy+ny*.1155,
      center.z+profile(HEAD_ZC,ny)*.01+nz*.0955*profile(HEAD_SZ,ny)*tuck+d*face);
  }
  const clean=geo=>{geo.deleteAttribute('uv');geo.deleteAttribute('normal');const m=mergeVertices(geo);m.computeVertexNormals();return m;};
  const parts=[clean(g)];
  for(const side of [-1,1]){
    const ear=new T.SphereGeometry(1,24,16);ear.scale(.005,.022,.013);ear.rotateZ(side*.12);ear.rotateY(side*.28);
    ear.translate(center.x+side*.0725,cy-.016,center.z+.003);parts.push(clean(ear));
  }
  const merged=mergeGeometries(parts);merged.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(merged.attributes.position.count*2),2));
  return merged;
}
export const mannequinMaterial=(color=0xcd95a8)=>new T.MeshLambertMaterial({
  color:new T.Color(color).multiplyScalar(.80),
  side:T.DoubleSide
});

// Elliptical cross-sections along the foot (z forward, y up), in the ankle bone's frame: [z, half width, top y, bottom y].
const FOOT=[[-.046,.003,-.030,-.038],[-.040,.011,-.012,-.045],[-.030,.019,.010,-.049],[-.012,.026,.040,-.058],[.010,.026,.036,-.072],[.035,.026,-.004,-.092],[.060,.027,-.034,-.106],[.090,.029,-.060,-.117],[.120,.031,-.083,-.124],[.150,.026,-.100,-.128],[.175,.017,-.110,-.129],[.195,.006,-.116,-.1295],[.202,.001,-.119,-.1285]];
const SHELL=[...FOOT.slice(0,10).map(([z,w,t,b])=>{const d=.0035*T.MathUtils.smoothstep(w,.002,.012);return [z*1.03-.001,w+d,t+d,b-d];}),[.180,.0215,-.1075,-.1325],[.205,.0115,-.115,-.1335],[.222,.0045,-.1195,-.1335],[.230,.0008,-.1225,-.1315]];
// Elevation (degrees) of the shoe's top edge around the ellipse: 90 is fully closed, low values expose the foot.
const TOPLINE=[[-.052,90],[-.038,90],[-.03,60],[-.012,8],[.01,-4],[.04,-14],[.075,-12],[.098,25],[.112,70],[.122,90],[.23,90]];

function loft(table,rows,sides,arc){
  const lo=table[0][0],hi=table.at(-1)[0],pos=[],idx=[];
  const cols=k=>table.map(s=>[s[0],s[k]]);
  const w=cols(1),top=cols(2),bot=cols(3);
  for(let j=0;j<=rows;j++){
    const z=T.MathUtils.lerp(lo,hi,j/rows),hw=Math.max(.0004,profile(w,z)),t=profile(top,z),b=Math.min(t-.0008,profile(bot,z));
    const cy=(t+b)/2,ry=(t-b)/2,e=arc?clamp(T.MathUtils.degToRad(profile(TOPLINE,z)),-1.2,Math.PI/2):Math.PI/2;
    for(let i=0;i<=sides;i++){
      const a=Math.PI-e+i/sides*(Math.PI+2*e);
      pos.push(Math.cos(a)*hw,cy+Math.sin(a)*ry,z>0?z*.87:z);
      if(j<rows&&i<sides){const k=j*(sides+1)+i;idx.push(k,k+1,k+sides+1,k+1,k+sides+2,k+sides+1);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
  g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.length/3*2),2));g.computeVertexNormals();if(!arc)weldSeam(g,rows,sides);return g;
}

export function ivoryPump(ankle,platformHeight=0){
  const skin=mannequinMaterial(),shoe=skin;
  // Bare foot (body colour) inside an open-topped pointed pump: low V-throat, side edges and a heel counter.
  const foot=new T.Mesh(loft(FOOT,110,40,false),skin);
  const upper=new T.Mesh(loft(SHELL,150,56,true),shoe);
  if(platformHeight){
    const vertices=upper.geometry.attributes.position;
    const floor=-.09-.0895/2;
    for(let i=0;i<vertices.count;i++){
      const y=vertices.getY(i);
      const band=T.MathUtils.smoothstep(y-floor,.004,.01);
      vertices.setY(i,T.MathUtils.lerp(floor-platformHeight,y,band));
    }
    upper.geometry.computeVertexNormals();
  }
  const stiletto=new T.CylinderGeometry(.0035,.0035,.0895+platformHeight,32);
  const heel=new T.Mesh(stiletto,shoe);heel.position.set(0,-.09-platformHeight/2,-.006);
  ankle.add(foot,upper,heel);
  for(const m of [foot,upper,heel]){m.castShadow=true;m.receiveShadow=true;}
}
