import {Group} from 'three';
import {Furniture} from './furniture.js';

// The GLB exports the chair as individual nodes alongside the other room props.
const chairNodes=[
  'Cube079','Cylinder036','Cylinder037','Cylinder038','Cylinder039',
  'Cylinder040','Cylinder041','Cylinder042','Cylinder043','Cylinder044'
];

export function prepareStreamersRoom(model) {
  const group=new Group();
  group.add(model);
  // The floor surface is at y=3 in source units. Place the figure in the open aisle.
  model.scale.setScalar(.018);
  model.position.set(.63,-.054,-.18);
  model.traverse(obj=>{
    if(!obj.isMesh)return;
    obj.receiveShadow=true;
    obj.material.flatShading=true;
  });

  const nodes=chairNodes.map(name=>model.getObjectByName(name));
  let chair=null;
  if(nodes.every(Boolean)) {
    chair=new Furniture('chair',nodes);
    chair.sceneId='room-chair';
    chair.initial=chair.snapshot();
    group.add(chair.group);
  }
  group.visible=false;
  return {group,model,chair};
}
