import {
  Bone, Float32BufferAttribute, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute, Vector3
} from 'three';
import {buildAnimalModel,fishJointNames} from './animal-models.js';
import {Furniture,Prop} from './furniture.js';

class Fish extends Prop {
  constructor(kind,length,geometry,positions,material){
    super(kind);
    this.bones=[];
    this.map={};
    this.handles=new Group();
    this.group.add(this.handles);
    const anchor=new Bone();
    this.group.add(anchor);
    let parent=anchor;
    for(const [index,name] of fishJointNames.entries()){
      const bone=new Bone();
      bone.name=name;
      bone.position.copy(positions[index]);
      if(index>0)bone.position.sub(positions[index-1]);
      bone.userData.limits=index===0?[[-25,25],[-70,70],[-25,25]]:[[-40,40],[-80,80],[-30,30]];
      parent.add(bone);
      this.bones.push(bone);
      this.map[name]=bone;
      parent=bone;
    }
    this.rest=this.bones.map(bone=>bone.position.clone());

    // The anchor holds the head still while the body and tail deform in sequence.
    const {position}=geometry.attributes;
    const indices=[],weights=[];
    for(let i=0;i<position.count;i++){
      const z=position.getZ(i);
      const body=MathUtils.smoothstep(positions[0].z-z,-length*.125,length*.125);
      const tail=MathUtils.smoothstep(positions[1].z-z,-length*.105,length*.105);
      indices.push(0,1,2,0);
      weights.push((1-body)*(1-tail),body*(1-tail),tail,0);
    }
    geometry.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4));
    geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
    this.mesh=new SkinnedMesh(geometry,material);
    this.mesh.userData.figure=this;
    this.mesh.castShadow=this.mesh.receiveShadow=true;
    this.mesh.frustumCulled=false;
    this.group.add(this.mesh);
    this.group.updateMatrixWorld(true);
    this.mesh.bind(new Skeleton([anchor,...this.bones]));
    geometry.computeBoundingSphere();
    this.mesh.boundingSphere=geometry.boundingSphere.clone();
    this.mesh.boundingSphere.radius+=length*.5;
    this.pivot.position.y=geometry.boundingBox.max.y/2;

    const radius=Math.min(.017,length*.05);
    this.jointHandleScale=radius/.018;
    const handleGeometry=new SphereGeometry(radius,12,8);
    const handleMaterial=new MeshBasicMaterial({color:0x77bcaa,depthTest:false,depthWrite:false,transparent:true,opacity:.85});
    for(const {name} of this.bones){
      const handle=new Mesh(handleGeometry,handleMaterial);
      handle.userData={figure:this,name};
      handle.renderOrder=5;
      this.handles.add(handle);
      this.parts.push(handle);
    }
    this.update();
  }

  update(){
    super.update();
    for(const handle of this.parts){
      const world=this.map[handle.userData.name].getWorldPosition(new Vector3());
      handle.position.copy(this.group.worldToLocal(world));
    }
    this.handles.updateMatrixWorld(true);
  }

  resetPose(){
    for(const [index,bone] of this.bones.entries()){
      bone.position.copy(this.rest[index]);
      bone.quaternion.identity();
    }
    this.update();
  }

  snapshot(){
    const bones=Object.fromEntries(this.bones.map(bone=>[bone.name,{p:bone.position.toArray(),q:bone.quaternion.toArray()}]));
    return {...super.snapshot(),bones};
  }

  restore(state){
    for(const bone of this.bones){
      const pose=state.bones[bone.name];
      bone.position.fromArray(pose.p);
      bone.quaternion.fromArray(pose.q);
    }
    super.restore(state);
  }
}

export function createAnimal(kind,spec){
  const {geometry,joints}=buildAnimalModel(spec);
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.82,flatShading:true});
  const asset=spec.fish?new Fish(kind,spec.length,geometry,joints,material):new Furniture(kind,[new Mesh(geometry,material)]);
  if(!spec.fish)asset.parts[0].castShadow=asset.parts[0].receiveShadow=true;
  asset.rotationGizmoScale=Math.max(.27,spec.length*1.85);
  return asset;
}
