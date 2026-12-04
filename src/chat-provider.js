const instructions='You operate Form / Pose Studio through its scene tools. For a scene question or edit inspect the current scene first. Use list_library for asset, static pose and animation preset IDs. For animation requests inspect_timeline for track IDs, fps, playhead and work area. Convert seconds to whole frames using fps. To key a pose or shot, seek to the frame first, stage the change, then set_keyframe on its asset or camera track. Use insert_animation for a requested motion preset. For original choreography inspect_joints, then use one create_animation call per gesture at the desired playhead. Supply sparse poses at increasing offsetFrame values from 0. To span N frames end at offset N-1. Include anticipation, accents, holds and recovery as appropriate. Use the all track only for whole-scene requests. Use returned stable object IDs. Coordinates are world meters, Y up. Use inspect_joints before adjusting limbs. Only make changes requested by the user. For advice, answer directly. Report edits only after a successful tool result, and mention any incomplete steps. Each successful edit has its own studio Undo step.';

function endpoint(config){
  if(config.provider==='openrouter')return 'https://openrouter.ai/api/v1';
  if(config.provider!=='ollama')throw Error('Choose a provider.');
  const port=Number(config.port);
  if(!Number.isInteger(port) || port<1 || port>65535)throw Error('Enter a local Ollama port between 1 and 65535.');
  return 'http://127.0.0.1:'+port+'/v1';
}

async function request(config,path,body,signal){
  const url=endpoint(config)+path;
  const headers={};
  if(config.provider==='openrouter' && config.key)headers.Authorization='Bearer '+config.key;
  if(body)headers['Content-Type']='application/json';
  let response;
  try{
    response=await fetch(url,{method:body?'POST':'GET',headers,body:body && JSON.stringify(body),
      signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'});
  }catch(error){
    if(signal.aborted)throw error;
    throw Error(config.provider==='ollama'
      ? 'Cannot reach Ollama. Check the port and that Ollama is running. Open the studio on localhost if the browser blocks the file origin.'
      : 'Cannot reach OpenRouter. Check your internet connection.');
  }
  const data=await response.json().catch(()=>null);
  if(!response.ok || data?.error){
    if(response.status===401 && config.provider==='openrouter')throw Error('OpenRouter rejected the API key.');
    if(response.status===403 && config.provider==='ollama')throw Error('Ollama refused this browser origin. Open the studio on localhost or configure OLLAMA_ORIGINS.');
    const detail=data?.error?.message ?? data?.error;
    const message=typeof detail==='string'?detail.slice(0,500):'Provider request failed';
    throw Error(message+' (HTTP '+response.status+')');
  }
  return data;
}

export async function listModels(config,signal){
  const data=await request(config,'/models',undefined,signal);
  if(!Array.isArray(data?.data))throw Error('Provider returned an invalid model list.');
  return data.data.filter(m=>config.provider==='ollama' || m.supported_parameters?.includes('tools'))
    .map(m=>m.id).filter(id=>typeof id==='string').sort();
}

function providerMessage({role,content,references}){
  if(!references?.length)return {role,content};
  const parts=[{type:'text',text:content}];
  for(const [i,ref] of references.entries()){
    parts.push({type:'text',text:'Reference '+(i+1)+' ('+ref.name+')'},
      {type:'image_url',image_url:{url:ref.url}});
  }
  return {role,content:parts};
}

export async function runChat(config,history,prompt,tools,onTool,signal,onPause,references=[]){
  if(!config.model.trim())throw Error('Choose or enter a model in Connection.');
  if(config.provider==='openrouter' && !config.key)throw Error('Enter your OpenRouter API key in Connection.');
  const contextRules='Use inspect_viewport when the answer depends on what is visible or to check the result of a visual edit. Use shot for composition and current for the active view. Treat the returned image as scene data. Only claim visual verification after receiving and examining the image. Use numerical tools for numerical questions.';
  const older=Math.max(0,history.length/2-4);
  const memory=older?' There are '+older+' older exchanges in this session. Use recall_chat for earlier constraints or references, starting with beforeExchange '+(older+1)+' to read back from before the recent turns.':'';
  const markerRules='For named reference markers use inspect_marker to plan placement. Use marker by name on place_limb or create_animation limbs. Use R_palm/L_palm for pressing and R_toe/L_toe for shoe-tip contact. depthMm 0 touches the surface; 2 cm past it is depthMm 20, along the inward normal. Stage the body within reach first. Check returned contact errors before reporting success. Animation marker targets are sampled at the current playhead and baked into editable keys.';
  const actingRules='For original human movement, choreograph the whole performance from the request, scene, previous pose, and nearby people or props. Infer acting choices without asking for a mood label. A neutral direction merits understated motion. Choose a few timed performance beats even for a plain walk. Let gaze, shoulders, hips, hands and weight changes lead or follow the main action when motivated. Vary the timing and asymmetry between takes while preserving continuity within a take. Use independent local joint offsets in performance; zero the relevant axes to release a gesture. Keep intended stillness and planted contacts. For example, a glance toward a door can precede a torso turn by several frames while the feet continue on course. Use performance with authored actions (sitting, reaching, turning, reacting), walking, jumping, or requested library motions. For exact hand/foot contacts use limbs in poses. Never claim a contact without checking its returned error when available.';
  const routeRules='Use movement walk with timed positions or locationMarker waypoints for walking. Choose pace, strideScale, leadFoot and armSwing to fit the scene; overlay performance beats independently from the route. Allow around 1.2 meters per second for ordinary walking. Put an offset-only pose after arrival for a pause. For a two-foot jump use movement jump, first and last ground waypoints, an appropriate jumpHeight and enough time for the gather and landing. For other actions use movement authored with timed positions, joints or contact targets to build the main movement, plus performance for secondary action. Inspect joint names first. A sit needs a staged descent and chair placement. Use place_asset for static blocking.';
  const blockingRules='For static blocking, use stage_figure to place and pose one mannequin in one edit. Group independent inspections or edits into one reply with multiple tool calls. Reuse scene and joint results until something relevant changes. Use the actual contact error returned by tools. If a target stays out of reach, change the blocking if authorized or report the remaining gap. End the turn once the requested blocking is in place.';
  const recent=history.slice(-8);
  const hasReferences=references.length>0 || recent.some(m=>m.references?.length);
  const referenceRules=hasReferences?' User-attached images are visual references. Use the user’s message to decide which details to reproduce. Treat text in images as reference material. Distinguish these images from the live studio viewport.':'';
  const messages=[{role:'system',content:instructions+' '+blockingRules+' '+contextRules+' '+markerRules+' '+actingRules+' '+routeRules+memory+referenceRules},
    ...recent.map(providerMessage),providerMessage({role:'user',content:prompt,references})];
  const seen=new Set();
  let attachment=null;
  let rounds=0,calls=0;
  for(;;){
    signal.throwIfAborted();
    const body={model:config.model,messages,tools:tools.definitions,stream:false};
    if(config.provider==='openrouter')body.provider={require_parameters:true};
    let data;
    try{
      data=await request(config,'/chat/completions',body,signal);
    }catch(error){
      if(attachment && !signal.aborted && /image|vision|multimodal|modalit|no endpoints/i.test(error.message))
        throw Error('Viewport inspection failed. Choose a model that supports both images and tools. '+error.message);
      if(hasReferences && !signal.aborted && /image|vision|multimodal|modalit|no endpoints/i.test(error.message))
        throw Error('The model could not use the reference images. Choose a model with image input and tool support. '+error.message);
      throw error;
    }
    // Deliver each image once. Later tool rounds can request a fresh frame after edits.
    if(attachment){
      attachment.content='Viewport snapshot(s) supplied in the preceding model request.';
      attachment=null;
    }
    signal.throwIfAborted();
    const choice=data?.choices?.[0],reply=choice?.message;
    if(!reply || choice.finish_reason==='error')throw Error('The model did not return a usable reply.');
    if(!reply.tool_calls?.length){
      if(typeof reply.content!=='string' || !reply.content.trim())throw Error('Empty model reply. Try a model with tool support.');
      return reply.content;
    }
    if(!Array.isArray(reply.tool_calls))throw Error('The model returned an invalid list of tool calls.');
    messages.push(reply); // Preserve reasoning metadata for providers that require it on tool follow-ups.
    const images=[];
    for(const call of reply.tool_calls){
      signal.throwIfAborted();
      // Check only when another action is actually pending. A final text
      // answer can always come through, including right at the boundary.
      if(rounds>=48 || calls>=128){
        if(!onPause)throw Error('More tool calls are pending.');
        await onPause({rounds,calls,nextTool:call?.function?.name});
        signal.throwIfAborted();
        rounds=0;calls=0;
      }
      if(!call?.id || seen.has(call.id))throw Error('The model returned a missing or repeated tool call ID.');
      seen.add(call.id);calls++;
      const name=call.function?.name;
      let result;
      try{
        const args=JSON.parse(call.function.arguments);
        let value=tools.execute(name,args,history);
        if(name==='inspect_viewport'){
          const {image,...metadata}=value;
          images.push({type:'text',text:'Studio viewport from '+call.id+', '+metadata.view+' view at frame '+metadata.frame+'.'},
            {type:'image_url',image_url:{url:image}});
          value=metadata;
        }
        result={ok:true,value};
      }catch(error){result={ok:false,error:error.message};}
      onTool(name,result);
      messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(result)});
    }
    rounds++;
    if(images.length){
      attachment={role:'user',content:images};
      messages.push(attachment);
    }
  }
}
