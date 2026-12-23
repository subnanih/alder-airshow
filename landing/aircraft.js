"use strict";
const LandingAircraft=(()=>{
  const {vertices,triangles,paint}=LandingAirframe;
  const {clamp,rad}=LandingSim;
  function livery(){
    const atlas=document.createElement("canvas");atlas.width=1024;atlas.height=256;
    const g=atlas.getContext("2d");g.fillStyle="#e4e1d2";g.fillRect(0,0,1024,256);
    for(const side of [-1,1]){
      // Both registrations read left-to-right from their own side of the fuselage.
      g.save();g.translate(0,side===1?64:192);g.scale(1,-side);
      g.fillStyle="#245866";g.beginPath();g.moveTo(0,4);g.bezierCurveTo(270,-8,510,20,1024,1);
      g.lineTo(1024,8);g.bezierCurveTo(600,36,330,0,0,26);g.closePath();g.fill();
      g.strokeStyle="#c67949";g.lineWidth=2.7;g.beginPath();g.moveTo(0,-2);g.bezierCurveTo(330,-14,540,14,1024,-4);g.stroke();
      g.strokeStyle="rgba(75,85,80,.55)";g.lineWidth=1;
      for(const x of [119,277,469,781,947]){g.beginPath();g.moveTo(x,-26);g.lineTo(x,27);g.stroke();}
      g.save();g.translate(228,-11);g.scale(side===1?1:-1,1);g.font="bold 19px Helvetica,Arial,sans-serif";g.fillStyle="#24424a";g.textAlign="center";g.fillText("AL-DR1",0,0);g.restore();
      g.strokeStyle="#7c827a";g.beginPath();g.roundRect(484,-19,172,52,9);g.stroke();
      g.fillStyle="#495651";g.fillRect(501,-7,18,3);
      for(let x=23;x<1000;x+=18){g.fillStyle="#b6b6a8";g.fillRect(x,30,1,1);}
      g.restore();
    }
    return g.getImageData(0,0,1024,256).data;
  }
  function wingLivery(){
    const tile=document.createElement("canvas");tile.width=1024;tile.height=256;
    const g=tile.getContext("2d"),span=1024/5.13;
    g.fillStyle="#e4e1d2";g.fillRect(0,0,1024,256);
    for(const [begin,end,color] of [[3.82,4.08,"#1d4a52"],[4.08,4.19,"#ca6d3e"],[4.19,4.40,"#1d4a52"],[4.86,5.02,"#1d4a52"],[5.02,5.13,"#ca6d3e"]]){
      g.fillStyle=color;g.fillRect(begin*span,0,(end-begin)*span+1,256);
    }
    const sheen=g.createLinearGradient(0,0,0,256);
    sheen.addColorStop(0,"rgba(75,89,90,.18)");sheen.addColorStop(.14,"rgba(255,255,246,.17)");sheen.addColorStop(.55,"rgba(250,246,228,.02)");sheen.addColorStop(1,"rgba(92,98,91,.09)");
    g.fillStyle=sheen;g.fillRect(0,0,1024,256);
    g.fillStyle="#33403d";g.fillRect(.70*span,85,.29*span,169);
    g.fillStyle="#bebeb0";for(let y=90;y<253;y+=5)g.fillRect(.71*span,y,.27*span,.55);
    for(const x of [1.13,1.71,2.32,2.89,3.45,4.01,4.57,4.87]){
      const u=x*span;g.fillStyle="rgba(53,66,62,.27)";g.fillRect(u,13,.9,241);
      for(let v=17;v<251;v+=9){g.fillStyle="#94988c";g.fillRect(u-2.5,v,1.4,1.5);g.fillStyle="#eeeccf";g.fillRect(u-1.5,v+1,1,1);}
    }
    g.fillStyle="rgba(68,76,69,.32)";g.fillRect(98,61,919,1);g.fillRect(98,228,919,1.1);
    for(let x=104;x<1018;x+=9)g.fillRect(x,64,1.3,1.3);
    const capX=1.83*span;
    g.fillStyle="#656f70";g.beginPath();g.ellipse(capX,76,11,7,0,0,Math.PI*2);g.fill();
    g.fillStyle="#aaaead";g.beginPath();g.ellipse(capX,75,8,4.8,0,0,Math.PI*2);g.fill();g.fillStyle="#58625e";g.fillRect(capX-5,74,10,2);
    g.font="bold 8px Helvetica,Arial,sans-serif";g.fillText("FUEL",capX-11,93);
    g.fillStyle="#726d5c";g.font="bold 10px Helvetica,Arial,sans-serif";g.fillText("NO STEP",2.95*span,222);
    return g.getImageData(0,0,1024,256).data;
  }
  function create(){
    const atlas=livery(),wingAtlas=wingLivery(),tile=document.createElement("canvas"),ctx=tile.getContext("2d");
    const stride=8,projected=new Float64Array(vertices.length*stride);
    let buffer,depth,packed,sampleScale=1.35;
    const solid=triangles.filter(t=>t.mat!=="glass"&&t.mat!=="prop"&&t.mat!=="disc");
    const clear=triangles.filter(t=>t.mat==="glass"||t.mat==="prop"||t.mat==="disc");
    function draw(g,s,c,lamp){
      const started=performance.now(),{forward,right,up}=LandingCamera.airframeAxes(s);
      const sq=s.gearCompression||0,position=[s.x,s.h-sq,s.z];
      const point=(x,y,z)=>position.map((p,i)=>p+x*right[i]+y*up[i]+z*forward[i]);
      const localEye=[right,up,forward].map(axis=>axis.reduce((n,v,i)=>n+v*(c.eye[i]-position[i]),0));
      const sun=[-.66,.69,-.30],light=[right,up,forward].map(axis=>axis.reduce((n,v,i)=>n+v*sun[i],0));
      const basis=[c.right,c.up,c.forward].map(axis=>[right,up,forward].map(dir=>dir.reduce((n,v,i)=>n+v*axis[i],0)));
      const offset=[c.right,c.up,c.forward].map(axis=>axis.reduce((n,v,i)=>n+v*(position[i]-c.eye[i]),0));
      const angles={flap:-s.flaps*rad,leftAileron:-(s.aileron||0)*19*rad,rightAileron:(s.aileron||0)*19*rad,
        elevator:(s.elevator||0)*23*rad,rudder:(s.rudderDeflection||0)*24*rad,prop:s.propAngle||0};
      const trig={};for(const part in angles)trig[part]=[Math.cos(angles[part]),Math.sin(angles[part])];
      const wheelCos=Math.cos(s.wheelAngle||0),wheelSin=Math.sin(s.wheelAngle||0);
      let minX=c.w,minY=c.h,maxX=0,maxY=0;
      for(let i=0;i<vertices.length;i++){
        const v=vertices[i];let [x,y,z]=v.p,[nx,ny,nz]=v.n;const part=v.part;
        if(part==="mainWheel"||part==="noseWheel"){
          const main=part==="mainWheel",r=main?.255:.202,center=main?-.23:1.69;
          const dy=y-r,dz=z-center;y=r+dy*wheelCos-dz*wheelSin+sq;z=center+dy*wheelSin+dz*wheelCos;
          const old=ny;ny=ny*wheelCos-nz*wheelSin;nz=old*wheelSin+nz*wheelCos;
        }else if(part==="slider"){
          y+=sq;
        }else if(part==="prop"){
          const [co,si]=trig.prop,old=x,h=y-1.32;x=old*co-h*si;y=1.32+old*si+h*co;
        }else if(part==="rudder"){
          const [co,si]=trig.rudder,arm=z-(-3.60-.10*(y-1.47));x-=arm*si;z+=arm*(co-1);
          const old=nx;nx=nx*co-nz*si;nz=old*si+nz*co;
        }else if(trig[part]){
          const [co,si]=trig[part],hinge=part==="elevator"?-3.56-.066*Math.abs(x):-1.10+.09*Math.abs(x),arm=z-hinge;
          y-=arm*si;z+=arm*(co-1);const old=ny;ny=ny*co-nz*si;nz=old*si+nz*co;
        }
        const Z=offset[2]+basis[2][0]*x+basis[2][1]*y+basis[2][2]*z,k=i*stride;
        const iz=Z>.3?1/Z:0;projected[k+2]=iz;if(!iz)continue;
        const X=c.cx+c.f*(offset[0]+basis[0][0]*x+basis[0][1]*y+basis[0][2]*z)*iz;
        const Y=c.cy-c.f*(offset[1]+basis[1][0]*x+basis[1][1]*y+basis[1][2]*z)*iz;
        minX=Math.min(minX,X);minY=Math.min(minY,Y);maxX=Math.max(maxX,X);maxY=Math.max(maxY,Y);
        const vx=localEye[0]-x,vy=localEye[1]-y,vz=localEye[2]-z,len=Math.hypot(vx,vy,vz)||1;
        const diffuse=Math.max(0,nx*light[0]+ny*light[1]+nz*light[2]);
        const sky=nx*right[1]+ny*up[1]+nz*forward[1];
        const ndv=clamp((nx*vx+ny*vy+nz*vz)/len,-1,1);
        const reflected=2*diffuse*ndv-(vx*light[0]+vy*light[1]+vz*light[2])/len;
        projected[k]=X;projected[k+1]=Y;
        projected[k+3]=.59+.34*diffuse+.10*sky;
        projected[k+4]=Math.pow(Math.max(0,reflected),24)*.7;
        projected[k+5]=clamp((2*ndv*sky-(vx*right[1]+vy*up[1]+vz*forward[1])/len)*.9+.5,0,1);
        projected[k+6]=v.uv[0]*iz;projected[k+7]=v.uv[1]*iz;
      }
      const left=Math.max(0,Math.floor(minX)-2),top=Math.max(0,Math.floor(minY)-2);
      const w=Math.min(c.w,Math.ceil(maxX)+2)-left,h=Math.min(c.h,Math.ceil(maxY)+2)-top;
      if(w<=0||h<=0)return;
      const scale=Math.min(c.view==="preview"?1.5:sampleScale,800/w,640/h),W=Math.ceil(w*scale),H=Math.ceil(h*scale);
      // Reuse a quantized backing store while the projected silhouette changes size.
      const bw=Math.ceil(W/32)*32,bh=Math.ceil(H/32)*32;
      if(!buffer||bw!==tile.width||bh!==tile.height){
        tile.width=bw;tile.height=bh;buffer=ctx.createImageData(bw,bh);packed=new Uint32Array(buffer.data.buffer);depth=new Float32Array(bw*bh);
      }else{buffer.data.fill(0);depth.fill(0);}
      const pixels=buffer.data;
      const weather=s.weather,range=Math.hypot(...localEye);
      const haze=clamp((range-20)/(weather.visibility*.83),0,.75);
      const skyColor=weather.night?[32,38,56]:weather.wet?[151,163,169]:[187,198,183];
      function triangle(t){
        const a=t.a*stride,b=t.b*stride,d=t.c*stride,P=projected;
        if(!P[a+2]||!P[b+2]||!P[d+2])return;
        const ax=(P[a]-left)*scale,ay=(P[a+1]-top)*scale,bx=(P[b]-left)*scale,by=(P[b+1]-top)*scale,cx=(P[d]-left)*scale,cy=(P[d+1]-top)*scale;
        const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.025)return;
        const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.ceil(Math.max(ax,bx,cx)));
        const y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.ceil(Math.max(ay,by,cy)));
        const dbx=(cy-ay)/area,dcx=(ay-by)/area,dby=(ax-cx)/area,dcy=(bx-ax)/area;
        const mb=(x0+.5-ax)*dbx+(y0+.5-ay)*dby,mc=(x0+.5-ax)*dcx+(y0+.5-ay)*dcy;
        const body=t.mat==="fuselage",glass=t.mat==="glass",disc=t.mat==="disc",prop=t.mat==="prop";
        const texture=body?atlas:t.mat==="upperWing"?wingAtlas:null;
        const col=paint[t.mat]||paint.ivory,alpha=glass?.48:disc?.085:prop?.36:1;
        const flat=alpha===1&&!texture&&Math.abs(P[a+3]-P[b+3])+Math.abs(P[a+3]-P[d+3])<.018&&Math.max(P[a+4],P[b+4],P[d+4])<.04;
        let rgba;
        if(flat){
          const rgb=col.map((v,k)=>{
            const lit=v*P[a+3],shaded=weather.night?lit*[.32,.37,.47][k]+[3,5,9][k]:lit;
            return clamp(Math.round(shaded+(skyColor[k]-shaded)*haze),0,255);
          });
          rgba=(255<<24)|(rgb[2]<<16)|(rgb[1]<<8)|rgb[0];
        }
        for(let y=y0;y<=y1;y++){
          let B=mb+(y-y0)*dby,C=mc+(y-y0)*dcy;
          for(let x=x0;x<=x1;x++,B+=dbx,C+=dcx){
            const A=1-B-C;if(A<0||B<0||C<0)continue;
            const iz=A*P[a+2]+B*P[b+2]+C*P[d+2],p=y*bw+x;if(iz<=depth[p])continue;
            if(flat){packed[p]=rgba;depth[p]=iz;continue;}
            let r=col[0],gr=col[1],bl=col[2];
            if(texture){
              const u=clamp(Math.floor((A*P[a+6]+B*P[b+6]+C*P[d+6])/iz*1023),0,1023);
              const v=clamp(Math.floor((A*P[a+7]+B*P[b+7]+C*P[d+7])/iz*255),0,255),idx=(v*1024+u)*4;
              r=texture[idx];gr=texture[idx+1];bl=texture[idx+2];
            }
            const shade=A*P[a+3]+B*P[b+3]+C*P[d+3];
            const spec=(A*P[a+4]+B*P[b+4]+C*P[d+4])*(glass?150:body||t.mat==="metal"?64:20);
            if(glass){const sky=A*P[a+5]+B*P[b+5]+C*P[d+5];r=39+sky*83;gr=68+sky*91;bl=76+sky*108;}
            r=r*shade+spec;gr=gr*shade+spec;bl=bl*shade+spec;
            if(weather.night){r=r*.32+3;gr=gr*.37+5;bl=bl*.47+9;}
            r+=(skyColor[0]-r)*haze;gr+=(skyColor[1]-gr)*haze;bl+=(skyColor[2]-bl)*haze;
            const idx=p*4;
            if(alpha===1){pixels[idx]=r;pixels[idx+1]=gr;pixels[idx+2]=bl;pixels[idx+3]=255;depth[p]=iz;}
            else{
              const behind=pixels[idx+3]/255*(1-alpha),out=alpha+behind;
              pixels[idx]=(r*alpha+pixels[idx]*behind)/out;pixels[idx+1]=(gr*alpha+pixels[idx+1]*behind)/out;pixels[idx+2]=(bl*alpha+pixels[idx+2]*behind)/out;pixels[idx+3]=out*255;
            }
          }
        }
      }
      for(const t of solid)triangle(t);
      const average=t=>projected[t.a*stride+2]+projected[t.b*stride+2]+projected[t.c*stride+2];
      clear.sort((a,b)=>average(a)-average(b));for(const t of clear)triangle(t);
      ctx.putImageData(buffer,0,0,0,0,W,H);
      g.drawImage(tile,0,0,W,H,left,top,W/scale,H/scale);
      // The far wingtip is generally masked by the fuselage when viewed almost side-on.
      if(localEye[0]<range*.94)lamp(...point(-5.1,1.30,.04),"#ff6862",.75);
      if(localEye[0]>-range*.94)lamp(...point(5.1,1.30,.04),"#9ce9c1",.75);
      if(weather.night&&localEye[2]<0)lamp(...point(0,1.53,-4.04),"#fff4d8",.85);
      if(c.view!=="preview"){
        const elapsed=performance.now()-started;
        if(elapsed>16)sampleScale=Math.max(.65,sampleScale*.87);
        else if(elapsed<7)sampleScale=Math.min(1.5,sampleScale*1.025);
      }
    }
    return {draw};
  }
  return {create};
})();
