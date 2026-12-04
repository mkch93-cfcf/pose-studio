import fs from 'node:fs';
const dir='dist/assets';const js=fs.readdirSync(dir).find(f=>f.endsWith('.js'));const css=fs.readdirSync(dir).find(f=>f.endsWith('.css'));
let code=fs.readFileSync(`${dir}/${js}`,'utf8');
// Embed every GLB referenced by the compiled app for direct file:// use.
code=code.replace(/\/assets\/[^"'\s]+\.glb/g, assetPath=>{
  const bytes=fs.readFileSync('dist'+assetPath);
  return 'data:model/gltf-binary;base64,'+bytes.toString('base64');
});
fs.mkdirSync('offline',{recursive:true});
fs.writeFileSync('offline/offline.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Form — Offline</title><style>${fs.readFileSync(`${dir}/${css}`,'utf8')}</style><div id="app"></div><script type="module">${code.replace(/<\/script/gi,'<\\/script')}</script></html>`);
