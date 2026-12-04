import * as T from 'three';
import {surfaceMeshes} from './surface-marks.js';
import {createContactField,createEntryPatch,createSurfaceCopy,seedTarget} from './entry-halo.js';

const defaultStyle = Object.freeze({color:'#ff5934', radius:12, showThrough:false});

export function readEntryStyles(value = []) {
  if (!Array.isArray(value)) throw Error('Invalid entry mark settings');
  const styles = new Map();
  for (const item of value) {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1 ||
        !Number.isInteger(item.radius) || item.radius < 0 || item.radius > 100 ||
        typeof item.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.color) ||
        (item.showThrough !== undefined && typeof item.showThrough !== 'boolean')) {
      throw Error('Invalid entry mark settings');
    }
    styles.set(item.id, {color:item.color, radius:item.radius, showThrough:item.showThrough ?? false});
  }
  return styles;
}

export function readEntryTargets(value = []) {
  if (!Array.isArray(value) || !value.every(id => Number.isSafeInteger(id) && id > 0)) {
    throw Error('Invalid character entry mark targets');
  }
  return new Set(value);
}

// A skinned vertex is a weighted average of its bone transforms. The union
// bounding box of the transformed bone bounds therefore contains the posed mesh.
const geometryBounds = new WeakMap();
function boneBounds(geometry) {
  if (geometryBounds.has(geometry)) return geometryBounds.get(geometry);
  const {position, skinIndex, skinWeight} = geometry.attributes;
  const bounds = [], point = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    for (let j = 0; j < 4; j++) {
      if (!skinWeight.getComponent(i, j)) continue;
      const bone = skinIndex.getComponent(i, j);
      (bounds[bone] ??= new T.Box3()).expandByPoint(point);
    }
  }
  geometryBounds.set(geometry, bounds);
  return bounds;
}

function characterPass(figure) {
  const scene = new T.Scene();
  const sources = surfaceMeshes(figure.group, new Set([figure.handles, figure.pickMesh]));
  const copies = sources.map(source => {
    const copy = source.isSkinnedMesh ? new T.SkinnedMesh(source.geometry, source.material) : new T.Mesh(source.geometry, source.material);
    if (source.isSkinnedMesh) {
      copy.bindMode = source.bindMode;
      copy.bind(source.skeleton, source.bindMatrix);
    }
    copy.matrixAutoUpdate = false;
    copy.frustumCulled = false;
    scene.add(copy);
    return copy;
  });
  const nodes = [...sources, ...figure.bones];
  const previous = nodes.map(() => new T.Matrix4());
  const bounds = new T.Box3(), box = new T.Box3(), transform = new T.Matrix4();
  let version = 0;
  return {scene, bounds, get version() { return version; }, update() {
    if (version && nodes.every((node, i) => previous[i].equals(node.matrixWorld))) return;
    version++;
    nodes.forEach((node, i) => previous[i].copy(node.matrixWorld));
    bounds.makeEmpty();
    sources.forEach((source, i) => {
      copies[i].matrix.copy(source.matrixWorld);
      copies[i].matrixWorldNeedsUpdate = true;
      const geometry = source.geometry;
      if (source.isSkinnedMesh) {
        const {bones, boneInverses} = source.skeleton;
        boneBounds(geometry).forEach((bound, j) => {
          transform.multiplyMatrices(source.matrixWorld, source.bindMatrixInverse)
            .multiply(bones[j].matrixWorld).multiply(boneInverses[j]).multiply(source.bindMatrix);
          bounds.union(box.copy(bound).applyMatrix4(transform));
        });
      } else {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        bounds.union(box.copy(geometry.boundingBox).applyMatrix4(source.matrixWorld));
      }
    });
  }};
}

export function createEntryMarks(scene, characters) {
  let targets = new Set(), styles = new Map();
  const bodies = new Map(), pairs = new Map();
  const size = new T.Vector2(), clearColor = new T.Color();
  const receiverDepth = new T.MeshDepthMaterial({side:T.DoubleSide, depthPacking:T.RGBDepthPacking, blending:T.NoBlending});
  const countFaces = (side, operation) => new T.MeshDepthMaterial({
    side, colorWrite:false, depthWrite:false, stencilWrite:true, stencilZFail:operation
  });
  const enter = countFaces(T.FrontSide, T.IncrementWrapStencilOp);
  const exit = countFaces(T.BackSide, T.DecrementWrapStencilOp);
  const resolve = new T.MeshDepthMaterial({
    side:T.DoubleSide, depthPacking:T.RGBDepthPacking, blending:T.NoBlending,
    stencilWrite:true, stencilWriteMask:0, stencilFunc:T.NotEqualStencilFunc, stencilRef:0
  });
  // The main canvas is multisampled. Cover its subpixel depth range on
  // sloping faces when compositing the single-sample mask.
  resolve.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('packDepthToRGB( fragCoordZ )',
      'packDepthToRGB( max(0., fragCoordZ - .75 * fwidth(fragCoordZ)) )');
  };
  const triangle = new T.BufferGeometry();
  triangle.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const updateField = createContactField(triangle);
  const copySurface = createSurfaceCopy(triangle);

  function createPair() {
    const mask = new T.WebGLRenderTarget(size.x, size.y, {
      stencilBuffer:true, minFilter:T.NearestFilter, magFilter:T.NearestFilter
    });
    const surface = seedTarget(), nearest = seedTarget();
    const material = createEntryPatch(mask.texture,surface.texture,nearest.texture);
    const patch = new T.Mesh(triangle, material);
    patch.frustumCulled = false;
    patch.renderOrder = 2;
    patch.raycast = () => {};
    scene.add(patch);
    return {mask, surface, nearest, patch, view:new T.Matrix4(), projection:new T.Matrix4(), dispose() {
      patch.removeFromParent();
      material.dispose();
      mask.dispose();
      surface.dispose();
      nearest.dispose();
    }};
  }

  function updateMask(renderer, camera, receiver, source, pair) {
    const {mask,surface} = pair;
    if (pair.receiver === receiver && pair.source === source &&
        pair.receiverVersion === receiver.version && pair.sourceVersion === source.version &&
        mask.width === size.x && mask.height === size.y &&
        pair.view.equals(camera.matrixWorldInverse) && pair.projection.equals(camera.projectionMatrix)) return;
    mask.setSize(size.x, size.y);
    const oldTarget = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    const draw = (body, material) => {
      body.scene.overrideMaterial = material;
      renderer.render(body.scene, camera);
    };
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(mask);
      renderer.setClearColor(0, 0);
      renderer.state.buffers.color.setMask(true);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear();
      draw(receiver, receiverDepth);
      copySurface(renderer,mask,surface);
      renderer.clearColor();
      // Count oriented crossings beyond each receiver pixel. A nonzero
      // winding places that surface inside the other character.
      draw(source, enter);
      draw(source, exit);
      renderer.state.buffers.depth.setMask(true);
      renderer.clearDepth();
      // Composite the contact at the receiving surface's depth.
      draw(receiver, resolve);
      updateField(renderer,mask,surface.texture,camera.projectionMatrixInverse,pair.nearest);
      pair.patch.material.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
    } finally {
      renderer.setRenderTarget(oldTarget);
      renderer.setClearColor(clearColor, alpha);
      renderer.autoClear = autoClear;
    }
    pair.receiver = receiver;
    pair.source = source;
    pair.receiverVersion = receiver.version;
    pair.sourceVersion = source.version;
    pair.view.copy(camera.matrixWorldInverse);
    pair.projection.copy(camera.projectionMatrix);
  }

  function prepare(renderer, camera) {
    if (!targets.size && !bodies.size) return;
    const visible = targets.size ? characters().filter(f => f.group.visible) : [];
    const receivers = visible.filter(f => targets.has(f.sceneId));
    const live = new Set(receivers.length && visible.length > 1 ? visible : []);
    for (const figure of bodies.keys()) if (!live.has(figure)) bodies.delete(figure);
    for (const figure of live) {
      if (!bodies.has(figure)) bodies.set(figure, characterPass(figure));
      bodies.get(figure).update();
    }
    const needed = new Set();
    renderer.getDrawingBufferSize(size);
    for (const target of receivers) {
      for (const other of live) {
        if (target === other) continue;
        const receiver = bodies.get(target), source = bodies.get(other);
        if (!receiver.bounds.intersectsBox(source.bounds)) continue;
        const key = target.sceneId + '/' + other.sceneId;
        needed.add(key);
        if (!pairs.has(key)) pairs.set(key, createPair());
        const pair=pairs.get(key), style=styles.get(target.sceneId) ?? defaultStyle;
        pair.patch.material.depthTest=!style.showThrough;
        pair.patch.material.uniforms.ink.value.set(style.color);
        pair.patch.material.uniforms.radius.value=style.radius/1000;
        updateMask(renderer, camera, receiver, source, pair);
      }
    }
    for (const [key, pair] of pairs) {
      if (!needed.has(key)) { pair.dispose(); pairs.delete(key); }
    }
  }
  return {
    prepare, has:id => targets.has(id), snapshot:() => [...targets],
    style:id => styles.get(id) ?? defaultStyle,
    setStyle(id,style) { styles.set(id,style); },
    snapshotStyles:() => Array.from(styles,([id,style])=>({id,...style})),
    forget(id) { targets.delete(id); styles.delete(id); },
    set(id, enabled) { if (enabled) targets.add(id); else targets.delete(id); },
    restore(ids,settings) { targets = ids; styles = settings; }
  };
}
