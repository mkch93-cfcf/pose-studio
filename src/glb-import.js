import {Box3, Group, LoadingManager, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

function disposeModel(root) {
  const resources = new Set();
  const images = new Set();
  root.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.skeleton) resources.add(object.skeleton);
    for (const material of [object.material].flat()) {
      if (!material) continue;
      resources.add(material);
      for (const value of Object.values(material)) {
        if (!value?.isTexture) continue;
        resources.add(value);
        if (value.image?.close) images.add(value.image);
      }
    }
  });
  for (const resource of resources) resource.dispose();
  for (const image of images) image.close();
}

export async function readModel(file) {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength < 12 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) {
    throw new Error('Choose a binary glTF (.glb) file.');
  }
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (/^(data:|blob:)/i.test(url)) return url;
    throw new Error('Export the GLB with its buffers and textures embedded.');
  });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(bytes, '');
  const root = new Group();
  root.userData.markKey=globalThis.crypto?.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
    : [file.name,file.size,file.lastModified].join('/');
  root.userData.markLabel=file.name;
  root.add(gltf.scene);
  const bounds = new Box3().setFromObject(root, true);
  const size = bounds.getSize(new Vector3());
  const extent = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(extent) || extent <= 0) {
    disposeModel(root);
    throw new Error('The default scene contains no displayable geometry.');
  }
  const center = bounds.getCenter(new Vector3());
  const scale = 1.72 / extent;
  root.scale.setScalar(scale);
  root.position.set(-2.2 - center.x * scale, -bounds.min.y * scale, -center.z * scale);
  return root;
}

export function connectModelImport(scene, camera, orbit, onChange=()=>{}) {
  const input = document.querySelector('#glb-file');
  const open = document.querySelector('#glb-open');
  const remove = document.querySelector('#glb-remove');
  const status = document.querySelector('#glb-status');
  let current = null;
  function clear() {
    if (current) {
      onChange(null);
      scene.remove(current);
      disposeModel(current);
      current = null;
    }
    remove.disabled = true;
    status.textContent = '';
  }
  open.onclick = () => input.click();
  remove.onclick = clear;
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    open.disabled = remove.disabled = true;
    status.textContent = 'Loading ' + file.name + '…';
    try {
      const model = await readModel(file);
      clear();
      current = model;
      scene.add(model);
      onChange(model);
      const bounds = new Box3().setFromObject(model, true);
      const center = bounds.getCenter(new Vector3());
      const direction = camera.position.clone().sub(orbit.target).normalize();
      const halfFov = camera.fov * Math.PI / 360;
      const angle = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
      const distance = bounds.getSize(new Vector3()).length() * 0.56 / Math.sin(angle);
      orbit.target.copy(center);
      camera.position.copy(center).addScaledVector(direction, distance);
      orbit.update();
      status.textContent = file.name;
    } catch (error) {
      status.textContent = 'Could not import ' + file.name + '. ' + error.message;
    } finally {
      open.disabled = false;
      remove.disabled = !current;
    }
  };
}
