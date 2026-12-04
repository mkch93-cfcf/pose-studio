import {MathUtils,Quaternion,Vector3} from 'three';

// Times are frame offsets at the studio's 30 fps. Distances are fractions of leg length.
export const motionPresets=[
  {id:'jab',category:'Punching',label:'Quick jab',side:'L',peak:11,end:27},
  {id:'hook',category:'Punching',label:'Sweeping hook',side:'R',peak:16,end:38},
  {id:'uppercut',category:'Punching',label:'Rising uppercut',side:'L',peak:18,end:41},
  {id:'front-kick',category:'Kicking',label:'Front kick',side:'R',peak:19,end:43},
  {id:'side-kick',category:'Kicking',label:'Side kick',side:'L',peak:23,end:49},
  {id:'arc-kick',category:'Kicking',label:'Crescent kick',side:'R',peak:25,end:54},
  {id:'close-stamp',category:'Heavy Stomp',label:'Compact stamp',side:'R',lift:8,apex:15,drop:17,contact:21,end:40,
    height:.25,arcX:.035,arcZ:.09,landX:0,landZ:.025,compression:.060},
  {id:'high-stamp',category:'Heavy Stomp',label:'High suspended stomp',side:'L',lift:10,apex:25,drop:31,contact:37,end:62,
    height:.53,arcX:.05,arcZ:.19,landX:.015,landZ:.065,compression:.082},
  {id:'wide-stamp',category:'Heavy Stomp',label:'Wide side plant',side:'R',lift:9,apex:20,drop:23,contact:29,end:51,
    height:.34,arcX:.25,arcZ:.08,landX:.17,landZ:0,compression:.075},
  {id:'forward-stamp',category:'Heavy Stomp',label:'Forward plant',side:'L',lift:11,apex:22,drop:24,contact:30,end:54,
    height:.38,arcX:.025,arcZ:.32,landX:.015,landZ:.22,compression:.08},
  {id:'drawback-stamp',category:'Heavy Stomp',label:'Draw-back stomp',side:'R',lift:9,apex:23,drop:26,contact:32,end:56,
    height:.43,arcX:.09,arcZ:-.17,landX:.035,landZ:.04,compression:.072}
];

function ease(frame,start,end){
  const t=MathUtils.clamp((frame-start)/(end-start),0,1);
  return t*t*(3-2*t);
}
function pulse(frame,start,peak,end){
  return ease(frame,start,peak)*(1-ease(frame,peak,end));
}

function heavyStomp(p,t,body){
  const {lift,apex,drop,contact,end}=p;
  const rise=ease(t,lift,apex);
  // The sole accelerates into a hard contact. The pelvis and arms continue moving afterward.
  const fall=Math.pow(MathUtils.clamp((t-drop)/(contact-drop),0,1),1.8);
  const air=rise*(1-fall);
  const transfer=ease(t,0,lift+2)*(1-ease(t,contact,end-4));
  const load=pulse(t,0,lift,apex);
  const settle=pulse(t,drop,contact+4,end);
  const recoil=pulse(t,contact+2,contact+8,end);
  const reach=ease(t,lift,apex+1),land=ease(t,apex,contact);
  const x=reach*MathUtils.lerp(p.arcX,p.landX,land);
  const z=reach*MathUtils.lerp(p.arcZ,p.landZ,land);
  const stance=ease(t,contact,end);
  body.pelvis(-.105*transfer+p.landX*.45*stance,-.012-.045*load-p.compression*settle-.014*stance,
    p.landZ*.48*stance+.017*settle,2*load,5*air,-3*transfer);
  body.chest(4*load-5*air+12*settle-4*recoil,-8*air,4*transfer);
  body.head(4*rise*(1-ease(t,contact+6,end))+3*recoil);
  body.arm(true,-6+15*air-14*settle,7+16*transfer,-14-26*air-9*recoil);
  body.arm(false,-9-29*air+10*settle,9+12*transfer,-16-19*air-14*recoil);
  body.foot(x,p.height*air,z,8*air);
}

function punch(p,t,body){
  const {peak,end}=p;
  const prep=pulse(t,0,peak-5,peak);
  const action=pulse(t,peak-6,peak,end-4);
  const follow=pulse(t,peak-3,peak+2,end);
  const hook=p.id==='hook',rising=p.id==='uppercut';
  body.pelvis(-.025*prep+.035*action,-.025-(rising?.065:.022)*prep,
    -.027*prep+.065*action,2*prep,10*prep-12*action,2*action);
  body.chest(3+5*prep+(rising?-7:6)*follow,12*prep-(hook?27:16)*follow,-4*follow);
  body.head(2+2*prep);
  // Describe the wrist arc relative to the chest so guards fit both A-pose and straight-arm rigs.
  const arc=hook?pulse(t,peak-7,peak-3,peak+1):0;
  body.wrist(true,-.08+.32*arc-(hook?.24:.03)*action,
    -.18-(rising?.42:.09)*prep+(rising?.48:.17)*action,
    .39-.17*prep+(hook?.32:rising?.23:.57)*action);
  body.wrist(false,-.12+.03*follow,-.12+.06*follow,.36-.07*follow);
  body.foot(0,0,0,0);
}

function kick(p,t,body){
  const {peak,end}=p;
  const lift=ease(t,5,peak-6)*(1-ease(t,peak+9,end-3));
  const extend=pulse(t,peak-7,peak,peak+10);
  const shift=ease(t,0,peak-7)*(1-ease(t,peak+9,end));
  const side=p.id==='side-kick',arc=p.id==='arc-kick';
  body.pelvis(-.095*shift,-.025-.023*pulse(t,0,6,peak)-.036*pulse(t,peak+8,end-7,end),
    -.024*extend,0,7*extend,-4*shift);
  body.chest(-3*lift-10*extend,(arc?19:side?15:8)*extend,7*shift+(side?10:1)*extend);
  body.head(4*extend);
  body.arm(true,-25+27*extend,14+20*shift,-53+24*extend);
  body.arm(false,-30-14*lift,10+16*shift,-60-17*lift);
  const sweep=arc?.36*pulse(t,peak-2,peak+4,peak+12):0;
  body.foot(.035*lift+(side?.72:.03)*extend+sweep,
    .29*lift+(side?.27:arc?.47:.24)*extend,
    .10*lift+(side?.22:arc?.62:.75)*extend,12*extend);
}

// Bake in the figure's own coordinate system so the same clip fits each skeleton
// and can be staged with any scene transform. The live rig is restored even on failure.
export function bakeMotion(figure,preset){
  const original=figure.snapshot(),active=preset.side,support=active==='L'?'R':'L';
  const sign=active==='L'?1:-1,rad=MathUtils.degToRad;
  const bones=figure.map;
  function rotate(name,x=0,y=0,z=0){bones[name].rotation.set(rad(x),rad(y),rad(z));}
  try{
    figure.preset('standing');
    figure.group.position.set(0,0,0);figure.group.quaternion.identity();figure.group.scale.setScalar(1);
    figure.group.updateMatrixWorld(true);
    const anchors=Object.fromEntries([active,support].map(s=>[s,bones[s+'_ankle'].getWorldPosition(new Vector3())]));
    const leg=bones[support+'_knee'].position.length()+bones[support+'_ankle'].position.length();
    function placeFoot(side,x,y,z,pitch){
      const target=anchors[side].clone().addScaledVector(new Vector3(sign*x,y,z),leg);
      figure.solve(side+'_ankle',target);
      const ankle=bones[side+'_ankle'];
      // Cancel shin rotation to keep the planted shoe at its standing orientation.
      ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new Quaternion()).invert());
      ankle.rotateX(rad(pitch));
    }
    const body={
      pelvis(x,y,z,pitch,yaw,roll){
        bones.pelvis.position.copy(figure.rest.pelvis).addScaledVector(new Vector3(sign*x,y,z),leg);
        rotate('pelvis',pitch,sign*yaw,sign*roll);
      },
      chest(pitch,yaw,roll){
        rotate('spine1',pitch*.4,sign*yaw*.4,sign*roll*.4);
        rotate('spine3',pitch*.6,sign*yaw*.6,sign*roll*.6);
      },
      head(pitch){rotate('neck',pitch);},
      arm(acting,pitch,flare,elbow,yaw=0){
        const side=acting?active:support,s=side==='L'?1:-1;
        rotate(side+'_shoulder',pitch,s*yaw,s*flare);rotate(side+'_elbow',elbow);
      },
      wrist(acting,outward,y,z){
        const side=acting?active:support,chest=bones.spine3;
        const reach=bones[side+'_elbow'].position.length()+bones[side+'_wrist'].position.length();
        const target=chest.worldToLocal(bones[side+'_shoulder'].getWorldPosition(new Vector3()));
        target.addScaledVector(new Vector3((side==='L'?1:-1)*outward,y,z),reach);
        figure.solve(side+'_hand',chest.localToWorld(target));
      },
      foot(x,y,z,pitch){placeFoot(support,0,0,0,0);placeFoot(active,x,y,z,pitch);}
    };
    const animate=preset.category==='Heavy Stomp'?heavyStomp:preset.category==='Kicking'?kick:punch;
    const samples=[];
    const accents=new Set([preset.end,preset.peak,preset.lift,preset.apex,preset.drop,preset.contact+4]);
    for(let frame=0;frame<=preset.end;frame++){
      // Keep the contact and adjacent airborne frames exact at the export frame rate.
      const nearContact=preset.contact!==undefined && Math.abs(frame-preset.contact)<=2;
      if(frame%2 && !accents.has(frame) && !nearContact)continue;
      animate(preset,frame,body);figure.update();
      const asset=figure.snapshot();
      Object.assign(asset,{id:figure.sceneId,position:original.position,rotation:original.rotation,scale:original.scale});
      samples.push({frame,asset});
    }
    return samples;
  }finally{figure.restore(original);}
}
