"use strict";
const LandingCamera = (() => {
  const {rad,clamp,wrap}=LandingSim;
  const modes=["chase","orbit","wing","runway","cockpit"];
  const runwayEye=[-49,3.3,320];
  function airframeAxes(s){
    if(s.aero)return s.aero.axes;
    const nose=s.course+s.slip,sy=Math.sin(nose),cy=Math.cos(nose),sp=Math.sin(s.pitch),cp=Math.cos(s.pitch),sb=Math.sin(s.bank),cb=Math.cos(s.bank);
    return {forward:[sy*cp,sp,cy*cp],right:[cy*cb+sy*sp*sb,-cp*sb,-sy*cb+cy*sp*sb],up:[cy*sb-sy*sp*cb,cp*cb,-sy*sb-cy*sp*cb]};
  }
  function wingCamera(s,w,h){
    const body=airframeAxes(s);
    const orient=(x,y,z)=>body.right.map((v,i)=>v*x+body.up[i]*y+body.forward[i]*z);
    const az=29*rad,el=-7*rad,sy=Math.sin(az),co=Math.cos(az),sp=Math.sin(el),cp=Math.cos(el);
    const mount=orient(-5.32,2.12,-2.28);
    const eye=[s.x+mount[0],s.h-s.gearCompression+mount[1],s.z+mount[2]];
    return {w,h,eye,cx:w*.48,cy:h*.46,f:Math.min(w*.59,h*1.05),right:orient(co,0,-sy),up:orient(-sy*sp,cp,-co*sp),forward:orient(sy*cp,sp,co*cp),exterior:true,view:"wing"};
  }
  function create(){
    let bearing=-59*rad,elevation=14*rad,zoom=1;
    let showEye=null,showTarget=null;
    let lastView,lastTime=-1,heading=0,bank=0,velocityY=0;
    function orbit(dx,dy){
      bearing=wrap(bearing+dx*.008);elevation=clamp(elevation+dy*.005,-12*rad,75*rad);
    }
    function resetOrbit(){bearing=-59*rad;elevation=14*rad;zoom=1;}
    function frame(s,w,h,view){
      const dt=clamp(s.time-lastTime,0,.25),reset=view!==lastView||s.time<lastTime;
      const nose=s.course+s.slip,vel=LandingSim.velocities(s);
      const track=Math.hypot(vel.x,vel.z)>2?Math.atan2(vel.x,vel.z):s.course;
      const desired=track+wrap(nose-track)*.30;
      if(reset){heading=desired;bank=s.bank;velocityY=vel.y;}
      else{
        heading+=wrap(desired-heading)*(-Math.expm1(-dt*2.9));
        bank+=(s.bank-bank)*(-Math.expm1(-dt*3.2));
        velocityY+=(vel.y-velocityY)*(-Math.expm1(-dt*2.1));
      }
      lastTime=s.time;lastView=view;
      if(view==="wing")return wingCamera(s,w,h);
      const baseFocus=Math.max(w*.70,h*.73);
      let eye,yaw,pitch,roll=0,f=baseFocus,cx=w*.5,cy=h*.47;
      if(view==="cockpit"&&s.aero){
        const body=s.aero.axes,tilt=-4.4*rad,co=Math.cos(tilt),si=Math.sin(tilt),position=[s.x,s.h,s.z];
        eye=position.map((v,i)=>v+body.up[i]*1.94);
        const forward=body.forward.map((v,i)=>v*co+body.up[i]*si);
        const up=body.up.map((v,i)=>v*co-body.forward[i]*si);
        return {w,h,eye,cx,cy,f,right:body.right,up,forward,exterior:false,view};
      }
      if(view==="cockpit"){
        eye=[s.x,s.h+1.94+s.bump*Math.sin(s.time*27)*.14,s.z];
        yaw=nose;pitch=s.pitch-4.4*rad;roll=s.bank;
      }else{
        let target=[s.x,s.h+1.22,s.z];
        if(view==="airshow"&&s.aero){
          const a=s.aero,box=a.loopFrame,sy=Math.sin(a.showHeading),co=Math.cos(a.showHeading);
          let span=0;
          if(box&&box.until>=s.time){
            const size=box.max.map((v,i)=>v-box.min[i]);span=Math.max(...size)*.51;
            const mix=clamp((span-12)/40,0,.88);
            target=target.map((v,i)=>v+((box.min[i]+box.max[i])*.5-v)*mix);
          }
          const lens=Math.max(w*.66,h*.68),distance=Math.max(20,lens*12/(w*.48),span*lens/Math.max(1,Math.min(w,h)*.37));
          const side=clamp(.78+span*.004,.78,.97),behind=Math.sqrt(1-side*side);
          const offset=[(side*co-behind*sy)*distance,distance*.21,(-side*sy-behind*co)*distance];
          if(reset||!showTarget){showTarget=target.slice();showEye=offset.slice();}
          else{
            // Track translation tightly while allowing the lens framing to open up around the actual loop.
            const k=-Math.expm1(-dt*8),widen=-Math.expm1(-dt*2.7);
            showTarget=showTarget.map((v,i)=>v+(target[i]-v)*k);
            showEye=showEye.map((v,i)=>v+(offset[i]-v)*widen);
          }
          const v=a.velocity;
          target=showTarget.map((p,i)=>p+(i===0?v.x:i===1?v.y:v.z)*.095*(1-clamp(span/50,0,1)));
          eye=target.map((v,i)=>v+showEye[i]);f=lens;cy=h*.52;
        }else if(view==="runway"){
          eye=runwayEye;
          const distance=Math.hypot(s.x-eye[0],s.h+1.22-eye[1],s.z-eye[2]);
          // A trackside camera pans with the trainer and smoothly widens its lens as it passes.
          f=clamp(distance*Math.min(w*.040,h*.085),baseFocus*1.08,baseFocus*18);
          cy=h*.51;
        }else if(view==="chase"){
          const distance=Math.max(15.9,baseFocus*10.3/(w*.56));
          const lateral=-3.25,sy=Math.sin(heading),co=Math.cos(heading);
          eye=[s.x-distance*sy+lateral*co,s.h+4.3-clamp(velocityY,-5,5)*.11,s.z-distance*co-lateral*sy];
          target=[s.x+sy*7,s.h+2.6,s.z+co*7];cy=h*.52;roll=bank*.07;
        }else{
          const preview=view==="preview";
          const az=(s.aero?s.aero.showHeading:nose)+(preview?-.93:bearing),el=preview?.21:elevation;
          const radius=preview?Math.max(12.8,baseFocus*10.3/(w*.72)):Math.max(12.8,baseFocus*10.3/(w*.73))*zoom;
          const span=radius*Math.cos(el);
          eye=[s.x+span*Math.sin(az),Math.max(1.1,s.h+1.32+radius*Math.sin(el)),s.z-span*Math.cos(az)];
          if(preview){cx=w*(w>=740?.70:.51);cy=h*(w<=520?.32:.57);}
          else cy=h*.51;
        }
        if(s.weather.valley&&view!=="runway")eye[1]=Math.max(eye[1],AlderValley.height(eye[0],eye[2])+1.1);
        const dx=target[0]-eye[0],dz=target[2]-eye[2];yaw=Math.atan2(dx,dz);pitch=Math.atan2(target[1]-eye[1],Math.hypot(dx,dz));
      }
      const sy=Math.sin(yaw),co=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch),sb=Math.sin(roll),cb=Math.cos(roll);
      const forward=[sy*cp,sp,co*cp],horizontal=[co,0,-sy],vertical=[-sy*sp,cp,-co*sp];
      const right=horizontal.map((v,i)=>v*cb-vertical[i]*sb),up=vertical.map((v,i)=>v*cb+horizontal[i]*sb);
      return {w,h,cx,cy,f,eye,right,up,forward,exterior:view!=="cockpit",view};
    }
    return {frame,orbit,resetOrbit,zoomBy(factor){zoom=clamp(zoom*factor,.72,1.65);}};
  }
  return {create,modes,runwayEye,airframeAxes};
})();
