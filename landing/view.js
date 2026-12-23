"use strict";
const LandingView=(()=>{
  const {clamp,rad,runway}=LandingSim, tau=2*Math.PI;
  let seed=7125;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function bitmap(image,w,h){
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const g=c.getContext("2d",{willReadFrequently:true});g.drawImage(image,0,0,w,h);
    const data=g.getImageData(0,0,w,h).data;
    return {w,h,px:new Uint32Array(data.buffer)};
  }
  async function load(){
    const images={};
    await Promise.all(Object.entries({...LandingTextures,valley:AlderData.surface,valleyFloor:AlderData.floor}).map(([key,url])=>new Promise((resolve,reject)=>{
      const img=new Image();img.onload=()=>{images[key]=img;resolve();};img.onerror=()=>reject(Error("Could not decode "+key+" texture"));img.src=url;
    })));
    return images;
  }
  const vertexSource='attribute vec2 point;void main(){gl_Position=vec4(point,0.,1.);}';
  const fragmentSource=`
    precision highp float;
    uniform sampler2D land;uniform sampler2D sky;uniform sampler2D nightSky;uniform sampler2D asphalt;
    uniform vec2 size,principal;uniform float focus,vis,rain;uniform bool night;
    uniform vec3 eye,right,up,forward;
    void main(){
      vec2 pixel=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
      vec3 ray=forward+right*((pixel.x-principal.x)/focus)+up*((principal.y-pixel.y)/focus);
      vec3 dir=normalize(ray);
      vec2 suv=vec2(fract(atan(dir.x,dir.z)/6.2831853+.5),(1.21-asin(clamp(dir.y,-1.,1.)))/1.35);
      vec3 skyCol=night ? texture2D(nightSky,suv).rgb : texture2D(sky,suv).rgb;
      vec3 mist=night ? vec3(.09,.125,.19) : mix(vec3(.78,.80,.73),vec3(.62,.67,.70),rain);
      skyCol=mix(skyCol,vec3(.58,.64,.68),rain*(.53+.26*(1.-smoothstep(0.,.5,dir.y))));
      vec3 color=skyCol;
      if(ray.y<-.00001){
        float t=-eye.y/ray.y;vec2 world=eye.xz+ray.xz*t;
        vec2 uv=(world+vec2(4096.,4608.))/8192.;
        vec3 ground=texture2D(land,clamp(uv,0.,1.)).rgb;
        float grass=step(ground.b+.055,ground.g);
        float detail=texture2D(asphalt,world/19.).r-.49;
        ground+=vec3(detail*.12*grass*(1.-smoothstep(110.,900.,t)));
        bool runway=abs(world.x)<18. && world.y>0. && world.y<1520.;
        if(runway){
          float grain=texture2D(asphalt,world/7.).r;
          vec2 rubber=vec2((abs(world.x)-2.45)/1.55,(world.y-325.)/230.);
          float marks=exp(-dot(rubber,rubber));
          ground=vec3(.305,.321,.324)+vec3((grain-.5)*.12-.067*marks);
          ground*=1.-.25*rain;
          ground+=rain*vec3(.055,.075,.09)*pow(1.-abs(dir.y),4.);
        }
        if(night)ground=ground*vec3(.14,.19,.26)+vec3(.004,.014,.04);
        float d=t*length(ray);float fog=1.-exp(-d/(vis*.63));
        float edge=max(max(-uv.x,uv.x-1.),max(-uv.y,uv.y-1.));
        color=mix(ground,mist,min(.94,fog));
        color=mix(color,skyCol,max(smoothstep(7000.,15000.,d),smoothstep(-.008,.095,edge)));
      }
      gl_FragColor=vec4(color,1.);
    }`;
  function makeGL(canvas,images){
    const gl=canvas.getContext("webgl",{alpha:false,antialias:false,depth:true,preserveDrawingBuffer:false});
    if(!gl)return null;
    function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
    const prog=gl.createProgram();
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,vertexSource));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,fragmentSource));gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error("Landscape shader could not link");
    gl.useProgram(prog);
    const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const att=gl.getAttribLocation(prog,"point");gl.enableVertexAttribArray(att);gl.vertexAttribPointer(att,2,gl.FLOAT,false,0,0);
    const uniform={};for(const k of ["size","principal","focus","vis","rain","night","eye","right","up","forward"])uniform[k]=gl.getUniformLocation(prog,k);
    const textures={};
    [["land",images.ground],["sky",images.sky],["asphalt",images.pavement],["nightSky",images.nightSky],["valleyFloor",images.valleyFloor]].forEach(([name,im],i)=>{
      gl.activeTexture(gl.TEXTURE0+i);textures[name]=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,textures[name]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);
      const repeat=name==="asphalt",mips=repeat||name==="land"||name==="valleyFloor";
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mips?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
      if(mips)gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(gl.getUniformLocation(prog,name),i);
    });
    if(gl.getError()!==gl.NO_ERROR)throw Error("Landscape texture upload failed");
    const hills=ValleyTerrain.makeGL(gl,images.valley);
    return (c,s)=>{
      gl.useProgram(prog);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(att);gl.vertexAttribPointer(att,2,gl.FLOAT,false,0,0);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,s.weather.valley?textures.valleyFloor:textures.land);
      const d=canvas.width/c.w;
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(uniform.size,canvas.width,canvas.height);gl.uniform2f(uniform.principal,c.cx*d,c.cy*d);gl.uniform1f(uniform.focus,c.f*d);
      for(const k of ["eye","right","up","forward"])gl.uniform3fv(uniform[k],c[k]);
      gl.uniform1i(uniform.night,s.weather.night?1:0);
      gl.uniform1f(uniform.vis,s.weather.visibility);gl.uniform1f(uniform.rain,s.weather.wet?1:0);gl.drawArrays(gl.TRIANGLES,0,3);
      if(s.weather.valley)hills(c);
    };
  }
  function makeCPU(canvas,images){
    const g=canvas.getContext("2d",{alpha:false}),daySky=bitmap(images.sky,images.sky.width,images.sky.height),levels=[2048,1024,512,256,128].map(n=>bitmap(images.ground,n,n));
    let nightSky,valleyLevels,hills,pixelBudget=285000;
    const pave=bitmap(images.pavement,128,128).px;
    const small=document.createElement("canvas"),sg=small.getContext("2d");let dest,pix;
    const pack=(r,g,b)=>(255<<24)|((b&255)<<16)|((g&255)<<8)|(r&255);
    return (c,s)=>{
      if(s.weather.valley&&!valleyLevels){valleyLevels=[2048,1024,512,256].map(n=>bitmap(images.valleyFloor,n,n));hills=ValleyTerrain.makeCPU(images.valley);}
      const groundLevels=s.weather.valley?valleyLevels:levels;
      const telephoto=c.view==="runway",lodScale=Math.min(1,Math.max(c.w*.70,c.h*.73)/c.f);
      const started=performance.now(),budget=c.view==="preview"?300000:pixelBudget;
      const W=Math.max(144,Math.min(740,Math.round(Math.min(c.w*.88,Math.sqrt(budget*c.w/c.h))/8)*8));
      const H=Math.max(78,Math.round(W*c.h/c.w));
      if(small.width!==W||small.height!==H||!dest){small.width=W;small.height=H;dest=sg.createImageData(W,H);pix=new Uint32Array(dest.data.buffer);}
      const sc=c.w/W,dx=c.right.map(v=>v*sc/c.f),wet=s.weather.wet,vis=s.weather.visibility;
      const night=!!s.weather.night;
      if(night&&!nightSky)nightSky=bitmap(images.nightSky,images.nightSky.width,images.nightSky.height);
      const sky=night?nightSky:daySky, mist=night?[23,32,49]:wet?[158,171,178]:[199,204,186];
      for(let y=0;y<H;y++){
        const up=(c.cy-(y+.5)*sc)/c.f,rx=(.5*sc-c.cx)/c.f;
        let X=c.forward[0]+c.right[0]*rx+c.up[0]*up,Y=c.forward[1]+c.right[1]*rx+c.up[1]*up,Z=c.forward[2]+c.right[2]*rx+c.up[2]*up;
        let horizon=0;
        for(let x=0;x<W;x++,X+=dx[0],Y+=dx[1],Z+=dx[2]){
          const t=Y<-.00001?-c.eye[1]/Y:1e9;
          if(t>4500||Y>=0){
            if(x%2===0||x===0||!horizon){
              const az=Math.atan2(X,Z)/tau+.5,ev=Math.atan2(Y,Math.hypot(X,Z));
              const i=clamp(Math.floor(az*sky.w),0,sky.w-1),j=clamp(Math.floor((1.21-ev)/1.35*sky.h),0,sky.h-1);
              horizon=sky.px[j*sky.w+i];
              if(telephoto){
                const sx=az*sky.w-.5,sy=clamp((1.21-ev)/1.35*sky.h-.5,0,sky.h-1.001);
                const ix=(Math.floor(sx)+sky.w)%sky.w,jy=Math.floor(sy),fx=sx-Math.floor(sx),fy=sy-jy;
                const nx=(ix+1)%sky.w,A=sky.px[jy*sky.w+ix],B=sky.px[jy*sky.w+nx],C=sky.px[(jy+1)*sky.w+ix],D=sky.px[(jy+1)*sky.w+nx];
                const wa=(1-fx)*(1-fy),wb=fx*(1-fy),wc=(1-fx)*fy,wd=fx*fy;
                horizon=pack((A&255)*wa+(B&255)*wb+(C&255)*wc+(D&255)*wd,((A>>>8)&255)*wa+((B>>>8)&255)*wb+((C>>>8)&255)*wc+((D>>>8)&255)*wd,((A>>>16)&255)*wa+((B>>>16)&255)*wb+((C>>>16)&255)*wc+((D>>>16)&255)*wd);
              }
              if(wet){const a=.69;horizon=pack((horizon&255)*(1-a)+150*a,((horizon>>>8)&255)*(1-a)+164*a,((horizon>>>16)&255)*(1-a)+174*a);}
            }
            if(t>14500){pix[y*W+x]=horizon;continue;}
          }
          const wx=c.eye[0]+X*t,wz=c.eye[2]+Z*t;
          const filteredDepth=t*lodScale,lod=filteredDepth>7000?3:filteredDepth>4800?2:filteredDepth>2700?1:0,l=groundLevels[lod];
          const u=clamp((wx+4096)/8192,0,.99999),v=clamp((wz+4608)/8192,0,.99999);
          const sx=u*(l.w-1),sy=v*(l.h-1),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
          const idx=iy*l.w+ix,A=l.px[idx],B=l.px[idx+1],C=l.px[idx+l.w],D=l.px[idx+l.w+1];
          const wa=(1-fy)*(1-fx),wb=(1-fy)*fx,wc=fy*(1-fx),wd=fy*fx;
          let r=(A&255)*wa+(B&255)*wb+(C&255)*wc+(D&255)*wd;
          let gr=((A>>>8)&255)*wa+((B>>>8)&255)*wb+((C>>>8)&255)*wc+((D>>>8)&255)*wd;
          let b=((A>>>16)&255)*wa+((B>>>16)&255)*wb+((C>>>16)&255)*wc+((D>>>16)&255)*wd;
          if(t<900 && gr>b+14){
            const j=((Math.floor(wz*6.73)&127)<<7)+(Math.floor(wx*6.73)&127);
            const detail=((pave[j]&255)-125)*.14*(1-t/900);r+=detail;gr+=detail;b+=detail;
          }
          if(Math.abs(wx)<22&&wz> -4&&wz<1524){
            // Average the asphalt boundary over this pixel's projected footprint.
            const factor=t*sc/c.f;
            const width=clamp(factor*(Math.abs(c.right[0]-X/Y*c.right[1])+Math.abs(c.up[0]-X/Y*c.up[1])),.04,8);
            const length=clamp(factor*(Math.abs(c.right[2]-Z/Y*c.right[1])+Math.abs(c.up[2]-Z/Y*c.up[1])),.04,8);
            const cover=clamp(.5+(18-Math.abs(wx))/width,0,1)*clamp(.5+Math.min(wz,1520-wz)/length,0,1);
            const j=((Math.floor(wz*18.28)&127)<<7)+(Math.floor(wx*18.28)&127);
            const shade=(pave[j]&255)*.095-12-(wet?12:0);
            r+=(78+shade-r)*cover;gr+=(82+shade-gr)*cover;b+=(83+shade-b)*cover;
          }
          if(night){r=r*.14+1;gr=gr*.19+3.6;b=b*.26+10.2;}
          const fog=Math.min(.93,1-Math.exp(-t/(vis*.63)));
          r+=(mist[0]-r)*fog;gr+=(mist[1]-gr)*fog;b+=(mist[2]-b)*fog;
          if(t>6200){const f=clamp((t-6200)/8300,0,1);r+=((horizon&255)-r)*f;gr+=(((horizon>>>8)&255)-gr)*f;b+=(((horizon>>>16)&255)-b)*f;}
          pix[y*W+x]=pack(r,gr,b);
        }
      }
      sg.putImageData(dest,0,0);g.drawImage(small,0,0,canvas.width,canvas.height);
      if(s.weather.valley){g.save();g.scale(canvas.width/c.w,canvas.height/c.h);hills(g,c);g.restore();}
      if(c.view!=="preview"){
        const elapsed=performance.now()-started;
        if(elapsed>23||elapsed<12)pixelBudget=clamp(pixelBudget*clamp(Math.sqrt(16/Math.max(1,elapsed)),.70,1.07),35000,300000);
      }
    };
  }
  const buildings=[];
  for(const [x,z,w,d,h] of [[112,320,34,33,8],[115,378,39,34,10],[147,448,48,45,11],[142,529,52,42,11],[125,637,30,25,6],[89,586,13,13,17],[160,705,32,35,7],[129,820,42,28,8],[-255,1120,36,28,10]])buildings.push({x,z,w,d,h,tower:h===17});
  const trees=[];
  for(let i=0;i<920;i++){
    const grove=i%5,x=(grove===0?-420:grove===1?275:grove===2?530:grove===3?-770:880)+(random()-.5)*(grove%2?130:220);
    const z=-280+random()*2600;if(x< -580 && z<700)continue;
    trees.push({x,z,h:6+random()*10,w:3+random()*4,color:Math.floor(random()*4)});
  }
  for(const [cx,cz] of [[194,-1370],[320,-890],[-240,-510],[478,-1810],[-310,818],[410,1450]]){
    for(let i=0;i<8;i++){
      const x=cx+(i%4)*24+(random()-.5)*8,z=cz+Math.floor(i/4)*34+(random()-.5)*10;
      buildings.push({x,z,w:8+random()*5,d:8+random()*7,h:3.5+random()*2.1,cottage:true,roof:random()>.46?"#9f7662":"#7f8580"});
    }
    for(let i=0;i<44;i++){
      const x=cx-14+i*2.8,z=cz-18+(random()-.5)*7;
      trees.push({x,z,h:4+random()*7,w:2.7+random()*2.2,color:i%4});
    }
  }
  const crowns=[];
  const mistSprite=document.createElement("canvas");mistSprite.width=mistSprite.height=48;
  {
    const g=mistSprite.getContext("2d"),fade=g.createRadialGradient(24,24,1,24,24,24);
    fade.addColorStop(0,"#d6dddd");fade.addColorStop(.5,"rgba(199,210,211,.58)");fade.addColorStop(1,"rgba(184,199,202,0)");
    g.fillStyle=fade;g.fillRect(0,0,48,48);
  }
  const nightColors=new Map(),halos=new Map();
  function moonlitColor(hex){
    if(!nightColors.has(hex)){
      const rgb=parseInt(hex.slice(1),16);
      const r=Math.round((rgb>>16)*.18+2),g=Math.round(((rgb>>8)&255)*.22+4),b=Math.round((rgb&255)*.30+9);
      nightColors.set(hex,`rgb(${r},${g},${b})`);
    }
    return nightColors.get(hex);
  }
  function lampHalo(color){
    if(!halos.has(color)){
      const tile=document.createElement("canvas");tile.width=tile.height=48;
      const ctx=tile.getContext("2d"),gradient=ctx.createRadialGradient(24,24,0,24,24,24);
      gradient.addColorStop(0,color+"c0");gradient.addColorStop(.23,color+"69");
      gradient.addColorStop(.52,color+"24");gradient.addColorStop(1,color+"00");
      ctx.fillStyle=gradient;ctx.fillRect(0,0,48,48);halos.set(color,tile);
    }
    return halos.get(color);
  }
  const townLights=[];
  for(const [x,z,rows,cols] of [[1290,460,16,9],[1770,-1250,11,10],[-665,1820,12,8],[880,2250,16,12]]){
    for(let row=0;row<rows;row+=2)for(let col=0;col<cols;col+=2){
      if((row*7+col*5)%11<3)continue;
      townLights.push({x:x+col*27,z:z+row*28,color:(row+col)%6?"#e2ac74":"#b1c9df"});
    }
  }
  function growTrees(){
    for(let type=0;type<4;type++){
      const tile=document.createElement("canvas");tile.width=144;tile.height=176;
      const g=tile.getContext("2d"),cx=70+type*2,pine=type===2,groups=[];
      g.lineCap="round";
      function branch(x,y,tx,ty,width){
        g.strokeStyle="#554d40";g.lineWidth=width;g.beginPath();g.moveTo(x,y);
        g.quadraticCurveTo((x+tx)*.5+3,(y+ty)*.5,tx,ty);g.stroke();
      }
      branch(cx,174,cx+2,32,pine?3.3:5);
      const breadth=[48,53,41,46][type];
      for(let i=0;i<94;i++){
        const v=(i+.6)/95,side=2*random()-1;
        const spread=pine?Math.pow(v,.79):Math.sin(Math.PI*Math.pow(v,.86))**.64;
        const x=cx+side*spread*breadth+(type===3?(1-v)*11:0);
        const y=9+v*(pine?133:119)+random()*5;
        if(i%6===0)branch(cx,Math.min(151,y+24),x,y,1.3+2*v);
        groups.push({x,y,r:(pine?3.1:5)+spread*(4+random()*5.5),shade:random()*.27-.10});
      }
      groups.sort((a,b)=>b.x-a.x);
      for(const group of groups){
        const {x,y,r,shade}=group;
        for(let j=0;j<105;j++){
          const a=random()*tau,d=Math.sqrt(random()),dx=Math.cos(a)*r*d,dy=Math.sin(a)*r*d*(pine?.64:.84);
          const light=clamp(.48+(cx-x)/150+(78-y)/235+shade-(dx+dy)/(r*7)+random()*.23,0,1);
          const base=pine?[28,47,40]:[40,53,36];
          g.fillStyle=`rgb(${Math.round(base[0]+light*53)},${Math.round(base[1]+light*57)},${Math.round(base[2]+light*35)})`;
          const radius=.6+random()*1.95;g.beginPath();g.ellipse(x+dx,y+dy,radius*1.25,radius*.83,-.4,0,tau);g.fill();
        }
      }
      crowns[type]=tile;
      const nightTile=tile.cloneNode(false),ctx=nightTile.getContext("2d");
      ctx.drawImage(tile,0,0);ctx.globalCompositeOperation="source-atop";
      ctx.fillStyle="rgba(7,14,26,.84)";ctx.fillRect(0,0,144,176);crowns[type+4]=nightTile;
    }
  }
  let valleyGroves;
  function plantValley(){
    const groves=[],{courseX,riverX,height,bridgeZ}=AlderValley;
    for(let group=0;group<175;group++){
      const centerZ=-4200+random()*7350,side=group%2?1:-1;
      const centerX=group%4===0?riverX(centerZ)+side*(70+random()*48):courseX(centerZ)+side*(160+random()*1140);
      const spread=45+random()*110,plants=[];
      for(let i=0;i<24;i++){
        const z=centerZ+(random()+random()-1)*spread*1.8,x=centerX+(random()+random()-1)*spread;
        if(z> -460&&z<1610&&x> -110&&x<223)continue;
        if(Math.abs(x-riverX(z))<55||Math.abs(z-bridgeZ)<12&&Math.abs(x-riverX(bridgeZ))<310)continue;
        const y=height(x,z);if(y>590)continue;
        const h=8+random()*11;
        plants.push({x,y,z,h,w:h*(.18+random()*.085),color:2});
      }
      if(plants.length)groves.push({x:centerX,z:centerZ,y:height(centerX,centerZ),plants});
    }
    return groves;
  }
  function drawWorld(g,c,s,aircraft){
    const wet=s.weather.wet,night=!!s.weather.night;
    const toView=(x,y,z)=>{x-=c.eye[0];y-=c.eye[1];z-=c.eye[2];return [x*c.right[0]+y*c.right[1]+z*c.right[2],x*c.up[0]+y*c.up[1]+z*c.up[2],x*c.forward[0]+y*c.forward[1]+z*c.forward[2]];};
    const plot=p=>[c.cx+c.f*p[0]/p[2],c.cy-c.f*p[1]/p[2]];
    function poly(points,color,emissive=false){
      let vs=points.map(p=>toView(...p));
      if(vs.every(p=>p[2]<.5))return;
      if(vs.some(p=>p[2]<.5)){
        const o=[];let a=vs[vs.length-1];for(const b of vs){
          if((a[2]>.5)!==(b[2]>.5)){const t=(.5-a[2])/(b[2]-a[2]);o.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,.5]);}
          if(b[2]>=.5)o.push(b);a=b;
        }vs=o;
      }
      if(vs.length<3)return;
      g.beginPath();for(let i=0;i<vs.length;i++){const xy=plot(vs[i]);if(i)g.lineTo(...xy);else g.moveTo(...xy);}g.closePath();
      g.fillStyle=night&&!emissive&&typeof color==="string"&&color[0]==="#"?moonlitColor(color):color;g.fill();
    }
    const valley=!!s.weather.valley,distantTerrain=valley&&(c.eye[2]<-1500||Math.abs(c.eye[0])>230);
    const hidden=(x,y,z)=>AlderValley.occluded(c.eye,x,y,z);
    const ground=(x1,z1,x2,z2,color)=>poly([[x1,.023,z1],[x2,.023,z1],[x2,.023,z2],[x1,.023,z2]],color);
    function lamp(x,y,z,color,power=1){
      const p=toView(x,y,z);if(p[2]<.5||p[2]>s.weather.visibility*1.4)return;
      const [dx,dy]=plot(p),r=clamp(c.f*.115/p[2],.65,3.8)*power;
      if(dx< -12||dx>c.w+12||dy< -12||dy>c.h+12)return;
      if(distantTerrain&&hidden(x,y,z))return;
      g.fillStyle=color;
      if(night){
        const radius=Math.max(2.5,r*5.2);
        g.globalAlpha=clamp(1-p[2]/12000,.22,1);g.drawImage(lampHalo(color),dx-radius,dy-radius,radius*2,radius*2);
      }else{
        g.globalAlpha=(wet?.21:.095)*clamp(2-p[2]/4000,.3,1);g.beginPath();g.arc(dx,dy,r*(wet?3.6:2.4),0,tau);g.fill();
      }
      g.globalAlpha=clamp(1.4-p[2]/(s.weather.visibility*.84),.15,1);g.beginPath();g.arc(dx,dy,r,0,tau);g.fill();g.globalAlpha=1;
    }
    // Project the aircraft's lamp onto the ground. Both renderers share this pass.
    function lightPavement(){
      if(!night||!s.landingLight||s.h>50)return;
      const heading=s.course+s.slip,sideX=Math.cos(heading),sideZ=-Math.sin(heading);
      const tilt=Math.tan(s.pitch-5*rad),height=s.h+1.25;
      const edge=(d,side)=>{
        const spread=(1.2+d*.22)*side;
        return [s.x-sideZ*(d+2)+sideX*spread,.034,s.z+sideX*(d+2)+sideZ*spread];
      };
      g.save();g.globalCompositeOperation="screen";
      for(let d=3;d<153;d+=3){
        const mid=d+1.5,vertical=(height+tilt*mid)/(1+mid*.16);
        const strength=.50*Math.max(0,1-vertical*vertical)**2*(1-mid/155)**1.25;
        if(strength<.003)continue;
        const a=toView(...edge(mid,-1)),b=toView(...edge(mid,1));if(a[2]<.5||b[2]<.5)continue;
        const A=plot(a),B=plot(b),stripe=g.createLinearGradient(A[0],A[1],B[0],B[1]);
        stripe.addColorStop(0,"rgba(245,225,186,0)");stripe.addColorStop(.28,`rgba(245,225,186,${strength*.62})`);
        stripe.addColorStop(.5,`rgba(255,240,214,${strength})`);stripe.addColorStop(.72,`rgba(245,225,186,${strength*.62})`);
        stripe.addColorStop(1,"rgba(245,225,186,0)");
        poly([edge(d,-1),edge(d,1),edge(d+3.02,1),edge(d+3.02,-1)],stripe);
      }
      g.restore();
    }
    const mainFog=clamp(1-Math.max(0,-s.z)/(s.weather.visibility*1.15),.25,1);
    g.globalAlpha=mainFog;
    const canSeeAirfield=!distantTerrain||!hidden(0,.5,760);
    if(canSeeAirfield){
    ground(47,-20,58,1510,wet?"#51595b":"#686c65");
    ground(18,170,56,187,"#696e66");ground(18,999,56,1017,"#696e66");ground(18,1479,58,1498,"#696e66");
    ground(52,275,183,883,wet?"#667071":"#92938a");ground(52.1,-10,52.5,1490,"#c0a766");
    for(let i=0;i<52;i++){
      const x=(i%2?1:-1)*(1.52+((i*73)%151)*.014),z=98+((i*83)%285);
      ground(x-.09,z,x+.09,z+16+i%27,"rgba(35,37,38,.20)");
    }
    const white=wet?"#d2d7d3":"#e1dfcc";
    ground(-17.1,0,-16.8,1520,white);ground(16.8,0,17.1,1520,white);
    for(let z=86;z<1445;z+=61)ground(-.34,z,.34,z+28,white);
    for(const sign of [-1,1]){
      for(let i=0;i<4;i++){const x=sign*(2.65+i*3.32);ground(x-.90,7,x+.90,37,white);ground(x-.90,1483,x+.90,1513,white);}
      ground(sign*10-2.6,235,sign*10+2.6,270,white);
      for(const z of [151,455,610]){const count=z===151?3:z===455?2:1;for(let i=0;i<count;i++){const x=sign*(9.2+i*2.05);ground(x-.6,z,x+.6,z+19,white);}}
    }
    // Runway designators painted on the pavement, with seven-segment strokes.
    const segments=[[-.96,1,1,1],[1,0,1,1],[1,-1,1,0],[-1,-1,1,-1],[-1,-1,-1,0],[-1,0,-1,1],[-1,0,1,0]];
    function number(value,x,z,reverse=false){for(const k of ({2:[0,1,6,4,3],7:[0,1,2],0:[0,1,2,3,4,5],9:[0,1,2,3,5,6]})[value]){
      const [x1,z1,x2,z2]=segments[k],sx=reverse?-1:1;
      const a=x+x1*2.35*sx,b=x+x2*2.35*sx,l=z+z1*7*sx,r=z+z2*7*sx;
      ground(Math.min(a,b)-.37,Math.min(l,r)-.65,Math.max(a,b)+.37,Math.max(l,r)+.65,white);
    }}
    number(2,-3.6,54);number(7,3.6,54);number(0,3.6,1462,true);number(9,-3.6,1462,true);
    }
    g.globalAlpha=1;
    lightPavement();
    if(s.h<55&&!night){
      const sy=Math.sin(s.course+s.slip),cy=Math.cos(s.course+s.slip);
      const sp=Math.sin(s.pitch),sb=Math.sin(s.bank),radius=.04+.018*s.h;
      const footprint=[[-.32,2.65],[.32,2.65],[.57,1.06],[5.07,.45],[5.10,-.49],[.54,-1.04],[.19,-2.98],[1.72,-3.39],[1.78,-3.92],[0,-4.09],[-1.78,-3.92],[-1.72,-3.39],[-.19,-2.98],[-.54,-1.04],[-5.10,-.49],[-5.07,.45],[-.57,1.06]];
      const projected=footprint.map(([x,z])=>{
        const height=Math.max(0,s.h+1.22-s.gearCompression+sp*z-sb*x);
        return [s.x+x*cy+z*sy+height*.96,.031,s.z-x*sy+z*cy+height*.44];
      });
      const opacity=(wet?.12:.47)*Math.exp(-s.h/23);
      for(let i=0;i<5;i++){
        const dx=Math.cos(i*tau/5)*radius,dz=Math.sin(i*tau/5)*radius;
        poly(projected.map(([x,y,z])=>[x+dx,y,z+dz]),`rgba(25,32,36,${opacity/5})`);
      }
      if(s.h<2.2){
        for(const [x,z] of [[-1.41,-.23],[1.41,-.23],[0,1.69]]){
          const px=s.x+x*cy+z*sy,pz=s.z-x*sy+z*cy;
          const pad=Array.from({length:12},(_,i)=>[px+(.2+s.h*.16)*Math.cos(i*tau/12),.032,pz+(.32+s.h*.17)*Math.sin(i*tau/12)]);
          poly(pad,`rgba(21,26,29,${.36*(1-s.h/2.2)})`);
        }
      }
    }
    if(night){
      for(const t of townLights)lamp(t.x,2.4,t.z,t.color,.77);
      for(let z=20;z<1510;z+=60){lamp(46,.3,z,"#699aff",.88);lamp(59,.3,z,"#699aff",.88);}
    }
    for(let z=0;z<=1520;z+=60){
      const color=night&&z>runway.length-600?"#ffd071":"#fff1c2";
      lamp(-19,.35,z,color);lamp(19,.35,z,color);
    }
    for(let x=-16;x<=16;x+=4){lamp(x,.28,0,s.z<0?"#58f5ad":"#ff635f",1.1);lamp(x,.28,1520,"#ff6657",1.05);}
    for(let z=-360;z<0;z+=30){lamp(0,1.3,z,"#fff1c5",1.05);if(z===-150)for(let x=-10;x<=10;x+=2)lamp(x,1.3,z,"#fff1c5");}
    if(night&&s.z<0)lamp(0,1.3,-360+Math.floor((s.time%1)*12)*30,"#fbf6df",2.0);
    const whites=LandingSim.papiWhites(s);
    if(s.z<runway.aim)for(let i=0;i<4;i++){const x=-47+i*5;ground(x-.7,269,x+.7,271,"#514b45");lamp(x,.85,270,i<whites?"#fff6d7":"#ff4c35",1.7);}
    // Spray follows spinning tires on wet pavement. The dry contact puff stays at the touchdown point.
    function wheelWake(){
      const age=s.time-s.touchTime;
      if(!c.exterior||s.touchTime<0||age<0)return;
      const spray=wet&&s.phase==="rollout"&&s.groundSpeed>4;
      if(!spray&&(wet||age>.72||!s.contact||s.contact.sink<1.05))return;
      const heading=spray?s.course:s.touchHeading,sy=Math.sin(heading),cy=Math.cos(heading);
      g.save();
      for(const side of [-1,1])for(let i=0;i<9;i++){
        const t=(i+.5)/9,back=spray?.35+t*s.groundSpeed*.35:age*1.7+t*1.3;
        const drift=Math.sin(i*27+side*5+(spray?s.time*5:0))*.16*t;
        const sideOffset=side*(1.41+t*(spray?.55:.26))+drift;
        const x=(spray?s.x:s.touchX)+cy*sideOffset-sy*back,z=(spray?s.z:s.touchZ)-sy*sideOffset-cy*back;
        const v=toView(x,.12+t*(spray?.69:.43)+(!spray?age*.46:0),z);
        if(v[2]<.6)continue;
        const xy=plot(v),radius=c.f*(.18+t*.46+(!spray?age*.36:0))/v[2];
        g.globalAlpha=spray?.15*(1-t)*Math.min(1,s.groundSpeed/20):.13*(1-age/.72)*(1-t*.65);
        g.drawImage(mistSprite,xy[0]-radius,xy[1]-radius*.65,radius*2,radius*1.3);
      }
      g.restore();
    }
    const items=[];
    for(const b of buildings){
      const v=toView(b.x,b.h*.5,b.z);
      if(v[2]<=-b.d||Math.abs(v[0])>=Math.max(v[2],0)*c.w/(c.f*1.6)+b.w)continue;
      if(valley&&(AlderValley.height(b.x,b.z)>1||Math.abs(b.x-AlderValley.riverX(b.z))<56||distantTerrain&&hidden(b.x,b.h,b.z)))continue;
      items.push({b,depth:v[2]});
    }
    function addTree(t){
      const p=toView(t.x,t.y||0,t.z);
      if(p[2]<2||p[2]>s.weather.visibility||Math.abs(p[0])>p[2]*c.w/(2*c.f)+14)return;
      if(c.f*t.h/p[2]<(valley?1.7:1.1)||Math.abs(p[1])>p[2]*c.h/c.f+t.h)return;
      items.push({t,p,depth:p[2]});
    }
    if(valley){
      if(!valleyGroves)valleyGroves=plantValley();
      for(const grove of valleyGroves){
        const p=toView(grove.x,grove.y,grove.z);
        if(p[2]<-255||p[2]>5300||Math.abs(p[0])>Math.max(0,p[2])*c.w/(c.f*1.55)+260)continue;
        if(hidden(grove.x,grove.y+28,grove.z))continue;
        for(const tree of grove.plants)addTree(tree);
      }
      const z=AlderValley.bridgeZ,x=AlderValley.riverX(z),v=toView(x,6,z);
      if(v[2]>-65&&!hidden(x,11,z))items.push({bridge:true,depth:v[2]});
    }else for(const t of trees)addTree(t);
    if(c.exterior&&(!valley||c.view!=="runway"||!hidden(s.x,s.h+2,s.z)))items.push({aircraft:true,depth:toView(s.x,s.h+1.3,s.z)[2]});
    if(s.aero)items.push({smoke:true,depth:toView(s.x,s.h+1.3,s.z)[2]+.1});
    items.sort((a,b)=>b.depth-a.depth);
    function hangar(b){
      const {x,z,w,d,h}=b,l=x-w/2,r=x+w/2,n=z-d/2,f=z+d/2;
      poly([[l,0,n],[r,0,n],[r+h*.96,0,n+h*.60],[r+h*.96,0,f+h*.60],[l,0,f]],"rgba(48,57,46,.23)");
      if(b.cottage){
        const y=h+2.1,front=c.eye[2]<z?n:f,side=c.eye[0]<x?l:r;
        poly([[l,0,front],[r,0,front],[r,h,front],[x,y,front],[l,h,front]],"#c0bba9");
        poly([[side,0,n],[side,h,n],[side,h,f],[side,0,f]],"#a7a396");
        for(const offset of [-.26,.26]){const mid=x+offset*w;poly([[mid-.6,h*.35,front],[mid+.6,h*.35,front],[mid+.6,h*.75,front],[mid-.6,h*.75,front]],night?"#e0b281":"#647475",night);}
        poly([[l-.3,h-.1,n-.38],[x,y,n-.38],[x,y,f+.38],[l-.3,h-.1,f+.38]],b.roof);
        poly([[x,y,n-.38],[r+.3,h-.1,n-.38],[r+.3,h-.1,f+.38],[x,y,f+.38]],b.roof==="#9f7662"?"#8e695a":"#777e78");
        return;
      }
      if(c.eye[2]<z){
        poly([[l,0,n],[r,0,n],[r,h,n],[x,h+2,n],[l,h,n]],"#a9aa9f");
        poly([[l+w*.14,.2,n-.04],[r-w*.14,.2,n-.04],[r-w*.14,h*.78,n-.04],[l+w*.14,h*.78,n-.04]],"#6c7679");
      }else poly([[l,0,f],[l,h,f],[r,h,f],[r,0,f]],"#a2a498");
      const near=c.eye[0]<x?l:r;
      poly([[near,0,n],[near,h,n],[near,h,f],[near,0,f]],"#89918b");
      if(!b.tower){
        for(let row=0;row<5;row++){
          const z1=n+d*(.08+row*.185),z2=z1+d*.115;
          poly([[near,h*.61,z1],[near,h*.61,z2],[near,h*.79,z2],[near,h*.79,z1]],night?"#c0c8b6":"#52666a",night);
        }
      }
      poly([[l,h,n],[x,h+2,n],[x,h+2,f],[l,h,f]],"#afb4ac");
      poly([[x,h+2,n],[r,h,n],[r,h,f],[x,h+2,f]],"#858e8c");
      if(b.tower){
        poly([[l-1,h,n-1],[r+1,h,n-1],[r+2,h+4,n-1],[l-2,h+4,n-1]],"#526d78");
        poly([[l-1,h,n-1],[l-1,h,f+1],[l-2,h+4,f+1],[l-2,h+4,n-1]],"#64818b");
        poly([[l-2,h+4,n-2],[r+2,h+4,n-2],[r+2,h+4,f+2],[l-2,h+4,f+2]],"#c8c5ae");
        if(!night)lamp(x,h+4.6,z,"#f4ac8c");
        else if(s.time%4.8<.65)lamp(x,h+4.6,z,"#edfff0",2.3);
        else if((s.time+2.4)%4.8<.65)lamp(x,h+4.6,z,"#82efad",2.3);
      }
    }
    function drawBridge(){
      const z=AlderValley.bridgeZ,x=AlderValley.riverX(z);
      const top=(u,v)=>[x+u,4.5,z+v+u*.045];
      // Two approach embankments, a narrow road deck and a pair of through trusses.
      for(const sign of [-1,1]){
        const a=sign*51,b=sign*78;
        poly([top(a,-4.2),top(a,4.2),[x+b,0,z+4.2+b*.045],[x+b,0,z-4.2+b*.045]],"#727670");
        poly([[x+a,0,z-4],[x+a,4.5,z-4],[x+a,4.5,z+4],[x+a,0,z+4]],"#8f8d80");
      }
      function truss(side){
        const beam=(a,ay,b,by,width)=>{
          const dx=b-a,dy=by-ay,len=Math.hypot(dx,dy),ox=-dy/len*width*.5,oy=dx/len*width*.5;
          const point=(u,y)=>[x+u,y,z+side*4.3+u*.045];
          poly([point(a+ox,ay+oy),point(b+ox,by+oy),point(b-ox,by-oy),point(a-ox,ay-oy)],side>0?"#6d5149":"#835c4c");
        };
        beam(-51,4.4,51,4.4,.85);beam(-38,10.5,38,10.5,.68);
        for(let i=0;i<8;i++){
          const a=-51+i*12.75,b=a+12.75;
          beam(a,i%2?10.5:4.5,b,i%2?4.5:10.5,.60);
          if(i>0)beam(a,4.5,a,10.5,.38);
        }
      }
      const near=c.eye[2]<z?-1:1;truss(-near);
      poly([top(-51,-4.2),top(51,-4.2),top(51,4.2),top(-51,4.2)],"#686e6b");truss(near);
    }
    function drawSmoke(){
      const a=s.aero,trail=a.smoke?[...a.plume,Aerobatics.emission(s)]:a.plume;
      if(trail.length<2)return;
      g.save();g.lineCap="round";g.lineJoin="round";
      for(let side=0;side<2;side++){
        const color=side?"246,243,225":"231,142,99";
        let previous=null;
        for(let j=0;j<trail.length;j+=5){
          const stop=Math.min(j+5,trail.length),mid=trail[(j+stop-1)>>1],age=s.time-mid.time;
          const fade=Math.max(0,1-age/13),path=new Path2D();let depth=0,count=0;
          if(previous)path.moveTo(previous.x,previous.y);
          for(let n=j;n<stop;n++){
            const entry=trail[n],p=entry.tips[side],t=s.time-entry.time;
            const eddy=Math.sin(entry.time*3.1+side*.65)*Math.min(1.9,t*.28);
            const v=toView(p[0]+t*.55+eddy,p[1]+t*.42+eddy*.46,p[2]-t*.60);
            if(v[2]<1.2){previous=null;continue;}
            const x=c.cx+c.f*v[0]/v[2],y=c.cy-c.f*v[1]/v[2];
            if(previous&&previous.stroke===entry.stroke)path.lineTo(x,y);else path.moveTo(x,y);
            previous={x,y,stroke:entry.stroke};depth+=v[2];count++;
          }
          if(!count)continue;
          const width=clamp(c.f*(.16+age*.39)/(depth/count),.65,44);
          if(width>2){
            // A growing diffuse fringe softens the fresh narrow jet into windblown smoke.
            for(const [spread,alpha] of [[2.65,.035],[2.06,.075],[1.55,.13],[1.12,.20]]){
              g.strokeStyle="rgba("+color+","+(alpha*fade)+")";g.lineWidth=width*spread;g.stroke(path);
            }
          }
          g.strokeStyle="rgba("+color+","+(width>2?.40:.86)*fade+")";
          g.lineWidth=width*(width>2?.74:1);g.stroke(path);
        }
      }
      g.restore();
    }
    for(const o of items){
      if(o.smoke){g.globalAlpha=1;drawSmoke();continue;}
      if(o.aircraft){
        g.globalAlpha=1;wheelWake();aircraft.draw(g,s,c,lamp);
        const span=c.f*10.3/o.depth;
        if(c.view==="airshow"&&span>0&&span<26){
          const [x,y]=plot(toView(s.x,s.h+1.3,s.z)),r=8+span*.47;
          g.save();g.strokeStyle="rgba(252,238,204,"+(.64*clamp((26-span)/9,0,1))+")";g.lineWidth=1;
          g.beginPath();
          for(const dx of [-1,1])for(const dy of [-1,1]){
            g.moveTo(x+dx*(r-4),y+dy*r);g.lineTo(x+dx*r,y+dy*r);g.lineTo(x+dx*r,y+dy*(r-4));
          }
          g.stroke();g.restore();
        }
        continue;
      }
      g.globalAlpha=Math.exp(-Math.max(0,o.depth)/(s.weather.visibility*.7));
      if(o.bridge){drawBridge();continue;}
      if(o.b){hangar(o.b);continue;}
      const t=o.t,[px,py]=plot(o.p),top=plot(toView(t.x,(t.y||0)+t.h,t.z)),r=Math.max(.5,c.f*t.w/o.depth);
      const length=Math.hypot(px-top[0],py-top[1]);
      if(length>(valley?7:3)&&(!valley||t.y<.1))poly([[t.x-t.w*.65,.02,t.z],[t.x+t.w*.65,.02,t.z],[t.x+t.h*.94,.02,t.z+t.h*.32],[t.x+t.h*.69,.02,t.z+t.h*.48]],"rgba(54,65,45,.23)");
      g.save();g.translate(px,py);g.rotate(Math.atan2(top[0]-px,py-top[1]));
      g.drawImage(crowns[t.color+(night?4:0)],-r,-length,r*2,length);g.restore();
    }
    g.globalAlpha=1;
    const pole=[-31,0,112],top=[-31,5,112],wind=LandingSim.windAt(s),l=Math.hypot(wind.x,wind.z)||1;
    poly([[pole[0]-.06,0,112],[pole[0]+.06,0,112],[top[0]+.06,5,112],[top[0]-.06,5,112]],"#d4d2bd");
    for(let i=0;i<5;i++){const a=i/5,b=(i+1)/5;
      const end=t=>[top[0]+wind.x/l*t*3,5-t*(1.25-.08*Math.min(l,10))+Math.sin(s.time*4)*t*.08,112+wind.z/l*t*3];
      const A=end(a),B=end(b);poly([[A[0],A[1]+.38*(1-.56*a),A[2]],[B[0],B[1]+.38*(1-.56*b),B[2]],[B[0],B[1]-.38*(1-.56*b),B[2]],[A[0],A[1]-.38*(1-.56*a),A[2]]],i%2?"#dedfd1":"#da814f");
    }

  }
  function glazing(g,c,s){
    const {w,h}=c;
    if(s.weather.wet){
      g.strokeStyle="rgba(218,234,241,.30)";g.lineWidth=1;
      for(let i=0;i<65;i++){const y=((i*173.81+s.time*(114+(i%13)*8))%(h+50))-25;const x=(i*193.57+y*.105)%w;
        g.beginPath();g.moveTo(x,y);g.lineTo(x+2.7,y+9+i%7);g.stroke();}
    }
    // The fixed coaming and engine cowling stay in the aircraft frame.
    const nose=g.createLinearGradient(0,h*.87,0,h);
    nose.addColorStop(0,s.weather.night?"#465064":"#e5e2d3");nose.addColorStop(.26,s.weather.night?"#303b4d":"#c5c9c1");nose.addColorStop(1,s.weather.night?"#172334":"#7d8a88");
    g.fillStyle=nose;g.beginPath();g.moveTo(w*.17,h);g.bezierCurveTo(w*.26,h*.95,w*.35,h*.878,w*.497,h*.874);g.bezierCurveTo(w*.67,h*.876,w*.76,h*.96,w*.84,h);g.closePath();g.fill();
    g.strokeStyle=s.weather.night?"#293343":"#83908e";g.lineWidth=1.2;g.beginPath();g.moveTo(w*.51,h*.88);g.lineTo(w*.55,h);g.stroke();
    for(const side of [0,1]){g.save();if(side){g.translate(w,0);g.scale(-1,1);}
      const frame=g.createLinearGradient(0,0,w*.031,0);frame.addColorStop(0,"#141f22");frame.addColorStop(.7,"#414e4d");frame.addColorStop(1,"#69736c");
      g.fillStyle=frame;g.beginPath();g.moveTo(0,0);g.lineTo(w*.022,0);g.bezierCurveTo(w*.019,h*.32,w*.026,h*.79,w*.084,h);g.lineTo(0,h);g.closePath();g.fill();g.restore();}
    g.fillStyle="#20282a";g.beginPath();g.moveTo(0,h*.982);g.quadraticCurveTo(w*.42,h*.929,w,h*.975);g.lineTo(w,h);g.lineTo(0,h);g.fill();
  }
  async function create(base,overlay){
    const imgs=await load(),camera=LandingCamera.create(),aircraft=LandingAircraft.create();growTrees();let landscape;
    const map=bitmap(imgs.ground,512,512);
    function underwater(item){
      const idx=Math.floor((item.z+4608)/16)*512+Math.floor((item.x+4096)/16),pixel=map.px[idx];
      return ((pixel>>>16)&255)>(pixel&255)+7 && ((pixel>>>8)&255)>(pixel&255)+8;
    }
    for(const list of [trees,buildings,townLights])for(let i=list.length-1;i>=0;i--)if(underwater(list[i]))list.splice(i,1);
    try{landscape=makeGL(base,imgs);}catch{landscape=null;}
    if(!landscape){
      const replacement=document.createElement("canvas");replacement.id=base.id;replacement.setAttribute("aria-hidden","true");
      base.replaceWith(replacement);base=replacement;landscape=makeCPU(base,imgs);
    }
    const g=overlay.getContext("2d");let w=0,h=0,dpr=1;
    function resize(){
      const rect=overlay.getBoundingClientRect();w=Math.max(1,rect.width);h=Math.max(1,rect.height);dpr=Math.min(1.55,window.devicePixelRatio||1);
      for(const cv of [base,overlay]){
        const width=Math.round(w*dpr),height=Math.round(h*dpr);
        if(cv.width!==width)cv.width=width;if(cv.height!==height)cv.height=height;
      }
      g.setTransform(dpr,0,0,dpr,0,0);
    }
    resize();
    return {resize,camera,draw(s,view="chase"){const c=camera.frame(s,w,h,view);landscape(c,s);g.clearRect(0,0,w,h);drawWorld(g,c,s,aircraft);if(!c.exterior)glazing(g,c,s);}};
  }
  return {create};
})();
