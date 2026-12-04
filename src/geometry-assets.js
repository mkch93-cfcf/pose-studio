import {
  BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry,
  LatheGeometry, SphereGeometry, Vector2
} from 'three';

function ovoid(){
  const segments=24;
  const profile=[new Vector2(0,-.64)];
  for(let i=1;i<segments;i++){
    const angle=Math.PI*i/segments;
    const radius=.46*Math.sin(angle)*(1+.24*Math.cos(angle));
    profile.push(new Vector2(radius,-.64*Math.cos(angle)));
  }
  profile.push(new Vector2(0,.64));
  return new LatheGeometry(profile,32);
}

export const geometryAssets=new Map([
  ['sphere',{label:'Sphere',create:()=>new SphereGeometry(.5,32,20)}],
  ['cube',{label:'Cube',create:()=>new BoxGeometry(1,1,1)}],
  ['cone',{label:'Cone',create:()=>new ConeGeometry(.5,1.12,32)}],
  ['cylinder',{label:'Cylinder',create:()=>new CylinderGeometry(.5,.5,1.12,32)}],
  ['hex',{label:'Hex',create:()=>new CylinderGeometry(.56,.56,.82,6)}],
  ['pyramid',{label:'Pyramid',create:()=>new ConeGeometry(Math.SQRT1_2,1.05,4).rotateY(Math.PI/4)}],
  ['wall',{label:'Wall',create:()=>new BoxGeometry(2,2.15,.16)}],
  ['ovoid',{label:'Ovoid',create:ovoid}],
  ['spherocylinder',{label:'Spherocylinder',create:()=>new CapsuleGeometry(.34,.66,8,32)}]
]);
