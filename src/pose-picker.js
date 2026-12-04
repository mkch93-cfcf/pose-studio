import {studies} from './reference-poses.js';
import {femaleModelPoses} from './female-model-poses.js';
import {stompingPoses} from './stomping-poses.js';
import modelPoseSheet from '../assets/pose-previews/female-model-poses.webp?inline';
import stompingSheet from '../assets/pose-previews/stomping-poses.webp?inline';
import female from '../assets/pose-previews/female.webp?inline';
import male from '../assets/pose-previews/male.webp?inline';
import lowMale from '../assets/pose-previews/lowMale.webp?inline';
import hunyuanMale from '../assets/pose-previews/hunyuanMale.webp?inline';

const sheets={female,male,lowMale,hunyuanMale};
const basic=[
  ['standing','Stand'],['walking','Walk'],['sitting','Sit'],['running','Run'],['kick','High kick']
];
const reference=studies.map(({label},i)=>['study-'+i,label]);
const modelPoses=femaleModelPoses.map(({id,label})=>[id,label]);
const stomps=stompingPoses.map(({id,label})=>[id,label]);
export const presetNames=new Map([...basic,...reference,...modelPoses,...stomps]);
const modelRows=['female','male','lowMale','hunyuanMale'];

export function createPosePicker(apply){
  const dialog=document.createElement('dialog');
  dialog.id='pose-picker';
  dialog.setAttribute('aria-labelledby','pose-picker-title');
  dialog.innerHTML=`<form>
    <header><h2 id="pose-picker-title">Pose presets</h2><span class="pose-model"></span></header>
    <div class="pose-scroll"></div>
    <footer><button type="button">Cancel</button><button type="submit" disabled>Apply pose</button></footer>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'), scroll=dialog.querySelector('.pose-scroll');
  const submit=form.querySelector('[type=submit]');
  const cards=[];
  // The original preview sheets reserve a slot for the female-only kick.
  const columns=5, rows=Math.ceil((basic.length+reference.length)/columns);
  dialog.style.setProperty('--pose-sheet-size',columns*100+'% '+rows*100+'%');
  for(const [title,entries,offset,categorySheet] of [
    ['Basic poses',basic,0],['stomping poses',stomps,0,stompingSheet],
    ['female model poses',modelPoses,0,modelPoseSheet],['Reference poses',reference,basic.length]
  ]){
    const heading=document.createElement('h3'), grid=document.createElement('div');
    heading.textContent=title;
    grid.className='pose-grid';
    if(categorySheet){
      grid.style.setProperty('--pose-sheet','url("'+categorySheet+'")');
      grid.style.setProperty('--pose-sheet-size',entries.length*100+'% '+modelRows.length*100+'%');
    }
    scroll.append(heading,grid);
    for(const [i,[value,label]] of entries.entries()){
      const card=document.createElement('label'), radio=document.createElement('input');
      const image=document.createElement('span'), caption=document.createElement('span');
      radio.type='radio';radio.name='pose';radio.value=value;
      const index=offset+i;
      image.className='pose-thumb';
      image.style.backgroundPosition=categorySheet
        ? i/(entries.length-1)*100+'% var(--model-pose-row)'
        : (index%columns)/(columns-1)*100+'% '+Math.floor(index/columns)/(rows-1)*100+'%';
      caption.textContent=label;
      card.className='pose-card';
      card.append(radio,image,caption);grid.append(card);
      cards.push({card,radio,label});
    }
  }
  form.onchange=()=>{submit.disabled=!form.elements.pose.value;};
  form.onsubmit=e=>{
    e.preventDefault();
    const choice=cards.find(({radio})=>radio.checked && !radio.disabled);
    if(choice){dialog.close();apply(choice.radio.value,choice.label);}
  };
  form.querySelector('[type=button]').onclick=()=>dialog.close();
  // Keep workspace shortcuts out of the modal while preserving native radio and Escape handling.
  dialog.onkeydown=e=>e.stopPropagation();
  return {
    open(kind,modelLabel){
      const previewKind=kind==='femalePlatform'?'female':kind;
      form.reset();submit.disabled=true;
      for(const {card,radio} of cards)card.hidden=radio.disabled=radio.value==='kick' && previewKind!=='female';
      dialog.querySelector('.pose-model').textContent=modelLabel;
      dialog.style.setProperty('--pose-sheet','url("'+sheets[previewKind]+'")');
      dialog.style.setProperty('--model-pose-row',modelRows.indexOf(previewKind)/(modelRows.length-1)*100+'%');
      dialog.showModal();scroll.scrollTop=0;
    },
    close(){if(dialog.open)dialog.close();}
  };
}
