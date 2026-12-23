"use strict";
const LandingInstruments=(()=>{
  const {clamp,rad,feet,knots}=LandingSim;
  function create(canvas){
    const g=canvas.getContext("2d");let w,h,scale,night=false;
    function resize(){w=canvas.clientWidth;h=canvas.clientHeight;scale=Math.min(window.devicePixelRatio||1,1.85);canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));g.setTransform(scale,0,0,scale,0,0);}
    function circle(r,fill,stroke){g.beginPath();g.arc(0,0,r,0,2*Math.PI);if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.strokeStyle=stroke;g.lineWidth=1;g.stroke();}}
    function text(t,x,y,size,color="#e1e1cb",bold=false){g.font=(bold?"700 ":"500 ")+size+'px "SFMono-Regular", Menlo, monospace';g.textAlign="center";g.textBaseline="middle";g.fillStyle=color;g.fillText(t,x,y);}
    function mark(deg,inner,outer,width=1,color="#d6dac9"){
      const a=deg*rad;g.lineWidth=width;g.strokeStyle=color;g.beginPath();g.moveTo(Math.sin(a)*inner,-Math.cos(a)*inner);g.lineTo(Math.sin(a)*outer,-Math.cos(a)*outer);g.stroke();
    }
    function ringArc(a,b,r,width,color){g.beginPath();g.arc(0,0,r,(a-90)*rad,(b-90)*rad);g.strokeStyle=color;g.lineWidth=width;g.stroke();}
    function dial(x,y,r){
      g.save();g.translate(x,y);g.scale(r/60,r/60);
      const rim=g.createLinearGradient(0,-60,0,60);rim.addColorStop(0,"#82908a");rim.addColorStop(.22,"#48534e");rim.addColorStop(.63,"#151e1c");rim.addColorStop(1,"#6b7169");
      circle(60,rim,"#18211d");circle(56,"#141b19","#7c847b");
      const face=g.createRadialGradient(-15,-21,2,0,0,54);face.addColorStop(0,night?"#483b30":"#303b36");face.addColorStop(1,night?"#181e22":"#17201c");
      circle(53.5,face,"#080f0c");
    }
    function pointer(angle,length=43,wide=1.8){
      g.save();g.rotate(angle*rad);g.fillStyle=night?"#ffe0a1":"#f1f0d6";g.beginPath();g.moveTo(0,-length);g.lineTo(wide,2);g.lineTo(1.5,8);g.lineTo(-1.5,8);g.lineTo(-wide,2);g.closePath();g.fill();g.restore();
    }
    function hub(){circle(4.3,"#899086","#171c19");circle(2.2,"#49564e");}
    function readout(t){g.fillStyle="#101812";g.fillRect(-20,24,40,13);text(t,0,31,9,"#e0e7c8",true);}
    function airspeed(v){
      const deg=k=>-140+k*280/160;
      ringArc(deg(43),deg(85),47,3.4,"#e2e3ce");ringArc(deg(49),deg(125),50,2.1,"#76a77e");ringArc(deg(125),deg(153),50,2.1,"#d0b268");
      for(let k=0;k<=160;k+=5){const major=k%20===0,a=deg(k);mark(a,major?41:45,49,major?1.5:.7);
        if(major)text(String(k),Math.sin(a*rad)*34,-Math.cos(a*rad)*34,8);}
      text("AIRSPEED",0,-14,7);text("KNOTS",0,15,6,"#aeb9a5");readout(Math.round(v)+" KT");pointer(deg(clamp(v,0,160)),42);hub();
    }
    function attitude(s){
      g.save();g.beginPath();g.arc(0,0,51,0,2*Math.PI);g.clip();g.rotate(-s.bank);
      const off=clamp(s.pitch/rad*1.7,-47,47);g.fillStyle="#6f9cac";g.fillRect(-90,-100,180,102+off);g.fillStyle="#947358";g.fillRect(-90,off,180,110);
      g.strokeStyle="#ffedcb";g.lineWidth=1.7;g.beginPath();g.moveTo(-80,off);g.lineTo(80,off);g.stroke();
      for(let a=-20;a<=20;a+=5){if(!a)continue;const y=off-a*1.7,half=a%10?6:12;g.strokeStyle="#e2ddbd";g.lineWidth=.8;g.beginPath();g.moveTo(-half,y);g.lineTo(half,y);g.stroke();}
      g.restore();for(const a of [-60,-45,-30,-20,-10,0,10,20,30,45,60])mark(a,Math.abs(a)%30?46:41,50,1.6,"#eee8ce");
      g.strokeStyle="#242721";g.lineWidth=5;g.beginPath();g.moveTo(-35,0);g.lineTo(-12,0);g.lineTo(-9,4);g.moveTo(35,0);g.lineTo(12,0);g.lineTo(9,4);g.stroke();
      g.strokeStyle="#f4c37c";g.lineWidth=2.5;g.stroke();circle(3.2,"#edbc79","#483c29");
      g.save();g.rotate(-s.bank);g.fillStyle="#f5c583";g.beginPath();g.moveTo(0,-50);g.lineTo(-3.4,-43);g.lineTo(3.4,-43);g.fill();g.restore();
    }
    function altitude(ft){
      for(let i=0;i<50;i++){const a=i*7.2,major=i%5===0;mark(a,major?41:46,50,major?1.6:.8);
        if(major)text(String(i/5),Math.sin(a*rad)*34,-Math.cos(a*rad)*34,9);}
      text("ALTITUDE",0,-16,7);text("FT · MSL",0,15,6,"#aeb9a5");readout(Math.round(ft)+" FT");
      pointer(ft/10000*360,26,3);pointer(ft/1000*360,45,1.65);hub();
    }
    function verticalSpeed(v){
      const angle=f=>-90+Math.sign(f)*Math.sqrt(Math.abs(f)/2000)*142;
      for(const f of [-2000,-1500,-1000,-750,-500,-250,0,250,500,750,1000,1500,2000]){
        const a=angle(f);mark(a,f%500?45:40,50,f%500?.8:1.5);if(f%500===0)text(String(Math.abs(f)/100),Math.sin(a*rad)*32,-Math.cos(a*rad)*32,8);}
      text("VSI",10,-9,8);text("×100",13,5,6,"#aeb9a5");text("UP",0,-20,5,"#c1c7b5");readout((v>=0?"+":"")+Math.round(v/10)*10);
      pointer(angle(clamp(v,-2000,2000)),43);hub();
    }
    function courseIndicator(s){
      for(let i=0;i<36;i++){
        const a=i*10;mark(a,i%3?46:41,50,i%3?.8:1.4);
        if(i%3===0){
          const hdg=(270+a)%360,heading={0:"N",90:"E",180:"S",270:"W"}[hdg]||String(hdg/10);
          text(heading,Math.sin(a*rad)*36,-Math.cos(a*rad)*36,8);
        }
      }
      text(s.aero?"AIRSHOW":"RWY 27",0,30,6,"#b1baaa");
      for(const n of [-2,-1,1,2]){g.fillStyle="#b8bfae";g.beginPath();g.arc(n*10,0,1.25,0,2*Math.PI);g.fill();g.beginPath();g.arc(0,n*10,1.25,0,2*Math.PI);g.fill();}
      if(s.aero||s.phase!=="air"||s.z>=LandingSim.runway.aim){text("OFF",0,0,9,"#e5b17b");return;}
      const lateral=Math.atan2(-s.x,Math.max(100,LandingSim.runway.length-s.z))/rad;
      const slope=LandingSim.glideAngle(s)-3;
      // Both needles point toward the desired course. Full scale is 2.5° laterally and 0.7° vertically.
      const x=clamp(lateral/2.5,-1,1)*24,y=clamp(slope/.7,-1,1)*24;
      g.strokeStyle="#e3a7c5";g.lineWidth=1.9;g.beginPath();g.moveTo(x,-22);g.lineTo(x,22);g.moveTo(-23,y);g.lineTo(23,y);g.stroke();
      g.strokeStyle="#edddaa";g.lineWidth=1.5;g.beginPath();g.arc(0,0,3.9,0,2*Math.PI);g.stroke();
    }
    resize();
    return {resize,draw(s){
      night=!!s.weather.night;
      g.clearRect(0,0,w,h);const count=w>=600?5:4;
      const r=Math.max(12,Math.min(w/(count*2.16),(h-10)/2,94));
      const group=Math.min(w,count*2.24*r),space=group/count,base=(w-group)/2;
      const v=LandingSim.indicatedKnots(s),ft=LandingSim.altitudeFeet(s),fpm=LandingSim.velocities(s).y*feet*60;
      const painters=[()=>airspeed(v),()=>attitude(s),()=>altitude(ft),()=>verticalSpeed(fpm)];
      if(count===5)painters.push(()=>courseIndicator(s));
      painters.forEach((fn,i)=>{dial(base+(i+.5)*space,h*.5,r);fn();g.restore();});
    }};
  }
  return {create};
})();
