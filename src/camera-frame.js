import {Vector2} from 'three';

export const ratios=['1:1','3:4','4:3','2:3','3:2','9:16','16:9'];
export const defaultRatio='3:4';
export const focalLengths=[14,24,28,35,50,70,85,105,135];
// The shot camera uses a 24 mm vertical sensor gate for every frame ratio.
export const fovForLens=mm=>2*Math.atan(12/mm)*180/Math.PI;
export const lensForFov=fov=>12/Math.tan(fov*Math.PI/360);

export function compositionJpgName(date){
  const pad=n=>String(n).padStart(2,'0');
  const day=`${date.getFullYear()}${pad(date.getMonth()+1)}${pad(date.getDate())}`;
  const time=`${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `composition_${day}_${time}.jpg`;
}

export function cameraFrame(canvas,ratio){
  const [xUnits,yUnits]=ratio.split(':').map(Number);
  const unit=.94*Math.min(canvas.width/xUnits,canvas.height/yUnits);
  const width=xUnits*unit,height=yUnits*unit;
  return {x:(canvas.width-width)/2,y:(canvas.height-height)/2,width,height,xUnits,yUnits};
}

export function outputSize(frame,video=false){
  const step=video?2:1;
  const unit=Math.max(step,step*Math.floor(Math.min(frame.width/frame.xUnits,
    1920/Math.max(frame.xUnits,frame.yUnits),1080/Math.min(frame.xUnits,frame.yUnits))/step));
  return {width:unit*frame.xUnits,height:unit*frame.yUnits};
}

export function drawFrame(context,source,frame){
  context.drawImage(source,frame.x,frame.y,frame.width,frame.height,
    0,0,context.canvas.width,context.canvas.height);
}

export async function captureJpg(renderer,camera,ratio,render){
  const [xUnits,yUnits]=ratio.split(':').map(Number);
  const unit=1920/Math.max(xUnits,yUnits);
  const width=xUnits*unit,height=yUnits*unit;
  const shot=camera.clone();
  shot.clearViewOffset();
  shot.aspect=width/height;
  shot.updateProjectionMatrix();

  const preview=renderer.getSize(new Vector2());
  const pixelRatio=renderer.getPixelRatio();
  let encoded;
  try{
    renderer.setDrawingBufferSize(width,height,1);
    render(shot);
    // toBlob snapshots pixels at call time. Restore the viewport before
    // waiting for JPEG compression so editing and resize events stay safe.
    encoded=new Promise(resolve=>renderer.domElement.toBlob(resolve,'image/jpeg',.95));
  }finally{
    renderer.setDrawingBufferSize(preview.x,preview.y,pixelRatio);
    render(camera);
  }
  const blob=await encoded;
  if(blob?.type!=='image/jpeg')throw Error('The browser could not create a JPG.');
  return blob;
}
