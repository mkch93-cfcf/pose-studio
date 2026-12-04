// Scene director. An agent calls studio.direct(spec) the way a Blender
// script sets objects, then reads the marked reference image back.
import {Vector3, Matrix4, Quaternion} from 'three';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const rad = d => d * Math.PI / 180;
const heelLocals = new WeakMap();

function clearCast(items, release) {
  while (items.length) release(items.pop());
}

function measureHeel(figure, side) {
  const ankle = figure.map[side + '_ankle'];
  const ankleIndex = figure.bones.indexOf(ankle);
  const geom = figure.mesh.geometry;
  const pos = geom.attributes.position;
  const index = geom.attributes.skinIndex;
  const weight = geom.attributes.skinWeight;
  figure.mesh.skeleton.update();
  const bones = figure.mesh.skeleton.boneMatrices;
  const matrix = new Matrix4();
  const vertex = V();
  const skinned = V();
  const world = V();
  let tip = null;
  for (let i = 0; i < pos.count; i++) {
    let ankleWeight = 0;
    for (let k = 0; k < 4; k++) {
      if (index.getComponent(i, k) === ankleIndex) ankleWeight += weight.getComponent(i, k);
    }
    if (ankleWeight < 0.85) continue;
    vertex.fromBufferAttribute(pos, i);
    skinned.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k);
      if (!w) continue;
      matrix.fromArray(bones, index.getComponent(i, k) * 16);
      skinned.addScaledVector(vertex.clone().applyMatrix4(matrix), w);
    }
    world.copy(skinned);
    figure.mesh.localToWorld(world);
    if (!tip || world.y < tip.y) tip = world.clone();
  }
  if (!tip) throw Error('No heel tip on ' + side);
  return ankle.worldToLocal(tip);
}

function heelTip(figure, side) {
  const local = heelLocals.get(figure)?.[side];
  if (!local) throw Error('Heel not measured');
  return figure.map[side + '_ankle'].localToWorld(local.clone());
}

function aimHeel(figure, side, worldDir) {
  const ankle = figure.map[side + '_ankle'];
  const localHeel = heelLocals.get(figure)[side].clone().normalize();
  const parent = ankle.parent.getWorldQuaternion(new Quaternion());
  const wanted = worldDir.clone().normalize().applyQuaternion(parent.invert());
  ankle.quaternion.setFromUnitVectors(localHeel, wanted);
  figure.update();
}

function placeHeel(figure, side, target, pole, worldDir) {
  const name = side + '_ankle';
  const goal = target.clone();
  let error = Infinity;
  for (let i = 0; i < 12; i++) {
    figure.solve(name, goal, pole);
    if (worldDir) aimHeel(figure, side, worldDir);
    figure.update();
    const miss = heelTip(figure, side).sub(target);
    error = miss.length();
    if (error < 0.008) break;
    goal.sub(miss);
  }
  return error;
}

function bonePoint(bone, face = 0, crown = 0, lateral = 0) {
  const q = bone.getWorldQuaternion(new Quaternion());
  return bone.getWorldPosition(V())
    .addScaledVector(V(0, 0, 1).applyQuaternion(q), face)
    .addScaledVector(V(0, 1, 0).applyQuaternion(q), crown)
    .addScaledVector(V(1, 0, 0).applyQuaternion(q), lateral);
}

function frameCamera(camera, orbit, shot) {
  const target = V(...(shot.target || [0, 0.7, 0]));
  const distance = shot.distance ?? 2.4;
  const phi = rad(shot.polar ?? 78);
  const theta = rad(shot.azimuth ?? 40);
  camera.fov = shot.fov ?? 38;
  camera.aspect = (shot.width ?? 1080) / (shot.height ?? 1440);
  camera.updateProjectionMatrix();
  camera.position.set(
    target.x + distance * Math.sin(phi) * Math.sin(theta),
    target.y + distance * Math.cos(phi),
    target.z + distance * Math.sin(phi) * Math.cos(theta)
  );
  orbit.target.copy(target);
  orbit.update();
}

function project(camera, point, width, height) {
  const ndc = point.clone().project(camera);
  return {
    x: (ndc.x * 0.5 + 0.5) * width,
    y: (-ndc.y * 0.5 + 0.5) * height,
    behind: ndc.z > 1
  };
}

function showPlate(dataUrl) {
  let plate = document.getElementById('stage-preview');
  if (!plate) {
    plate = document.createElement('img');
    plate.id = 'stage-preview';
    plate.alt = 'Staged reference';
    plate.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#111;z-index:80';
    document.body.append(plate);
  }
  plate.hidden = false;
  plate.src = dataUrl;
  return plate;
}

export function direct(spec, ctx) {
  const {T, items, acquire, release, setLocation, camera, orbit, renderer, projectState} = ctx;
  let nextId = items.reduce((max, item) => Math.max(max, item.sceneId), 0) + 1;
  clearCast(items, release);
  setLocation(spec.location || 'photo');

  const man = acquire(spec.man?.kind || 'hunyuanMale', nextId++);
  man.preset('supine');
  man.group.position.x = spec.man?.x ?? 0;
  man.group.position.z = spec.man?.z ?? 0.15;
  if (spec.man?.yaw) man.group.rotation.y = rad(spec.man.yaw);
  man.update();
  items.push(man);

  const woman = acquire('female', nextId++);
  woman.preset('standing');
  woman.update();
  heelLocals.set(woman, {
    L: measureHeel(woman, 'L'),
    R: measureHeel(woman, 'R')
  });
  items.push(woman);

  const hit = spec.hit || {};
  const target = bonePoint(
    man.map[hit.bone || 'head'],
    hit.face ?? 0.09,
    hit.crown ?? 0.03,
    hit.lateral ?? 0
  );
  const side = spec.side === 'left' ? -1 : 1;
  woman.group.position.set(
    target.x + side * (spec.standOff ?? 0.22),
    0,
    target.z + (spec.standForward ?? -0.02)
  );
  const dx = target.x - woman.group.position.x;
  const dz = target.z - woman.group.position.z;
  woman.group.rotation.y = Math.atan2(dx, dz) + rad(spec.turn ?? 0);
  woman.update();

  const strike = spec.strike || 'R';
  const pole = target.clone();
  pole.y += spec.kneeLift ?? 0.62;
  pole.x += side * 0.2;
  const error = placeHeel(woman, strike, target, pole, spec.heelDir ? V(...spec.heelDir) : V(0, -1, 0));

  const lean = spec.lean ?? 8;
  woman.map.spine1.rotation.x = rad(lean * 0.4);
  woman.map.spine2.rotation.x = rad(lean);
  woman.map.head.rotation.y = rad(spec.lookYaw ?? (side > 0 ? -28 : 28));
  woman.map.head.rotation.x = rad(spec.lookPitch ?? 12);
  const plant = strike === 'R' ? 'L' : 'R';
  woman.map[plant + '_shoulder'].rotation.z = rad(plant === 'L' ? 6 : -6);
  woman.map[strike + '_shoulder'].rotation.z = rad(strike === 'L' ? -18 : 18);
  woman.map[strike + '_elbow'].rotation.x = rad(-22);
  woman.update();

  const tip = heelTip(woman, strike);
  const head = woman.map.head.getWorldPosition(V());
  const look = V(
    (target.x * 2 + head.x) / 3,
    (target.y + head.y) / 2,
    (target.z * 2 + head.z) / 3
  );
  frameCamera(camera, orbit, {
    target: spec.camera?.target || look.toArray(),
    distance: spec.camera?.distance ?? 3.35,
    azimuth: spec.camera?.azimuth ?? (side > 0 ? -70 : 70),
    polar: spec.camera?.polar ?? 78,
    fov: spec.camera?.fov ?? 32,
    width: 1080,
    height: 1440
  });

  const width = 1080;
  const height = 1440;
  const previous = renderer.getSize(V());
  const ratio = renderer.getPixelRatio();
  for (const figure of items) if (figure.handles) figure.handles.visible = false;
  renderer.setDrawingBufferSize(width, height, 1);
  renderer.render(ctx.scene, camera);
  const shot = document.createElement('canvas');
  shot.width = width;
  shot.height = height;
  const paint = shot.getContext('2d');
  paint.drawImage(renderer.domElement, 0, 0, width, height);
  const dot = project(camera, target, width, height);
  paint.fillStyle = '#ff1a1a';
  paint.beginPath();
  paint.arc(dot.x, dot.y, 7, 0, Math.PI * 2);
  paint.fill();
  const dataUrl = shot.toDataURL('image/jpeg', 0.92);
  renderer.setDrawingBufferSize(previous.x, previous.y, ratio);
  camera.aspect = previous.x / previous.y;
  camera.updateProjectionMatrix();
  renderer.render(ctx.scene, camera);
  showPlate(dataUrl);

  const sceneJson = projectState();
  const report = {
    error: +error.toFixed(4),
    target: target.toArray().map(n => +n.toFixed(3)),
    tip: tip.toArray().map(n => +n.toFixed(3)),
    dot: {x: Math.round(dot.x), y: Math.round(dot.y)},
    woman: woman.group.position.toArray().map(n => +n.toFixed(3)),
    facing: +T.MathUtils.radToDeg(woman.group.rotation.y).toFixed(1)
  };
  return {report, dataUrl, scene: sceneJson};
}

export function hidePlate() {
  const plate = document.getElementById('stage-preview');
  if (plate) plate.hidden = true;
}
