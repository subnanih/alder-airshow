"use strict";
const ValleyTerrain = (() => {
  const {cells,stride,spacing,extent}=AlderValley;
  const block=16,side=block+1,vertices=side*side;
  let mesh;
  function geometry(){
    if(mesh)return mesh;
    const pos=[],tiles=[],elevation=AlderValley.samples();
    for(let j=0;j<cells;j+=block)for(let i=0;i<cells;i+=block){
      let top=0;
      for(let b=0;b<=block;b++)for(let a=0;a<=block;a++)top=Math.max(top,elevation[(j+b)*stride+i+a]);
      if(top===0)continue;
      tiles.push({offset:pos.length/3,x:(i+block/2)*spacing-extent,z:(j+block/2)*spacing-extent,y:top*.5,
        radius:Math.hypot(block*spacing*.71,top*.5)});
      for(let b=0;b<=block;b++)for(let a=0;a<=block;a++)pos.push((i+a)*spacing-extent,elevation[(j+b)*stride+i+a],(j+b)*spacing-extent);
    }
    const indices=new Uint16Array(block*block*6);let n=0;
    for(let j=0;j<block;j++)for(let i=0;i<block;i++){const k=j*side+i;indices.set([k,k+side,k+1,k+1,k+side,k+side+1],n);n+=6;}
    return mesh={pos:new Float32Array(pos),tiles,indices};
  }
  function visible(c,tiles){
    const visible=[],left=-c.cx/c.f,right=(c.w-c.cx)/c.f,bottom=(c.cy-c.h)/c.f,top=c.cy/c.f;
    const limits=[Math.hypot(1,left),Math.hypot(1,right),Math.hypot(1,bottom),Math.hypot(1,top)];
    for(const t of tiles){
      const x=t.x-c.eye[0],y=t.y-c.eye[1],z=t.z-c.eye[2],r=t.radius;
      const d=x*c.forward[0]+y*c.forward[1]+z*c.forward[2];
      if(d+r<1)continue;
      const a=x*c.right[0]+y*c.right[1]+z*c.right[2],b=x*c.up[0]+y*c.up[1]+z*c.up[2];
      if(a-d*left < -r*limits[0]||d*right-a < -r*limits[1]||b-d*bottom < -r*limits[2]||d*top-b < -r*limits[3])continue;
      visible.push(t);
    }
    return visible;
  }
  function makeGL(gl,image){
    const m=geometry();
    const vert=`attribute vec3 pos;uniform vec3 eye,r,u,v;uniform vec2 focal,center;
      varying vec2 uv;varying float dist,height;
      void main(){vec3 p=pos-eye;float d=dot(p,v);
        gl_Position=vec4(dot(p,r)*focal.x+center.x*d,dot(p,u)*focal.y+center.y*d,(1.00010*d-2.0001),d);
        uv=pos.xz/16384.+.5;height=pos.y;dist=length(p);}`;
    const frag=`precision highp float;uniform sampler2D albedo;varying vec2 uv;varying float dist,height;
      void main(){if(height<.07)discard;vec3 tex=texture2D(albedo,uv).rgb;
        gl_FragColor=vec4(mix(vec3(.72,.78,.80),tex,exp(-dist/14000.)),1.);}`;
    const prog=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(prog,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
    const attr=gl.getAttribLocation(prog,"pos"),loc={};
    for(const name of ["eye","r","u","v","focal","center","albedo"])loc[name]=gl.getUniformLocation(prog,name);
    const points=gl.createBuffer(),indices=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,points);gl.bufferData(gl.ARRAY_BUFFER,m.pos,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.indices,gl.STATIC_DRAW);
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    return c=>{
      gl.useProgram(prog);gl.uniform1i(loc.albedo,5);
      gl.uniform3fv(loc.eye,c.eye);gl.uniform3fv(loc.r,c.right);gl.uniform3fv(loc.u,c.up);gl.uniform3fv(loc.v,c.forward);
      gl.uniform2f(loc.focal,2*c.f/c.w,2*c.f/c.h);gl.uniform2f(loc.center,2*c.cx/c.w-1,1-2*c.cy/c.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
      gl.bindBuffer(gl.ARRAY_BUFFER,points);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.enableVertexAttribArray(attr);
      for(const t of visible(c,m.tiles)){gl.vertexAttribPointer(attr,3,gl.FLOAT,false,0,t.offset*12);gl.drawElements(gl.TRIANGLES,m.indices.length,gl.UNSIGNED_SHORT,0);}
      gl.disableVertexAttribArray(attr);gl.disable(gl.DEPTH_TEST);
    };
  }
  function makeCPU(image){
    const m=geometry(),texCanvas=document.createElement("canvas");
    texCanvas.width=image.width;texCanvas.height=image.height;
    const texG=texCanvas.getContext("2d",{willReadFrequently:true});texG.drawImage(image,0,0);
    const texture=new Uint32Array(texG.getImageData(0,0,image.width,image.height).data.buffer);
    const canvas=document.createElement("canvas"),g=canvas.getContext("2d");
    let frame,pixels,depth,W,H,f,cx,cy,budget=175000;
    const points=Array.from({length:vertices},()=>({a:0,b:0,d:0,u:0,v:0,x:0,y:0,q:0,uq:0,vq:0,h:0}));
    const mist=new Float32Array(16384);
    for(let i=0;i<mist.length;i++)mist[i]=Math.exp(-i/14000);
    function project(p){
      const q=1/p.d;p.x=cx+f*p.a*q;p.y=cy-f*p.b*q;p.q=q;p.uq=p.u*q;p.vq=p.v*q;return p;
    }
    function raster(A,B,C){
      // Walk spans between the three projected edges. Interpolate inverse depth and UV/depth in screen space.
      if(A.y>B.y){const t=A;A=B;B=t;}if(B.y>C.y){const t=B;B=C;C=t;}if(A.y>B.y){const t=A;A=B;B=t;}
      const height=C.y-A.y;if(height<.01||C.y<.5||A.y>H-.5)return;
      const along=(B.y-A.y)/height,dx=B.x-A.x-(C.x-A.x)*along;if(Math.abs(dx)<.01)return;
      const dq=(B.q-A.q-(C.q-A.q)*along)/dx,du=(B.uq-A.uq-(C.uq-A.uq)*along)/dx,dv=(B.vq-A.vq-(C.vq-A.vq)*along)/dx;
      const longStep=(C.x-A.x)/height,topStep=(B.x-A.x)/(B.y-A.y),bottomStep=(C.x-B.x)/(C.y-B.y);
      const end=Math.min(H,Math.ceil(C.y-.5)),width=textureWidth;
      for(let y=Math.max(0,Math.ceil(A.y-.5));y<end;y++){
        const offset=y+.5-A.y,t=offset/height,longX=A.x+offset*longStep;
        const shortX=y+.5<B.y?A.x+offset*topStep:B.x+(y+.5-B.y)*bottomStep;
        const start=Math.max(0,Math.ceil(Math.min(longX,shortX)-.5)),stop=Math.min(W,Math.ceil(Math.max(longX,shortX)-.5));
        if(stop<=start)continue;
        const left=start+.5-longX;
        let q=A.q+(C.q-A.q)*t+left*dq,u=A.uq+(C.uq-A.uq)*t+left*du,v=A.vq+(C.vq-A.vq)*t+left*dv;
        for(let x=start,k=y*W+x;x<stop;x++,k++,q+=dq,u+=du,v+=dv){
          if(q<=depth[k])continue;
          const dist=1/q,tx=Math.min(width-1.001,Math.max(0,u*dist-.5)),tz=Math.min(width-1.001,Math.max(0,v*dist-.5));
          const ix=tx|0,iz=tz|0,idx=iz*width+ix,color=texture[idx],air=mist[Math.min(16383,dist|0)];
          let sr=color&255,sg=(color>>>8)&255,sb=(color>>>16)&255;
          if(dist<f*8){
            const B=texture[idx+1],C=texture[idx+width],D=texture[idx+width+1],fx=tx-ix,fy=tz-iz;
            const wa=(1-fx)*(1-fy),wb=fx*(1-fy),wc=(1-fx)*fy,wd=fx*fy;
            sr=sr*wa+(B&255)*wb+(C&255)*wc+(D&255)*wd;
            sg=sg*wa+((B>>>8)&255)*wb+((C>>>8)&255)*wc+((D>>>8)&255)*wd;
            sb=sb*wa+((B>>>16)&255)*wb+((C>>>16)&255)*wc+((D>>>16)&255)*wd;
          }
          const r=184+(sr-184)*air,gr=199+(sg-199)*air,b=204+(sb-204)*air;
          pixels[k]=0xff000000|(b<<16)|(gr<<8)|r;depth[k]=q;
        }
      }
    }
    function triangle(A,B,C){
      if(A.h+B.h+C.h<.08||Math.max(A.d,B.d,C.d)<1)return;
      if(Math.min(A.d,B.d,C.d)>=1){raster(A,B,C);return;}
      const clipped=[];let a=C;
      for(const b of [A,B,C]){
        if((a.d>=1)!==(b.d>=1)){
          const t=(1-a.d)/(b.d-a.d);
          clipped.push(project({d:1,a:a.a+(b.a-a.a)*t,b:a.b+(b.b-a.b)*t,u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t}));
        }
        if(b.d>=1)clipped.push(b);a=b;
      }
      for(let i=2;i<clipped.length;i++)raster(clipped[0],clipped[i-1],clipped[i]);
    }
    const textureWidth=image.width,uvScale=textureWidth/(2*extent);
    return (dest,c)=>{
      const begin=performance.now();
      W=Math.min(890,Math.max(144,Math.round(Math.min(c.w,Math.sqrt(budget*c.w/c.h)))));H=Math.max(1,Math.round(W*c.h/c.w));
      if(canvas.width!==W||canvas.height!==H||!frame){
        canvas.width=W;canvas.height=H;frame=g.createImageData(W,H);pixels=new Uint32Array(frame.data.buffer);depth=new Float32Array(W*H);
      }else{pixels.fill(0);depth.fill(0);}
      f=c.f*W/c.w;cx=c.cx*W/c.w;cy=c.cy*H/c.h;
      for(const t of visible(c,m.tiles)){
        const step=2;
        for(let j=0;j<=block;j+=step)for(let i=0;i<=block;i+=step){
          const k=j*side+i,idx=(t.offset+k)*3,p=points[k],wx=m.pos[idx],wz=m.pos[idx+2],x=wx-c.eye[0],y=m.pos[idx+1]-c.eye[1],z=wz-c.eye[2];
          p.h=m.pos[idx+1];p.u=(wx+extent)*uvScale;p.v=(wz+extent)*uvScale;
          p.a=x*c.right[0]+y*c.right[1]+z*c.right[2];p.b=x*c.up[0]+y*c.up[1]+z*c.up[2];p.d=x*c.forward[0]+y*c.forward[1]+z*c.forward[2];
          if(p.d>=1)project(p);
        }
        for(let j=0;j<block;j+=step)for(let i=0;i<block;i+=step){
          const k=j*side+i,across=k+step,down=k+step*side;
          triangle(points[k],points[down],points[across]);triangle(points[across],points[down],points[down+step]);
        }
      }
      g.putImageData(frame,0,0);dest.drawImage(canvas,0,0,c.w,c.h);
      const elapsed=performance.now()-begin;
      if(elapsed>16||elapsed<7)budget=Math.max(60000,Math.min(260000,budget*(elapsed>16?.9:1.04)));
    };
  }
  return {makeGL,makeCPU};
})();
