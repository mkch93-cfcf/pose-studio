import * as T from 'three';

const screenVertex = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';
const surfaceSampling = `
  #include <packing>
  uniform sampler2D surface;
  uniform mat4 inverseProjection;
  vec3 viewPoint(ivec2 p, vec4 depth){
    vec2 uv=(vec2(p)+.5)/vec2(textureSize(surface,0));
    vec4 point=inverseProjection*vec4(uv*2.-1.,unpackRGBToDepth(depth.rgb)*2.-1.,1.);
    return point.xyz/point.w;
  }
  // Store a seed pixel in two bytes per axis. Zero denotes no seed.
  ivec2 seedPixel(vec4 packedSeed){
    ivec4 b=ivec4(round(packedSeed*255.));
    return ivec2(b.x+256*b.y,b.z+256*b.w)-1;
  }`;

export function createEntryPatch(mask, surface, nearest) {
  return new T.ShaderMaterial({
    uniforms:{
      mask:{value:mask}, surface:{value:surface}, nearest:{value:nearest},
      inverseProjection:{value:new T.Matrix4()}, radius:{value:.012}, ink:{value:new T.Color()}
    },
    transparent:true, depthWrite:false, toneMapped:false, vertexShader:screenVertex,
    fragmentShader:`
      ${surfaceSampling}
      uniform sampler2D mask, nearest;
      uniform vec3 ink;
      uniform float radius;
      float slope(ivec2 p,ivec2 axis,float z){
        ivec2 last=textureSize(surface,0)-1;
        vec4 a=texelFetch(surface,clamp(p-axis,ivec2(0),last),0);
        vec4 b=texelFetch(surface,clamp(p+axis,ivec2(0),last),0);
        if(a.a<.5 && b.a<.5)return 0.;
        return min(a.a<.5?1.:abs(z-unpackRGBToDepth(a.rgb)),
                   b.a<.5?1.:abs(z-unpackRGBToDepth(b.rgb)));
      }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy);
        vec4 hit=texelFetch(mask,p,0), depth=texelFetch(surface,p,0);
        float surfaceZ=unpackRGBToDepth(hit.rgb);
        float strength=1.;
        if(hit.a<.5){
          ivec2 seed=seedPixel(texelFetch(nearest,p,0));
          if(depth.a<.5 || radius<=0. || seed.x<0)discard;
          float d=distance(viewPoint(p,depth),viewPoint(seed,texelFetch(surface,seed,0)));
          if(d>=radius)discard;
          strength=1.-smoothstep(0.,radius,d);
          float z=unpackRGBToDepth(depth.rgb);
          surfaceZ=z-.75*(slope(p,ivec2(1,0),z)+slope(p,ivec2(0,1),z));
        }
        gl_FragDepth=max(0.,surfaceZ-2./16777215.);
        gl_FragColor=vec4(ink,.82*strength);
        #include <colorspace_fragment>
      }`
  });
}

export function seedTarget() {
  return new T.WebGLRenderTarget(1,1,{
    depthBuffer:false, minFilter:T.NearestFilter, magFilter:T.NearestFilter
  });
}

export function createSurfaceCopy(triangle) {
  const scene=new T.Scene(), camera=new T.Camera();
  const material=new T.ShaderMaterial({
    uniforms:{source:{value:null}},depthTest:false,depthWrite:false,
    vertexShader:screenVertex,
    fragmentShader:'uniform sampler2D source; void main(){gl_FragColor=texelFetch(source,ivec2(gl_FragCoord.xy),0);}'
  });
  const quad=new T.Mesh(triangle,material);
  quad.frustumCulled=false;
  scene.add(quad);
  return (renderer,source,destination)=>{
    material.uniforms.source.value=source.texture;
    destination.setSize(source.width,source.height);
    renderer.setRenderTarget(destination);
    renderer.render(scene,camera);
    renderer.setRenderTarget(source);
  };
}

// Jump-flood the contact outline once per mask update. The final shader can
// then change the physical radius or color without rebuilding either mask.
export function createContactField(triangle) {
  const scene=new T.Scene(), camera=new T.Camera();
  const scratch=seedTarget();
  const uniforms={
    mask:{value:null}, surface:{value:null}, inverseProjection:{value:new T.Matrix4()},
    previous:{value:null}, stride:{value:0}
  };
  const material=new T.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false, vertexShader:screenVertex,
    fragmentShader:`
      ${surfaceSampling}
      uniform sampler2D mask,previous;
      uniform int stride;
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy), last=textureSize(mask,0)-1;
        gl_FragColor=vec4(0.);
        if(stride==0){
          if(texelFetch(mask,p,0).a<.5)return;
          for(int axis=0;axis<2;axis++){
            ivec2 stepDir=axis==0?ivec2(1,0):ivec2(0,1);
            if(min(texelFetch(mask,clamp(p+stepDir,ivec2(0),last),0).a,
                   texelFetch(mask,clamp(p-stepDir,ivec2(0),last),0).a)<.5){
              ivec2 n=p+1;
              gl_FragColor=vec4(n.x%256,n.x/256,n.y%256,n.y/256)/255.;
              return;
            }
          }
          return;
        }
        vec4 depth=texelFetch(surface,p,0);
        vec3 here=viewPoint(p,depth);
        float best=1.e30;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
          ivec2 q=p+ivec2(x,y)*stride;
          if(any(lessThan(q,ivec2(0))) || any(greaterThan(q,last)))continue;
          vec4 candidate=texelFetch(previous,q,0);
          ivec2 seed=seedPixel(candidate);
          if(seed.x<0)continue;
          vec3 delta=here-viewPoint(seed,texelFetch(surface,seed,0));
          if(depth.a<.5)delta=vec3(vec2(p-seed),0.);
          float d=dot(delta,delta);
          if(d<best){best=d;gl_FragColor=candidate;}
        }
      }`
  });
  const quad=new T.Mesh(triangle,material);
  quad.frustumCulled=false;
  scene.add(quad);
  return (renderer,mask,surface,inverseProjection,result)=>{
    const {width,height}=mask;
    scratch.setSize(width,height);
    result.setSize(width,height);
    uniforms.mask.value=mask.texture;
    uniforms.surface.value=surface;
    uniforms.inverseProjection.value.copy(inverseProjection);
    const steps=Math.ceil(Math.log2(Math.max(width,height)));
    let write=steps%2?scratch:result;
    uniforms.previous.value=null;
    for(let pass=0;pass<=steps;pass++){
      uniforms.stride.value=pass===0?0:2**(steps-pass);
      renderer.setRenderTarget(write);
      renderer.render(scene,camera);
      uniforms.previous.value=write.texture;
      write=write===result?scratch:result;
    }
  };
}
