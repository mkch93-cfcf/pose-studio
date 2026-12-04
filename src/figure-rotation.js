import {Group, Mesh, MeshBasicMaterial, Plane, Quaternion, Raycaster, TorusGeometry, Vector2, Vector3} from 'three';

const axes = [new Vector3(1,0,0), new Vector3(0,1,0), new Vector3(0,0,1)];

export function rotationRings(canvas, camera, orbit, getFigure, record, onEdit) {
  const rings = new Group();
  const ray = new Raycaster();
  let drag;
  for (const [i,color] of [0xd94c49,0x4dad62,0x496bdd].entries()) {
    const ring = new Mesh(new TorusGeometry(.55,.013,8,96),
      new MeshBasicMaterial({color,depthTest:false,depthWrite:false}));
    ring.quaternion.setFromUnitVectors(axes[2],axes[i]);
    ring.renderOrder=12;
    rings.add(ring);
  }
  function update() {
    const figure=getFigure();
    rings.visible=!!figure && figure.group.visible;
    if (!rings.visible) return;
    (figure.pivot ?? figure.map.pelvis).getWorldPosition(rings.position);
    rings.scale.setScalar(figure.group.scale.y*(figure.rotationGizmoScale??1));
    rings.updateMatrixWorld(true);
  }
  function aim(e) {
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
  }
  function screen(point) {
    const p=point.clone().project(camera);
    return new Vector2(p.x*canvas.clientWidth/2,-p.y*canvas.clientHeight/2);
  }
  canvas.addEventListener('pointerdown',e=>{
    update();
    if (drag || !rings.visible || e.button!==0) return;
    aim(e);
    const hit=ray.intersectObjects(rings.children,false)[0];
    if (!hit) return;
    e.stopImmediatePropagation();
    const figure=getFigure(), axis=axes[rings.children.indexOf(hit.object)];
    const center=rings.position.clone(), plane=new Plane().setFromNormalAndCoplanarPoint(axis,center);
    const radial=new Vector3();
    const faceOn=Math.abs(axis.dot(ray.ray.direction))>.38;
    if (faceOn) ray.ray.intersectPlane(plane,radial).sub(center).normalize();
    const view=camera.position.clone().sub(center).normalize();
    const tangent=axis.clone().cross(view).normalize();
    const screenTangent=screen(center.clone().addScaledVector(tangent,.55*rings.scale.x)).sub(screen(center));
    drag={id:e.pointerId,figure,axis,center,plane,faceOn,radial,screenTangent,
      x:e.clientX,y:e.clientY,position:figure.group.position.clone(),rotation:figure.group.quaternion.clone(),
      pins:Object.entries(figure.pins ?? {}).map(([name,p])=>[name,p.clone()]), recorded:false};
    orbit.enabled=false;
    canvas.setPointerCapture(e.pointerId);
  },true);
  canvas.addEventListener('pointermove',e=>{
    if (drag?.id!==e.pointerId) return;
    e.stopImmediatePropagation();
    const d=drag;
    let angle;
    if (d.faceOn) {
      aim(e);
      const p=ray.ray.intersectPlane(d.plane,new Vector3());
      if (!p || p.distanceToSquared(d.center)<1e-8) return;
      p.sub(d.center).normalize();
      angle=Math.atan2(d.axis.dot(d.radial.clone().cross(p)),d.radial.dot(p));
    } else {
      angle=new Vector2(e.clientX-d.x,e.clientY-d.y).dot(d.screenTangent)/Math.max(1,d.screenTangent.lengthSq());
    }
    if (!d.recorded && Math.abs(angle)<.001) return;
    if (!d.recorded) { record(); d.recorded=true; }
    const turn=new Quaternion().setFromAxisAngle(d.axis,angle);
    const group=d.figure.group;
    group.quaternion.copy(turn).multiply(d.rotation);
    group.position.copy(d.position).sub(d.center).applyQuaternion(turn).add(d.center);
    for (const [name,p] of d.pins) d.figure.pins[name].copy(p).sub(d.center).applyQuaternion(turn).add(d.center);
    d.figure.update();
  },true);
  function finish(e) {
    if (drag?.id!==e.pointerId) return;
    e.stopImmediatePropagation();
    if(drag.recorded)onEdit(drag.figure);
    drag=null;
    orbit.enabled=true;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,finish,true);
  update();
  return {rings,update};
}
