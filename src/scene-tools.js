import {MathUtils, Quaternion, Vector3} from 'three';
import {limitBone} from './rig.js';
import {lensForFov,fovForLens} from './camera-frame.js';
import {bakeMotion,motionPresets} from './motion-presets.js';
import {limbGoal,solveLimbGoal} from './contact-target.js';
import {walkingFrames} from './walk.js';
import {jumpFrames} from './jump.js';
import {liquidLimits} from './liquid.js';
import {bakePerformance,performanceTracks,relaxBindArms} from './performance.js';

const id={type:'string',description:'Stable object ID from inspect_scene'};
const point={type:'array',items:{type:'number',minimum:-100,maximum:100},minItems:3,maxItems:3};
const locationMarker={type:'string',description:'Named waypoint on the active location. Places the asset origin at its world XYZ. Supply instead of position.'};
const heading={type:'number',minimum:-360,maximum:360,description:'Absolute Y rotation in degrees'};
const rounded=v=>v.toArray().map(n=>Number(n.toFixed(4)));
const angle={type:'number',minimum:-180,maximum:180};
const frame={type:'integer',minimum:0,maximum:Number.MAX_SAFE_INTEGER,description:'Zero-based timeline frame'};
const track={type:'string',description:'Track ID from inspect_timeline, e.g. asset:1, camera, or all for the whole scene'};
const jointProperties={joint:{type:'string'},pitch:angle,yaw:angle,roll:angle};
const depthMm={type:'number',minimum:-100000,maximum:100000,description:'Signed millimeters. Zero touches the marked surface. Positive goes into it, negative stays outside.'};
const limbProperties={limb:{type:'string',description:'IK limb name, or L_toe/R_toe for shoe tip and L_palm/R_palm for hand contact.'},
  target:{...point,description:'Absolute world meters. Supply either target or marker.'},marker:{type:'string',description:'Named reference marker at the current playhead.'},depthMm};
const timedPose={
  type:'object',additionalProperties:false,required:['offsetFrame'],
  properties:{
    offsetFrame:{...frame,description:'Frame offset from the playhead. Start at 0 and increase strictly.'},
    position:{...point,description:'Optional absolute mannequin position in world meters'},
    locationMarker,
    heading,
    joints:{type:'array',minItems:1,maxItems:64,description:'Local rotations in absolute degrees. Omitted axes carry forward.',
      items:{type:'object',properties:jointProperties,required:['joint'],additionalProperties:false}},
    limbs:{type:'array',minItems:1,maxItems:4,description:'Hand or ankle IK targets in world meters, applied after joint rotations.',
      items:{type:'object',properties:limbProperties,required:['limb'],additionalProperties:false}}
  }
};
const performance={type:'array',minItems:1,maxItems:64,description:'Independent acting beats for ANY movement. Layer small local joint angles (degrees) onto the underlying pose. Each joint eases between its own cues, holds the last offset, and returns to its base with zero angles. These beats never stop travel.',
  items:{type:'object',required:['offsetFrame','joints'],additionalProperties:false,
    properties:{offsetFrame:frame,joints:{...timedPose.properties.joints,description:'Offsets in local pitch, yaw and roll degrees. Omitted axes retain the previous offset.'}}}};
const jointAngles=bone=>['x','y','z'].map(axis=>Number(MathUtils.radToDeg(bone.rotation[axis]).toFixed(1)));
function rotateBone(bone,{pitch,yaw,roll}){
  for(const [axis,value] of [['x',pitch],['y',yaw],['z',roll]])if(value!==undefined)bone.rotation[axis]=MathUtils.degToRad(value);
  limitBone(bone);
}
function solvePins(item,skip){
  for(const [name,target] of Object.entries(item.pins??{}))if(name!==skip)item.solve(name,target);
}

function validate(value,schema,name){
  if(schema.type==='object'){
    if(!value || typeof value!=='object' || Array.isArray(value))throw Error('Expected arguments for '+name);
    for(const key of schema.required)if(!Object.hasOwn(value,key))throw Error('Missing '+key);
    for(const [key,v] of Object.entries(value)){
      if(!Object.hasOwn(schema.properties,key))throw Error('Unknown argument '+key);
      validate(v,schema.properties[key],key);
    }
  }else if(schema.type==='array'){
    if(!Array.isArray(value) || value.length<schema.minItems || value.length>schema.maxItems)
      throw Error(name+' requires '+schema.minItems+' to '+schema.maxItems+' entries.');
    for(const v of value)validate(v,schema.items,name);
  }else if(schema.type==='number' || schema.type==='integer'){
    if(schema.type==='integer' && !Number.isSafeInteger(value))throw Error('Expected a whole frame for '+name);
    if(!Number.isFinite(value) || value<schema.minimum || value>schema.maximum)throw Error('Out of range: '+name);
  }else if(schema.type==='boolean'){
    if(typeof value!=='boolean')throw Error('Expected true or false for '+name);
  }else if(typeof value!=='string' || !value.trim())throw Error('Expected text for '+name);
}

export function createSceneTools(studio){
  const operations=new Map();
  function tool(name,description,properties,required,run){
    const parameters={type:'object',properties,required,additionalProperties:false};
    operations.set(name,{definition:{type:'function',function:{name,description,parameters}},run});
  }
  function asset(id){
    const item=studio.items().find(i=>String(i.sceneId)===id);
    if(!item)throw Error('Object '+id+' is unavailable. Inspect the scene again.');
    return item;
  }
  function placement({position,locationMarker}){
    if(locationMarker===undefined)return position;
    if(position!==undefined)throw Error('Choose position or locationMarker.');
    const mark=studio.surfaceMarks.resolve(locationMarker);
    if(mark.markerType!=='location')throw Error(mark.name+' is an asset marker. Choose a location marker for a waypoint.');
    return mark.position;
  }
  function describe(item){
    return {id:String(item.sceneId),kind:item.kind,position:rounded(item.group.position),
      heading:Number(MathUtils.radToDeg(item.group.rotation.y).toFixed(2)),visible:item.group.visible};
  }
  function ensureIdle(){if(studio.busy())throw Error('Finish playback, recording or the active drag before editing.');}
  function begin(){ensureIdle();studio.record();}
  function timelineEdit(name,description,properties,required,run){
    tool(name,description,properties,required,args=>{ensureIdle();return run(args);});
  }
  function validateRotation(figure,change){
    if(!figure.map || !Object.hasOwn(figure.map,change.joint))throw Error('Unknown joint '+change.joint+'. Use inspect_joints.');
    if(figure.map[change.joint].userData.rotationLocked)throw Error('This joint has no independent rotation.');
    if(change.pitch===undefined && change.yaw===undefined && change.roll===undefined)throw Error('Supply an angle for '+change.joint+'.');
  }
  const cameraState=()=>({position:rounded(studio.camera.position),target:rounded(studio.orbit.target),
    lensMm:Number(lensForFov(studio.camera.fov).toFixed(2))});
  tool('inspect_scene','Read live objects, selection, location and shot camera. World coordinates are meters, Y up.',{},[],()=>({
    location:studio.location(),selected:studio.active()?String(studio.active().sceneId):null,
    objects:studio.items().map(describe),camera:cameraState(),referenceMarkers:studio.surfaceMarks?.names('asset')??[],
    locationMarkers:studio.surfaceMarks?.names('location')??[],liquidEffects:studio.liquidEffects?.list()??[]
  }));
  const liquidNumbers=Object.fromEntries(Object.entries(liquidLimits).map(([key,[minimum,maximum]])=>
    [key,{type:key==='repeats'?'integer':'number',minimum,maximum}]));
  const effectId={type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER};
  timelineEdit('set_liquid_effect','Create or edit a reusable liquid emitter in the active location. All times are timeline seconds. Start defaults to playhead. Duration is flow time per pulse; repeats and interval allow pump strokes. Speed is m/s, pitch is elevation degrees, yaw turns from +Z toward +X, spread is cone half-angle. Rate is drops/s, size is radius in meters. Thickness 0–1 slows puddle spreading. floorY is the horizontal receiving plane in world meters. The source follows its asset or joint at emission time. Inspect scene for effect IDs.',
    {effectId,name:{type:'string'},source:{type:'string',description:'Asset ID, or world for a fixed source.'},
      joint:{type:'string',description:'Bone name on source asset.'},origin:{...point,description:'XYZ offset in attachment space, or world XYZ for a fixed source.'},
      marker:{type:'string',description:'Initialize nozzle at a named surface marker, following its owner. Use instead of origin.'},
      surfaceMarker:{type:'string',description:'For a surface spill, start at this named reference marker and spread only along its connected mesh. Duration is spread time. Omit nozzle settings.'},
      surfaceRadius:{type:'number',minimum:.001,maximum:10,description:'Maximum spread distance along the marked surface in meters; defaults to 0.3.'},
      color:{type:'string',description:'RGB hex color such as #63afcc'},pool:{type:'boolean'},...liquidNumbers},
    [],({effectId,marker,...settings})=>{
      if(settings.surfaceMarker && (marker || settings.origin || settings.source || settings.joint))
        throw Error('Choose a surface spill marker or a droplet source.');
      if(marker){
        if(settings.origin)throw Error('Choose marker or origin.');
        Object.assign(settings,{surfaceAnchor:null},studio.liquidEffects.markerNozzle(marker,settings.joint,settings.source));
      }else if(settings.source==='world'){settings.source='';settings.joint='';}
      else if(settings.source && !settings.joint)settings.joint='';
      return studio.liquidEffects.save(settings,effectId);
    });
  timelineEdit('remove_liquid_effect','Remove a liquid effect in the current location by ID.',
    {effectId},['effectId'],({effectId})=>studio.liquidEffects.remove(effectId));
  tool('inspect_marker','Resolve a named surface marker at the current playhead. Returns the owning asset, world position in meters, unit normal toward the clicked side, and offset target.',{name:{type:'string'},depthMm},['name'],({name,depthMm})=>studio.surfaceMarks.resolve(name,depthMm));
  tool('inspect_viewport','Get a fresh JPEG of the active 3D view, or request shot to see the cropped shot-camera composition. Use for visual questions such as framing, overlap or contact, or to verify a visual edit.',{
    view:{type:'string',enum:['current','shot'],description:'Defaults to current. Use shot for the camera output.'}
  },[],({view='current'})=>{
    if(view!=='current' && view!=='shot')throw Error('Choose current or shot.');
    ensureIdle();return studio.captureViewport(view);
  });
  tool('recall_chat','Read up to four earlier exchanges from this chat, newest first. Optionally search user directions and replies by text. Use nextBeforeExchange to page back.',{
    query:{type:'string'},beforeExchange:{type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER}
  },[],({query='',beforeExchange},history)=>{
    const exchanges=[],term=query.toLowerCase();
    for(let n=Math.min(history.length/2,(beforeExchange??Infinity)-1);n>=1;n--){
      const user=history[2*n-2].content,assistant=history[2*n-1].content;
      if(!user.toLowerCase().includes(term) && !assistant.toLowerCase().includes(term))continue;
      if(exchanges.length===4)return {exchanges,nextBeforeExchange:exchanges.at(-1).number};
      exchanges.push({number:n,user,assistant});
    }
    return {exchanges,nextBeforeExchange:null};
  });
  tool('list_library','List built-in assets, locations, static poses and animation presets. Animation IDs are for insert_animation.',{},[],()=>({
    assets:Object.fromEntries(studio.assetNames),locations:[...studio.locations.keys()],presets:Object.fromEntries(studio.presetNames),
    animations:motionPresets.map(({id,label,category,end})=>({id,label,category,durationFrames:end+1}))
  }));
  tool('inspect_timeline','Read FPS, playhead, tracks, keyframes and [in,out) work area. Continue with nextFromFrame for more keys.',
    {fromFrame:frame},[],({fromFrame})=>studio.timeline.inspect(fromFrame));
  timelineEdit('seek_timeline','Move the playhead and evaluate the scene at frame. Seek before posing or framing a new key.',
    {frame},['frame'],args=>studio.timeline.seekFrame(args.frame));
  timelineEdit('insert_animation','Insert a library animation at the playhead on a mannequin. Its keys become editable. Sets the work area to the new clip, shifting overlapping keys on that actor as needed.',
    {id,preset:{type:'string'},performance},['id','preset'],({id,preset,performance:cues})=>{
      const figure=asset(id),motion=motionPresets.find(p=>p.id===preset);
      if(!figure.chains || !figure.preset)throw Error('Select a mannequin to animate.');
      if(!motion)throw Error('Unknown animation preset. Get animation IDs from list_library.');
      if(cues){
        const acting=performanceTracks(figure,cues,motion.end);
        const original=figure.snapshot();
        let samples;
        try{
          samples=bakePerformance(figure,bakeMotion(figure,motion),acting,()=>solvePins(figure));
        }finally{figure.restore(original);}
        return studio.timeline.insertSamples(figure,samples,motion.label);
      }
      return studio.timeline.insertMotion(figure,motion);
    });
  timelineEdit('create_animation','Choreograph a mannequin from the scene direction. Put blocking and contacts in poses. Put expressive changes in performance so their timing is independent. The resulting keys are editable in one undo step.',
    {id,movement:{type:'string',enum:['walk','jump','authored'],description:'Walk supplies footsteps along waypoints. Jump supplies a two-foot takeoff, arc and landing from first to last waypoint (or in place). Authored supports any other action with custom blocking and poses.'},
      gait:{type:'object',required:[],additionalProperties:false,properties:{
        strideScale:{type:'number',minimum:.6,maximum:1.25,description:'Step length relative to ordinary walking.'},
        armSwing:{type:'number',minimum:0,maximum:1.6,description:'Natural arm swing amplitude before performance offsets.'},
        leadFoot:{type:'string',enum:['L','R']}}},
      jumpHeight:{type:'number',minimum:.03,maximum:.75,description:'Jump apex above the higher endpoint in meters. Defaults to 0.22.'},
      poses:{type:'array',items:timedPose,minItems:2,maxItems:64},performance},['id','poses'],({id,poses,movement='walk',gait,jumpHeight,performance:cues=[]})=>{
      const figure=asset(id);
      if(!figure.chains || !figure.preset)throw Error('Choose a mannequin to animate.');
      if(!['walk','authored','jump'].includes(movement))throw Error('Choose walk, jump or authored movement.');
      if(gait && movement!=='walk')throw Error('Gait controls apply to a walk.');
      if(gait?.leadFoot && !['L','R'].includes(gait.leadFoot))throw Error('Choose lead foot L or R.');
      if(jumpHeight!==undefined && movement!=='jump')throw Error('Jump height applies to a jump.');
      let previous=-1;
      const goals=new Map(),positions=new Map();
      for(const pose of poses){
        if((previous===-1 && pose.offsetFrame!==0) || pose.offsetFrame<=previous)
          throw Error('Pose offsets must start at zero and increase strictly.');
        previous=pose.offsetFrame;
        positions.set(pose,placement(pose));
        for(const change of pose.joints??[])validateRotation(figure,change);
        for(const change of pose.limbs??[])goals.set(change,limbGoal(figure,change,studio.surfaceMarks));
      }
      const original=figure.snapshot(),contacts=[];
      let samples=[];
      const acting=performanceTracks(figure,cues,previous);
      const motion=movement==='jump'?jumpFrames(figure,poses,positions,jumpHeight??.22):
        movement==='walk'?walkingFrames(figure,poses,positions,gait):new Map();
      const beats=new Map(poses.map(p=>[p.offsetFrame,p]));
      const frames=[...new Set([...beats.keys(),...motion.keys()])].sort((a,b)=>a-b);
      const authored=new Map();
      let lastBeat=0;
      function recordContacts(frame){
        for(const change of beats.get(frame)?.limbs??[]){
          if(!change.marker)continue;
          const {position,goal}=goals.get(change);
          contacts.push({offsetFrame:frame,marker:change.marker,limb:change.limb,
            errorMm:Number((1000*position(new Vector3()).distanceTo(goal)).toFixed(2))});
        }
      }
      try{
        if(cues.length && !motion.size)relaxBindArms(figure);
        for(const frame of frames){
          const pose=beats.get(frame)??{},move=motion.get(frame);
          if(move){
            move(frame);
            for(const [name,q] of authored)figure.map[name].quaternion.copy(q);
          }
          const position=positions.get(pose);
          if(position)figure.group.position.fromArray(position);
          if(pose.heading!==undefined && !move)figure.group.rotation.y=MathUtils.degToRad(pose.heading);
          for(const change of pose.joints??[])rotateBone(figure.map[change.joint],change);
          for(const change of pose.limbs??[])solveLimbGoal(figure,goals.get(change));
          if(move || position || pose.heading!==undefined || pose.joints || pose.limbs){
            solvePins(figure);
            figure.update();
          }
          const sample={frame,asset:{...figure.snapshot(),id:figure.sceneId}};
          samples.push(sample);
          if(beats.has(frame) && motion.size){
            const changed=new Set([...(pose.joints??[]).map(c=>c.joint),
              ...(pose.limbs??[]).flatMap(c=>figure.chains[goals.get(c).chain])]);
            // Intermediate gait keys must not delay an authored gesture until its last frame.
            for(const name of changed){
              authored.set(name,figure.map[name].quaternion.clone());
              const from=samples[lastBeat],to=sample.asset.bones[name].q;
              for(let i=lastBeat+1;i<samples.length-1;i++){
                const mid=samples[i],t=(mid.frame-from.frame)/(frame-from.frame);
                Quaternion.slerpFlat(mid.asset.bones[name].q,0,from.asset.bones[name].q,0,to,0,t);
              }
            }
            lastBeat=samples.length-1;
          }
          if(!cues.length)recordContacts(frame);
        }
        if(cues.length)samples=bakePerformance(figure,samples,acting,frame=>{
          for(const change of beats.get(frame)?.limbs??[])solveLimbGoal(figure,goals.get(change));
          solvePins(figure);
          recordContacts(frame);
        });
      }finally{figure.restore(original);}
      const result=studio.timeline.insertSamples(figure,samples,'Custom animation');
      return contacts.length?{...result,contacts}:result;
    });
  timelineEdit('set_keyframe','Capture the current staged state at the playhead on the given track. Replaces an existing key on that track.',
    {track},['track'],args=>studio.timeline.setKey(args.track));
  timelineEdit('move_keyframe','Retime one existing key on the named track within the sequence. Destination must be free on that track.',
    {track,fromFrame:frame,toFrame:frame},['track','fromFrame','toFrame'],args=>studio.timeline.moveKey(args.track,args.fromFrame,args.toFrame));
  timelineEdit('delete_keyframe','Delete a key from the specified track. Track all removes every key at that frame.',
    {track,frame},['track','frame'],args=>studio.timeline.deleteKey(args.track,args.frame));
  timelineEdit('set_work_area','Set the preview and export interval, inclusive inFrame and exclusive outFrame. Extends sequence duration when needed, preserving key times.',
    {inFrame:frame,outFrame:frame},['inFrame','outFrame'],args=>studio.timeline.setWorkArea(args.inFrame,args.outFrame));
  tool('inspect_joints','Read world joint positions and available IK limbs for a character.',{id},['id'],({id})=>{
    const item=asset(id);
    if(!item.bones)throw Error('Object has no joints.');
    return {joints:Object.fromEntries((item.poseBones??item.bones).map(b=>[b.name,{position:rounded(b.getWorldPosition(new Vector3())),degrees:jointAngles(b)}])),
      limbs:Object.keys(item.chains??{}),contactPoints:item.preset?['L_palm','R_palm','L_toe','R_toe']:[]};
  });
  tool('add_asset','Add a library asset at an optional position, otherwise in a free spot. Returns its ID.',
    {kind:{type:'string'},position:point},['kind'],({kind,position})=>{
      if(!studio.assetNames.has(kind))throw Error('Unknown asset kind. Use list_library.');
      begin();
      const item=studio.addAsset(kind);
      if(position)item.group.position.fromArray(position);
      studio.edited(item);
      return describe(item);
    });
  tool('place_asset','Set absolute world position and/or heading. Keep existing height unless the user asks to lift or lower.',
    {id,position:point,locationMarker,heading},['id'],args=>{
      const {id,heading}=args,item=asset(id),position=placement(args);
      if(!position && heading===undefined)throw Error('Supply position, locationMarker or heading.');
      begin();
      if(position)item.group.position.fromArray(position);
      if(heading!==undefined)item.group.rotation.y=MathUtils.degToRad(heading);
      solvePins(item);
      studio.edited(item);
      return describe(item);
    });
  tool('apply_pose','Apply a mannequin pose preset from list_library.',{id,preset:{type:'string'}},['id','preset'],({id,preset})=>{
    const item=asset(id);
    if(!item.chains || !studio.presetNames.has(preset) || (preset==='kick' && !item.female))throw Error('Preset unavailable for this asset.');
    begin();item.preset(preset);studio.edited(item);
    return {...describe(item),preset};
  });
  tool('stage_figure','Set static blocking for one mannequin in a single undo step. Optionally apply a preset first, then world placement, local joint angles, and hand or foot targets. Returns achieved contact positions and error in mm.',
    {id,preset:{type:'string'},position:point,locationMarker,heading,joints:timedPose.properties.joints,limbs:timedPose.properties.limbs},['id'],args=>{
      const {id,preset,heading,joints=[],limbs=[]}=args,item=asset(id);
      if(!item.preset || !item.chains)throw Error('Choose a mannequin for static blocking.');
      const position=placement(args);
      if(!preset && !position && heading===undefined && !joints.length && !limbs.length)throw Error('Supply a placement or pose change.');
      if(preset && (!studio.presetNames.has(preset) || (preset==='kick' && !item.female)))throw Error('Preset unavailable for this asset.');
      for(const change of joints)validateRotation(item,change);
      const goals=limbs.map(change=>limbGoal(item,change,studio.surfaceMarks));
      begin();
      if(preset)item.preset(preset);
      if(position)item.group.position.fromArray(position);
      if(heading!==undefined)item.group.rotation.y=MathUtils.degToRad(heading);
      for(const change of joints)rotateBone(item.map[change.joint],change);
      for(const goal of goals)solveLimbGoal(item,goal);
      for(const [chain,target] of Object.entries(item.pins??{})){
        if(!goals.some(goal=>goal.chain===chain))item.solve(chain,target);
      }
      studio.edited(item);
      const contacts=goals.map((goal,i)=>{
        const actual=goal.position(new Vector3());
        return {limb:limbs[i].limb,position:rounded(actual),errorMm:Number((1000*actual.distanceTo(goal.goal)).toFixed(2))};
      });
      return {...describe(item),contacts};
    });
  tool('place_limb','Aim a limb or contact point at world coordinates or a named marker. Returns the actual reachable position and error in mm.',
    {id,...limbProperties},['id','limb'],({id,...change})=>{
      const item=asset(id);
      const goal=limbGoal(item,change,studio.surfaceMarks);
      begin();solveLimbGoal(item,goal);
      solvePins(item,goal.chain);
      studio.edited(item);
      const actual=goal.position(new Vector3());
      return {id,limb:change.limb,position:rounded(actual),errorMm:Number((1000*actual.distanceTo(goal.goal)).toFixed(2))};
    });
  tool('rotate_joint','Set local pitch (X), yaw (Y) or roll (Z) in degrees for a named joint. The rig enforces its normal limits.',
    {id,joint:{type:'string'},pitch:angle,yaw:angle,roll:angle},['id','joint'],({id,joint,pitch,yaw,roll})=>{
      const item=asset(id);
      validateRotation(item,{joint,pitch,yaw,roll});
      const bone=item.map[joint];
      begin();
    rotateBone(bone,{pitch,yaw,roll});solvePins(item);studio.edited(item);
      return {id,joint,degrees:jointAngles(bone)};
    });
  tool('set_location','Switch to a built-in location.',{location:{type:'string'}},['location'],({location})=>{
    if(!studio.locations.has(location))throw Error('Location unavailable. Use list_library.');
    begin();studio.setLocation(location);return {location};
  });
  tool('frame_shot','Place the shot camera, aim at a world point and enter Camera view.',
    {position:point,target:point,lensMm:{type:'number',minimum:1,maximum:1000}},['position','target'],({position,target,lensMm})=>{
      if(new Vector3().fromArray(position).distanceTo(new Vector3().fromArray(target))<.01)throw Error('Place the camera away from the target.');
      begin();studio.camera.position.fromArray(position);studio.orbit.target.fromArray(target);
      if(lensMm!==undefined)studio.camera.fov=fovForLens(lensMm);
      studio.camera.updateProjectionMatrix();studio.orbit.update();studio.showShot();
      return cameraState();
    });
  return {
    definitions:[...operations.values()].map(op=>op.definition),
    execute(name,args,history=[]){
      const op=operations.get(name);
      if(!op)throw Error('Unknown studio tool.');
      validate(args,op.definition.function.parameters,name);
      return op.run(args,history);
    }
  };
}
