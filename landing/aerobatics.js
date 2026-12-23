"use strict";
const Aerobatics=(()=>{
  const rad=Math.PI/180,tau=2*Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const smooth=(a,b,k,dt)=>a+(b-a)*(-Math.expm1(-k*dt));
  const figures={
    roll:{name:"Aileron roll",points:200},
    loop:{name:"Inside loop",points:400},
    inverted:{name:"Inverted hold",points:250}
  };
  // Rotate a pair of local axes together so controls stay relative to the wings through vertical flight.
  function rotate(a,b,angle){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let i=0;i<3;i++){const x=a[i],y=b[i];a[i]=x*c+y*s;b[i]=y*c-x*s;}
  }
  function reset(s){
    s.x=0;s.z=-2050;s.h=655;s.v=75;s.pitch=s.gamma=s.bank=s.course=s.slip=0;
    s.flapSetting=s.flaps=0;s.throttle=s.engine=.85;s.assist=false;
    s.aero={axes:{right:[1,0,0],up:[0,1,0],forward:[0,0,1]},velocity:{x:0,y:0,z:s.v},sink:0,yawRate:0,
      smoke:true,plume:[],nextPuff:0,stroke:0,roll:null,loop:null,loopFrame:null,hold:0,invertedAward:false,
      counts:{roll:0,loop:0,inverted:0},score:0,award:null,showHeading:0};
    return s;
  }
  function award(s,id){
    const a=s.aero;a.counts[id]++;a.score+=figures[id].points;a.award={id,time:s.time};
  }
  function bounds(s){return {min:[s.x,s.h,s.z],max:[s.x,s.h,s.z],until:s.time};}
  function score(s,dt){
    const a=s.aero,{forward:f,up}=a.axes;
    const upright=up[1]>.88&&Math.abs(f[1])<.36;
    if(!a.roll&&!(a.award?.id==="roll"&&s.time-a.award.time<.20)&&upright&&Math.abs(s.rollRate)>.34&&Math.abs(s.pitchRate)<.32){
      a.roll={nose:f.slice(),sign:Math.sign(s.rollRate),angle:0,inverted:false,time:s.time};
    }
    if(a.roll){
      const r=a.roll;r.angle+=r.sign*s.rollRate*dt;r.inverted||=up[1]<-.77;
      if(dot(f,r.nose)<.79||r.angle<-.15||s.time-r.time>14)a.roll=null;
      else if(r.inverted&&r.angle>tau-.20&&upright){award(s,"roll");a.roll=null;}
    }
    if(!a.loop&&!(a.award?.id==="loop"&&s.time-a.award.time<.65)&&upright&&s.pitchRate>.24&&Math.abs(s.rollRate)<.4){
      const heading=Math.atan2(f[0],f[2]);
      a.loop={heading,last:Math.atan2(f[1],Math.hypot(f[0],f[2])),angle:0,inverted:false,startH:s.h,time:s.time};
      a.loopFrame=bounds(s);
    }
    if(a.loop){
      const l=a.loop,sy=Math.sin(l.heading),co=Math.cos(l.heading),along=f[0]*sy+f[2]*co;
      const angle=Math.atan2(f[1],along);
      l.angle+=wrap(angle-l.last);l.last=angle;
      l.inverted||=up[1]<-.64&&s.h>l.startH+40;
      const box=a.loopFrame,position=[s.x,s.h,s.z];
      for(let i=0;i<3;i++){box.min[i]=Math.min(box.min[i],position[i]);box.max[i]=Math.max(box.max[i],position[i]);}
      box.until=s.time+1.2;
      if(Math.abs(f[0]*co-f[2]*sy)>.53||l.angle<-.24||s.time-l.time>23)a.loop=null;
      else if(l.inverted&&l.angle>tau-.14&&upright&&along>.87&&Math.abs(s.h-l.startH)<100){
        award(s,"loop");box.until=s.time+2.5;a.loop=null;
      }
    }
    const steady=up[1]<-.93&&Math.abs(f[1])<.26&&Math.abs(s.rollRate)<.41&&Math.abs(s.pitchRate)<.22;
    if(steady){
      a.hold+=dt;
      if(a.hold>=2&&!a.invertedAward){award(s,"inverted");a.invertedAward=true;}
    }else a.hold=0;
    if(up[1]>-.55)a.invertedAward=false;
    if(!a.loop&&up[1]>.60&&Math.abs(f[1])<.60)
      a.showHeading=wrap(a.showHeading+wrap(s.course-a.showHeading)*(-Math.expm1(-1.4*dt)));
  }
  function emission(s){
    const {right,forward,up}=s.aero.axes;
    const tip=sign=>[s.x,s.h,s.z].map((p,i)=>p+right[i]*sign*4.93+up[i]*1.26-forward[i]*.55);
    return {time:s.time,stroke:s.aero.stroke,tips:[tip(-1),tip(1)]};
  }
  function plume(s){
    const a=s.aero;
    while(a.plume.length&&a.plume[0].time<s.time-13)a.plume.shift();
    if(!a.smoke||s.time<a.nextPuff)return;
    a.plume.push(emission(s));a.nextPuff=s.time+.048;
  }
  function step(s,c,dt,wind,terrain){
    const a=s.aero,{forward:f,up,right}=a.axes;
    const authority=clamp((s.v-20)/46,.27,1.12);
    const neutralBank=wrap(s.bank-(up[1]<0?Math.PI:0));
    const settle=Math.abs(neutralBank)<.50&&Math.abs(f[1])<.40?-neutralBank*2.7:0;
    s.rollRate=smooth(s.rollRate,c.roll*2.05*authority+(1-Math.abs(c.roll))*settle,c.roll?5.8:12,dt);
    s.pitchRate=smooth(s.pitchRate,c.pitch*.66*(.66+.34*authority),5.8,dt);
    a.yawRate=smooth(a.yawRate,c.rudder*.34,4.5,dt);
    rotate(up,right,s.rollRate*dt);
    rotate(f,up,s.pitchRate*dt);
    rotate(f,right,a.yawRate*dt);
    // Bank curves the track. Climbing trades speed for height, diving restores it.
    const turn=-right[1]*9.81/Math.max(23,s.v)*dt,co=Math.cos(turn),si=Math.sin(turn);
    for(const axis of [f,up,right]){const x=axis[0],z=axis[2];axis[0]=x*co+z*si;axis[2]=z*co-x*si;}
    s.pitch=Math.asin(clamp(f[1],-1,1));s.bank=Math.atan2(-right[1],up[1]);
    if(Math.hypot(f[0],f[2])>.0001)s.course=Math.atan2(f[0],f[2]);
    s.v=clamp(s.v+((36+46*s.engine-s.v)*.12-8*f[1]-.85*Math.abs(s.pitchRate))*dt,19,111);
    s.stall=s.v<27;
    a.sink=smooth(a.sink,-1.6*(1-up[1])-Math.max(0,30-s.v)*.86,1.8,dt);
    const v=a.velocity;v.x=f[0]*s.v+wind.x;v.y=f[1]*s.v+a.sink+wind.y;v.z=f[2]*s.v+wind.z;
    s.gamma=Math.atan2(v.y,Math.hypot(v.x,v.z));
    s.x+=v.x*dt;s.h+=v.y*dt;s.z+=v.z*dt;
    const ground=terrain(s.x,s.z);
    if(s.h+1.25-ground<Math.max(.8,Math.abs(right[1])*5.1)){
      s.phase="failed";s.reason="Terrain contact";return;
    }
    if(Math.hypot(s.x,s.z)>7400||s.h>3900){s.phase="finished";s.reason="Left the display area";return;}
    score(s,dt);plume(s);
  }
  return {reset,step,figures,emission};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=Aerobatics;
