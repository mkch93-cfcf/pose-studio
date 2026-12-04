import assert from 'node:assert/strict';
import {runChat,listModels} from '../src/chat-provider.js';
import {createSceneTools} from '../src/scene-tools.js';
import {Figure} from '../src/rig.js';
import {limbGoal} from '../src/contact-target.js';
import {readMarks} from '../src/surface-marks.js';
import {Group,PerspectiveCamera,Vector3} from 'three';

const objects=[];
let checkpoints=0,busy=false;
const studio={items:()=>objects,active:()=>objects[0],location:()=>'studio',locations:new Map([['studio',null]]),
  camera:new PerspectiveCamera(),orbit:{target:new Vector3()},assetNames:new Map([['chair','Chair']]),presetNames:new Map(),
  record(){checkpoints++;},busy:()=>busy,edited(){},
  addAsset(kind){const item={kind,sceneId:objects.length+1,group:new Group()};objects.push(item);return item;}};
const tools=createSceneTools(studio);
const catalog=tools.execute('list_library',{}).animations;
assert.equal(catalog.filter(p=>p.category==='Heavy Stomp').length,5);
assert.equal(catalog.find(p=>p.id==='high-stamp').durationFrames,63);
assert.throws(()=>tools.execute('seek_timeline',{frame:2.5}),/whole frame/);
assert.throws(()=>tools.execute('delete_keyframe',{track:'camera',frame:-1}),/Out of range/);
assert.throws(()=>tools.execute('set_keyframe',{}),/Missing track/);
assert.throws(()=>tools.execute('add_asset',{kind:'missing'}),/Unknown asset/);
assert.throws(()=>tools.execute('inspect_scene',{apiKey:'x'}),/Unknown argument/);
assert.throws(()=>tools.execute('place_asset',{id:'1',position:[NaN,0,0]}),/Out of range/);
assert.throws(()=>tools.execute('constructor',{}),/Unknown studio tool/);
busy=true;
assert.throws(()=>tools.execute('set_keyframe',{track:'camera'}),/Finish playback/);
assert.throws(()=>tools.execute('add_asset',{kind:'chair'}),/Finish playback/);
busy=false;
assert.equal(checkpoints,0);

// A whole sequence must be ready, and the live rig restored, before recording Undo.
const figure=new Figure('male',1);
figure.sceneId=7;
const initial=figure.snapshot();
const target=figure.map.L_wrist.getWorldPosition(new Vector3()).add(new Vector3(0,.1,.15)).toArray();
const beats=[{offsetFrame:0},{offsetFrame:12,joints:[{joint:'neck',yaw:20}],limbs:[{limb:'L_hand',target}]},
  {offsetFrame:24,joints:[{joint:'R_wrist',roll:15}]},{offsetFrame:29}];
let stagedEdits=0;
const staging=createSceneTools({...studio,items:()=>[figure],record(){stagedEdits++;},edited(actor){actor.update();}});
const blocking={id:'7',position:[1,0,0],joints:beats[1].joints,limbs:beats[1].limbs};
assert.throws(()=>staging.execute('stage_figure',{...blocking,limbs:[{limb:'missing',target}]}),/Unknown limb/);
assert.equal(stagedEdits,0);
assert.deepEqual(figure.snapshot(),initial);
const staged=staging.execute('stage_figure',blocking);
assert.equal(stagedEdits,1);
assert.ok(staged.contacts[0].errorMm<1);
assert.notDeepEqual(figure.snapshot().bones.neck,initial.bones.neck);
figure.restore(initial);
let commits=0;
const composer=createSceneTools({...studio,items:()=>[figure],timeline:{
  insertSamples(actor,samples){
    assert.equal(actor,figure);
    assert.deepEqual(figure.snapshot(),initial);
    commits++;
    return samples;
  }
}});
const compose=poses=>composer.execute('create_animation',{id:'7',poses});
assert.throws(()=>compose([...beats,{offsetFrame:30,joints:[{joint:'missing',pitch:10}]}]),/Unknown joint/);
assert.throws(()=>compose([beats[0],beats[0]]),/increase strictly/);
assert.throws(()=>compose([beats[0],{offsetFrame:5,position:[1,2]}]),/3 entries/);
assert.throws(()=>compose([beats[0],{offsetFrame:5,joints:[{joint:'neck'}]}]),/Supply an angle/);
assert.equal(commits,0);
assert.deepEqual(figure.snapshot(),initial);
const samples=compose(beats);
assert.equal(commits,1);
assert.deepEqual(samples.map(s=>s.frame),[0,12,24,29]);
assert.deepEqual(samples[0].asset,{...initial,id:7});
assert.notDeepEqual(samples[1].asset.bones.neck,samples[0].asset.bones.neck);
assert.notDeepEqual(samples[1].asset.bones.L_elbow,samples[0].asset.bones.L_elbow);
assert.deepEqual(samples[2].asset.bones.neck,samples[1].asset.bones.neck);
assert.deepEqual(samples[3].asset,samples[2].asset);

const waypoints={LocationA:[1,.1,2],LocationB:[2,.1,4]};
const routeTools=createSceneTools({...studio,items:()=>[figure],surfaceMarks:{
  names:type=>type==='location'?Object.keys(waypoints):['MarkA'],
  resolve(name){return {name,markerType:name==='MarkA'?'asset':'location',position:waypoints[name]};}
},timeline:{insertSamples(actor,samples){return samples;}}});
assert.deepEqual(routeTools.execute('inspect_scene',{}).locationMarkers,Object.keys(waypoints));
const route=poses=>routeTools.execute('create_animation',{id:'7',poses});
const walk=route([{offsetFrame:0,locationMarker:'LocationA'},{offsetFrame:70,position:[1.5,.1,3]},
  {offsetFrame:140,locationMarker:'LocationB'}]);
assert.deepEqual(walk.filter(key=>[0,70,140].includes(key.frame)).map(key=>key.asset.position),
  [waypoints.LocationA,[1.5,.1,3],waypoints.LocationB]);
assert.ok(walk.length>10);
const authored=routeTools.execute('create_animation',{id:'7',movement:'authored',
  poses:[{offsetFrame:0,locationMarker:'LocationA'},{offsetFrame:90,locationMarker:'LocationB'}]});
assert.deepEqual(authored.map(key=>key.frame),[0,90]);
assert.deepEqual(authored[1].asset.bones,initial.bones);
const held=route([{offsetFrame:0},{offsetFrame:20},{offsetFrame:60,position:[1,0,1]},{offsetFrame:80}]);
assert.deepEqual(held[0].asset,held.find(key=>key.frame===20).asset);
assert.deepEqual(held.at(-1).asset,held.at(-2).asset);
assert.deepEqual(held.map(k=>k.frame),[...new Set(held.map(k=>k.frame))].sort((a,b)=>a-b));
assert.throws(()=>route([{offsetFrame:0},{offsetFrame:1,locationMarker:'MarkA'}]),/asset marker/);
assert.throws(()=>route([{offsetFrame:0},{offsetFrame:1,position:[0,0,0],locationMarker:'LocationA'}]),/Choose position/);
assert.deepEqual(figure.snapshot(),initial);

// Acting uses a separate clock from blocking and can be layered on any action.
const perform=(movement,poses,performance,extra={})=>routeTools.execute('create_animation',
  {id:'7',movement,poses,performance,...extra});
const glance=[{offsetFrame:18,joints:[{joint:'head',yaw:22}]},{offsetFrame:40,joints:[{joint:'head',yaw:0}]}];
const travelPoses=[{offsetFrame:0,position:[1,0,0]},{offsetFrame:60,position:[1,0,2]}];
const directed=perform('walk',travelPoses,glance,{gait:{armSwing:.4,leadFoot:'R',strideScale:.8}});
const at=(keys,f)=>keys.find(k=>k.frame===f).asset;
assert.ok(at(directed,18).position[2]>.1 && at(directed,18).position[2]<1);
assert.ok(at(directed,18).bones.head.q[1]>.18);
assert.ok(Math.abs(at(directed,40).bones.head.q[1])<1e-7);
const inline=route([travelPoses[0],{offsetFrame:18,joints:[{joint:'head',yaw:22}]},travelPoses[1]]);
assert.ok(at(inline,18).position[2]>.1,'an in-route gesture does not park the walker');
const jump=perform('jump',travelPoses,glance,{jumpHeight:.22});
assert.ok(Math.max(...jump.map(k=>k.asset.position[1]))>.21);
assert.deepEqual(jump.at(-1).asset.position,[1,0,2]);
assert.ok(at(jump,18).bones.head.q[1]>.18);
const sit=perform('authored',[travelPoses[0],{offsetFrame:45,position:[1,-.32,0],
  joints:[{joint:'L_hip',pitch:-65},{joint:'R_hip',pitch:-65}]}],glance);
assert.ok(at(sit,18).position[1]<-.1 && at(sit,18).bones.head.q[1]>.18);
assert.ok(at(sit,40).bones.L_hip.q[0]<-.35);
const idle=perform('authored',[{offsetFrame:0},{offsetFrame:50}],glance);
assert.deepEqual(at(idle,0).position,at(idle,40).position);
assert.ok(at(idle,18).bones.head.q[1]>.18);
const overlayPreset=routeTools.execute('insert_animation',{id:'7',preset:'high-stamp',performance:glance});
assert.ok(overlayPreset.length>20 && at(overlayPreset,18).bones.head.q[1]>.17);
assert.throws(()=>perform('authored',travelPoses,[{offsetFrame:61,joints:[{joint:'head',yaw:10}]}]),/within the clip/);
assert.throws(()=>routeTools.execute('create_animation',{id:'7',movement:'jump',
  poses:[travelPoses[0],{offsetFrame:10}]}),/at least .* frames/);
assert.deepEqual(figure.snapshot(),initial);

const savedMarker={target:'asset/2',mesh:0,face:0,weights:[.2,.3,.5],name:'MarkB',side:-1};
assert.deepEqual(readMarks([savedMarker]),[savedMarker]);
assert.throws(()=>readMarks([savedMarker,{...savedMarker,name:'markb'}]),/Invalid reference/);
assert.throws(()=>readMarks([{...savedMarker,side:0}]),/Invalid reference/);
const female=new Figure('female',0);female.sceneId=9;
const tip=limbGoal(female,{limb:'R_toe',target:[0,0,0]}).position(new Vector3());
const contact=tip.clone().add(new Vector3(0,.05,.05)),inward=new Vector3(0,0,1);
const markerStudio=createSceneTools({...studio,items:()=>[female],
  surfaceMarks:{resolve(name,depthMm=0){assert.equal(name,'MarkB');return {target:contact.clone().addScaledVector(inward,depthMm/1000).toArray()};}},
  timeline:{insertSamples(actor,samples){return {samples};}}
});
const kick=markerStudio.execute('create_animation',{id:'9',poses:[
  {offsetFrame:0},{offsetFrame:12,limbs:[{limb:'R_toe',marker:'MarkB'}]},
  {offsetFrame:20,limbs:[{limb:'R_toe',target:tip.toArray()}]},
  {offsetFrame:30,limbs:[{limb:'R_toe',marker:'MarkB',depthMm:20}]}
]});
assert.equal(kick.contacts.length,2);
assert.ok(kick.contacts.every(c=>c.errorMm<1));
for(const [i,depth] of [[1,0],[3,.02]]){
  female.restore(kick.samples[i].asset);
  const reached=limbGoal(female,{limb:'R_toe',target:[0,0,0]}).position(new Vector3());
  assert.ok(reached.distanceTo(contact.clone().addScaledVector(inward,depth))<.001);
}

const router={provider:'openrouter',key:'test-key',model:'test/model'};
const local={provider:'ollama',key:'must-stay-local-to-test',model:'local',port:11434};
const signal=new AbortController().signal, originalFetch=globalThis.fetch;
try{
  const history=Array.from({length:10},(_,i)=>[
    {role:'user',content:i===0?'Keep the chair by the window.':'Scene direction '+i},
    {role:'assistant',content:'Saved direction '+i}
  ]).flat();
  assert.equal(tools.execute('recall_chat',{query:'WINDOW'},history).exchanges[0].number,1);
  const page=tools.execute('recall_chat',{beforeExchange:7},history);
  assert.deepEqual(page.exchanges.map(e=>e.number),[6,5,4,3]);
  assert.deepEqual(tools.execute('recall_chat',{beforeExchange:page.nextBeforeExchange},history).exchanges.map(e=>e.number),[2,1]);
  const image='data:image/jpeg;base64,dGVzdA==';
  studio.captureViewport=view=>({view,frame:0,width:48,height:64,image});
  for(const config of [local,router]){
    const refs=[{name:'stance.png',url:image},{name:'framing.jpg',url:image+'B'}];
    const prior=[{role:'user',content:'Earlier reference',references:refs.slice(0,1)},{role:'assistant',content:'Understood.'}];
    globalThis.fetch=async(url,opts)=>{
      const {messages}=JSON.parse(opts.body);
      assert.deepEqual(messages[1].content[2],{type:'image_url',image_url:{url:image}});
      assert.ok(!('references' in messages[1]));
      const parts=messages.at(-1).content;
      assert.equal(parts[0].text,'Use both.');
      assert.deepEqual(parts.filter(p=>p.type==='image_url').map(p=>p.image_url.url),refs.map(r=>r.url));
      assert.match(parts[3].text,/Reference 2.*framing/);
      return Response.json({choices:[{message:{role:'assistant',content:'Compared.'}}]});
    };
    assert.equal(await runChat(config,prior,'Use both.',tools,()=>{},signal,undefined,refs),'Compared.');
    assert.ok(!JSON.stringify(tools.execute('recall_chat',{},prior)).includes(image));
    let round=0;
    const reply=message=>Response.json({choices:[{message:{role:'assistant',...message}}]});
    const call=(name,args)=>({id:name,type:'function',function:{name,arguments:JSON.stringify(args)}});
    globalThis.fetch=async(url,opts)=>{
      const messages=JSON.parse(opts.body).messages;
      if(++round===1){
        assert.ok(!opts.body.includes('by the window'));
        assert.equal(messages.length,10);
        assert.ok(!opts.body.includes(image));
        return reply({tool_calls:[call('inspect_viewport',{view:'shot'}),call('recall_chat',{query:'window'})]});
      }
      if(round===2){
        const [snap,recall,attachment]=messages.slice(-3);
        assert.equal(snap.tool_call_id,'inspect_viewport');
        assert.deepEqual(JSON.parse(snap.content).value,{view:'shot',frame:0,width:48,height:64});
        assert.match(recall.content,/by the window/);
        assert.equal(attachment.role,'user');
        assert.equal(attachment.content[1].image_url.url,image);
        return reply({tool_calls:[call('inspect_scene',{})]});
      }
      assert.ok(!opts.body.includes(image));
      return reply({content:'Reviewed.'});
    };
    assert.equal(await runChat(config,history,'Check the shot.',tools,(name,result)=>{
      assert.ok(!JSON.stringify(result).includes(image));
    },signal),'Reviewed.');
  }
  assert.equal(checkpoints,0);
  // A tool reply at the boundary can finish in text. Longer sequences
  // resume at the next call, even halfway through a provider batch.
  for(const [rounds,batchSize,expectedPauses] of [[25,3,0],[48,1,0],[49,1,1],[1,128,0],[1,129,1]]){
    let round=0,executed=0,pauses=0;
    globalThis.fetch=async(url,opts)=>{
      const messages=JSON.parse(opts.body).messages;
      assert.equal(messages.filter(m=>m.role==='tool').length,executed);
      const calls=Array.from({length:batchSize},(_,i)=>({id:'r'+round+'-'+i,type:'function',
        function:{name:'inspect_scene',arguments:'{}'}}));
      const message=round++<rounds?{tool_calls:calls}:{content:'Finished blocking.'};
      return Response.json({choices:[{message:{role:'assistant',...message}}]});
    };
    const answer=await runChat(router,[],'Arrange the scene.',tools,()=>executed++,signal,async progress=>{
      assert.equal(progress.nextTool,'inspect_scene');
      assert.equal(executed,progress.calls);
      pauses++;
    });
    assert.equal(answer,'Finished blocking.');
    assert.equal(pauses,expectedPauses);
    assert.equal(executed,rounds*batchSize);
  }
  globalThis.fetch=async(url,opts)=>{
    assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(opts.headers.Authorization,'Bearer test-key');
    assert.ok(!opts.body.includes(router.key));
    const body=JSON.parse(opts.body);
    const reply=body.messages.at(-1);
    if(reply.role==='user')return Response.json({choices:[{message:{role:'assistant',content:null,
      tool_calls:[{id:'call-1',type:'function',function:{name:'add_asset',arguments:'{"kind":"chair","position":[1,0,0]}'}}]}}]});
    assert.equal(reply.tool_call_id,'call-1');
    assert.deepEqual(JSON.parse(reply.content).value.position,[1,0,0]);
    return Response.json({choices:[{message:{role:'assistant',content:'Chair placed.'}}]});
  };
  assert.equal(await runChat(router,[],'Add a chair.',tools,()=>{},signal),'Chair placed.');
  assert.equal(checkpoints,1);
  assert.equal(tools.execute('inspect_scene',{}).objects[0].kind,'chair');
  globalThis.fetch=async(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:11434/v1/models');
    assert.ok(!('Authorization' in opts.headers));
    return Response.json({data:[{id:'local'}]});
  };
  assert.deepEqual(await listModels(local,signal),['local']);
  const controller=new AbortController();
  globalThis.fetch=async()=>{
    controller.abort();
    return Response.json({choices:[{message:{role:'assistant',tool_calls:[{id:'c',function:{name:'add_asset',arguments:'{"kind":"chair"}'}}]}}]});
  };
  await assert.rejects(runChat(local,[],'Add a chair.',tools,()=>{},controller.signal),{name:'AbortError'});
  assert.equal(checkpoints,1);
}finally{globalThis.fetch=originalFetch;}
console.log('Studio tool validation, undo checkpoints, provider round trip, key isolation and cancellation passed.');
