import {assetNames} from './furniture.js';
import {animalAssets,fishJointNames} from './animal-models.js';

const vector=(a,n)=>Array.isArray(a) && a.length===n && a.every(Number.isFinite);
const validBone=pose=>vector(pose?.p,3) && vector(pose.q,4);

export function validTransform(item) {
  return typeof item?.visible==='boolean' && vector(item.position,3) && vector(item.rotation,4) &&
    vector(item.scale,3) && item.scale.every(v=>v>=.1 && v<=5);
}

export function readScene(s,rig) {
  let assets;
  if(s.version===3 && Array.isArray(s.assets)) {
    assets=s.assets;
  } else if((s.version===1 && s.figures?.length===3 && s.figures[2]?.kind==='reference') ||
            (s.version===2 && s.figures?.length===2)) {
    if(s.figures[0]?.kind!=='female' || s.figures[1]?.kind!=='male') throw Error('Invalid cast');
    assets=s.figures.slice(0,2).map((item,i)=>({...item,id:i+1}));
  } else throw Error('Unsupported scene file');
  const ids=new Set();
  for(const item of assets) {
    if(!item || !assetNames.has(item.kind) || !Number.isSafeInteger(item.id) ||
        item.id<1 || ids.has(item.id)) throw Error('Invalid scene asset');
    ids.add(item.id);
    if(!validTransform(item)) throw Error('Invalid asset transform');
    if(animalAssets.get(item.kind)?.fish) {
      if(Object.keys(item.bones??{}).length!==fishJointNames.length ||
         !fishJointNames.every(name=>validBone(item.bones[name]))) throw Error('Invalid fish joints');
    } else if(item.kind==='female' || item.kind==='femalePlatform' || item.kind==='male' || item.kind==='lowMale' || item.kind==='hunyuanMale') {
      const optionalBones=new Set(['penis_base','penis_mid','penis_tip','L_testicle','R_testicle']);
      for(const b of rig.bones) {
        const pose=item.bones?.[b.name];
        if(!pose && optionalBones.has(b.name)) continue;
        if(!validBone(pose)) throw Error('Invalid bone');
      }
      for(const pose of Object.values(item.bones || {})) {
        if(!validBone(pose)) throw Error('Invalid bone');
      }
      for(const [name,point] of Object.entries(item.pins || {})) {
        if(!Object.hasOwn(rig.chains,name) || !vector(point,3)) throw Error('Invalid pin');
      }
    }
  }
  return {version:3,assets,active:ids.has(s.active)?s.active:assets[0]?.id};
}
