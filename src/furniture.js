import {Box3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D} from 'three';
import {animalAssets} from './animal-models.js';
import {geometryAssets} from './geometry-assets.js';

export const assetNames = new Map([
  ['female','Female mannequin'], ['femalePlatform','Female mannequin (platform stilettos)'], ['male','Male mannequin'], ['lowMale','Low-poly male'], ['hunyuanMale','Low-poly male (Hunyuan)'],
  ['table','Coffee table'], ['chair','Chair'], ['pole','Dance pole'],
  ...Array.from(geometryAssets,([kind,{label}])=>[kind,label]),
  ...Array.from(animalAssets,([kind,{label}])=>[kind,label])
]);

const geometryMaterial=new MeshStandardMaterial({color:0x859894,roughness:.74});

export class Prop {
  constructor(kind) {
    this.kind=kind;
    this.group=new Group();
    this.pivot=new Object3D();
    this.group.add(this.pivot);
    this.parts=[];
  }
  snapshot() {
    const g=this.group;
    return {kind:this.kind,visible:g.visible,position:g.position.toArray(),rotation:g.quaternion.toArray(),scale:g.scale.toArray()};
  }
  restore(s) {
    const g=this.group;
    g.visible=s.visible;
    g.position.fromArray(s.position);
    g.quaternion.fromArray(s.rotation);
    g.scale.fromArray(s.scale);
    this.update();
  }
  update() { this.group.updateMatrixWorld(true); }
}

export class Furniture extends Prop {
  constructor(kind, nodes) {
    super(kind);
    if(nodes) {
      const bounds=new Box3();
      for(const node of nodes) {
        node.updateWorldMatrix(true,false);
        bounds.expandByObject(node,true);
      }
      bounds.getCenter(this.group.position);
      this.group.position.y=bounds.min.y;
      this.pivot.position.y=(bounds.max.y-bounds.min.y)/2;
      for(const node of nodes) {
        this.group.attach(node);
        node.traverse(mesh=>{
          if(!mesh.isMesh)return;
          mesh.userData.figure=this;
          this.parts.push(mesh);
        });
      }
      return;
    }
    const part=(geometry,material,x,y,z)=>{
      const mesh=new Mesh(geometry,material);
      mesh.position.set(x,y,z);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.figure=this;
      this.group.add(mesh);
      this.parts.push(mesh);
      return mesh;
    };
    const primitive=geometryAssets.get(kind);
    if(primitive) {
      const geometry=primitive.create();
      geometry.computeBoundingBox();
      const {min,max}=geometry.boundingBox;
      part(geometry,geometryMaterial,0,-min.y,0);
      this.pivot.position.y=(max.y-min.y)/2;
      return;
    }
    const wood=new MeshStandardMaterial({color:0x91623d,roughness:.48});
    const steel=new MeshStandardMaterial({color:0x383d40,metalness:.6,roughness:.32});
    const chrome=new MeshStandardMaterial({color:0xc5cbd0,metalness:.94,roughness:.19});
    const box=(w,h,d,material,x,y,z)=>part(new BoxGeometry(w,h,d),material,x,y,z);
    if(kind==='pole') {
      const cylinder=(radius,height,y)=>part(new CylinderGeometry(radius,radius,height,40),chrome,0,y,0);
      cylinder(.0225,2.5,1.25);
      cylinder(.13,.024,.012);
      cylinder(.09,.018,2.491);
      this.pivot.position.y=1.25;
    } else {
      const chair=kind==='chair';
      const w=chair?.44:1.02, d=chair?.44:.55, h=chair?.46:.40;
      box(w,.044,d,wood,0,h-.022,0);
      for(const x of [-1,1]) for(const z of [-1,1]) {
        const leg=chair && z<0?.85:h-.044;
        box(.037,leg,.037,steel,x*(w/2-.038),leg/2,z*(d/2-.038));
      }
      if(chair) box(w,.23,.038,wood,0,.762,-d/2+.038);
      this.pivot.position.y=chair?.45:.22;
    }
  }
}
