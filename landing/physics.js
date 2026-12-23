"use strict";
const LandingSim = (() => {
  const aerobatics=typeof Aerobatics!=="undefined"?Aerobatics:require("./aerobatics.js");
  const valley=typeof AlderValley!=="undefined"?AlderValley:require("./valley.js");
  const g=9.80665, kg=1040, wing=16.2, knots=1/0.514444, feet=3.28084, rad=Math.PI/180;
  const runway={length:1520,halfWidth:18,aim:270,heading:270};
  const scenarios=[
    {name:"Clear coast",description:"Light headwind · dry runway",from:270,wind:3,gust:0,visibility:18000,wet:false,distance:2350,offset:0},
    {name:"Crosswind",description:"Gusting from the right · dry runway",from:316,wind:11,gust:4,visibility:12000,wet:false,distance:2800,offset:36},
    {name:"Rain shower",description:"Low visibility · wet runway",from:247,wind:8,gust:3,visibility:2500,wet:true,distance:2400,offset:-22},
    {name:"Moonlit approach",description:"Clear night · light wind from the right",from:285,wind:5,gust:0,visibility:17000,wet:false,night:true,distance:2680,offset:7},
    {name:"Alder Pass",description:"Alpine valley · field elevation 3,100 ft",valley:true,elevation:3100,from:280,wind:4,gust:0,visibility:23000,wet:false,distance:3280,offset:0},
    {name:"Alder Airshow",description:"Freestyle aerobatics over Alder Pass",acro:true,valley:true,elevation:3100,from:270,wind:2,gust:0,visibility:23000,wet:false,distance:2050,offset:0}
  ];
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const follow=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
  const flat=()=>({pitch:0,roll:0,rudder:0,power:0,brake:false});
  const densityHeight=s=>Math.max(0,s.h+(s.weather.valley?s.weather.elevation/feet:0));
  const indicatedKnots=s=>s.v*knots*Math.exp(-densityHeight(s)/19400);
  const altitudeFeet=s=>(s.weather.elevation??32)+s.h*feet;
  const clearance=s=>s.h-(s.weather.valley?valley.height(s.x,s.z):0);
  function valleyTrack(s){
    const lead=145;
    return Math.atan2(valley.courseX(s.z+lead)-s.x,lead);
  }
  function glideAngle(s){
    return Math.atan2(s.h+1.94,Math.max(.2,runway.aim-s.z))/rad;
  }
  function papiWhites(s){
    const angle=glideAngle(s);
    return Number(angle>2.5)+Number(angle>2.83)+Number(angle>3.17)+Number(angle>3.5);
  }
  function windAt(s){
    const w=s.weather, phase=s.time;
    const gust=w.gust*(.46*Math.sin(.51*phase)+.27*Math.sin(.93*phase+.8)+.21*Math.sin(1.73*phase));
    const a=(w.from-runway.heading)*rad, speed=(w.wind+gust)/knots;
    const shear=.72+.28*clamp(s.h/22,0,1);
    return {x:-Math.sin(a)*speed*shear,z:-Math.cos(a)*speed*shear,
      y:w.gust*.042*(Math.sin(phase*.85)+.48*Math.sin(phase*1.63))*clamp(s.h/12,0,1)};
  }
  function forces(s,alpha=s.pitch-s.gamma){
    const rho=1.225*Math.exp(-densityHeight(s)/9700);
    const q=.5*rho*wing*s.v*s.v;
    const stallAngle=(15.0-s.flaps*.055)*rad;
    const zeroLift=.23+s.flaps*.011;
    const liftSlope=5.0;
    const linear=zeroLift+liftSlope*alpha;
    const clMax=zeroLift+liftSlope*stallAngle;
    const cl=alpha>stallAngle?Math.max(.34,clMax-2.8*(alpha-stallAngle)):clamp(linear,-.9,clMax);
    const groundEffect=1-.36*Math.exp(-Math.max(0,s.h)/1.65);
    const cd=.033+s.flaps*.00086+.062*cl*cl*groundEffect+.22*s.slip*s.slip+1.7*Math.max(0,alpha-stallAngle);
    const maxThrust=Math.min(2650,97000/Math.max(25,s.v));
    return {lift:q*cl,drag:q*cd,thrust:60+s.engine*(maxThrust-60),maxThrust,stallAngle,alpha};
  }
  function velocities(s){
    if(s.aero)return s.aero.velocity;
    if(s.phase==="rollout"||s.phase==="stopped")return {x:s.groundSpeed*Math.sin(s.course),y:0,z:s.groundSpeed*Math.cos(s.course)};
    const w=windAt(s),v=s.v*Math.cos(s.gamma);
    return {x:v*Math.sin(s.course)+w.x,y:s.v*Math.sin(s.gamma)+w.y,z:v*Math.cos(s.course)+w.z};
  }
  function reset(i=0){
    const weather=scenarios[i];
    const s={weather,index:i,phase:"air",x:weather.offset,z:-weather.distance,h:(weather.distance+runway.aim)*Math.tan(3*rad),
      pitch:0,bank:0,course:0,gamma:-3*rad,slip:0,rollRate:0,pitchRate:0,v:65/knots,
      throttle:.25,engine:.25,flaps:20,flapSetting:20,time:0,groundSpeed:0,contacts:0,contact:null,
      reason:"",braking:false,bump:0,assist:false,usedCopilot:false,landingLight:!!weather.night,
      aileron:0,elevator:0,rudderDeflection:0,propAngle:0,wheelAngle:0,wheelOmega:0,gearCompression:0,
      touchTime:-1,touchX:0,touchZ:0,touchHeading:0,
      stall:false,trim:0,trimAlpha:0,lowest:Infinity,climbTime:0};
    if(weather.acro)return aerobatics.reset(s);
    if(weather.valley){
      s.x=valley.courseX(s.z);
      s.h=(valley.distance(s.z)+runway.aim)*Math.tan(3*rad);
      s.v*=Math.exp(densityHeight(s)/19400);
    }
    const w=windAt(s);
    s.course=Math.asin(-w.x/s.v);
    s.gamma=-Math.atan(Math.tan(3*rad)*(s.v+w.z)/s.v);
    if(weather.valley){
      const track=Math.atan(valley.slope(s.z)),sideWind=w.x*Math.cos(track)-w.z*Math.sin(track);
      s.course=track-Math.asin(sideWind/s.v);
    }
    s.pitch=s.gamma+(kg*g*Math.cos(s.gamma)/(.5*1.225*Math.exp(-densityHeight(s)/9700)*wing*s.v*s.v)-.23-.011*s.flaps)/5;
    s.trimAlpha=s.pitch-s.gamma;
    const f=forces(s);
    s.throttle=s.engine=clamp((f.drag+kg*g*Math.sin(s.gamma)-60)/(f.maxThrust-60),0,1);
    return s;
  }
  function guide(s){
    const vel=velocities(s),w=windAt(s);
    const inValley=s.weather.valley&&s.z<valley.bendEnd;
    const goalHeight=Math.max(0,(runway.aim+(inValley?valley.distance(s.z):-s.z))*Math.tan(3*rad));
    const desiredSide=clamp(-s.x*.085,-5,5);
    let desiredCourse=Math.asin(clamp((desiredSide-w.x)/Math.max(14,s.v),-.7,.7));
    if(inValley){
      const track=valleyTrack(s),sideWind=w.x*Math.cos(track)-w.z*Math.sin(track);
      desiredCourse=track-Math.asin(clamp(sideWind/s.v,-.6,.6));
    }
    const wantedBank=clamp(wrap(desiredCourse-s.course)*2.6,-16*rad,16*rad);
    const glideSink=clamp(-Math.tan(3*rad)*Math.max(15,inValley?Math.hypot(vel.x,vel.z):vel.z)+(goalHeight-s.h)*.16,-3.1,-.8);
    const flare=s.h<5.2 && s.z>-120;
    const intendedSink=flare?-clamp(.34+.24*s.h,.37,1.7):glideSink;
    const vs=vel.y;
    const speedGoal=(flare?60:65)/knots*(s.weather.valley?Math.exp(densityHeight(s)/19400):1);
    const reqLift=kg*(g*Math.cos(s.gamma)+clamp((intendedSink-vs)*1.0,-2.4,2.6))/Math.max(.65,Math.cos(s.bank));
    const alpha=(reqLift/(.5*1.225*Math.exp(-densityHeight(s)/9700)*wing*s.v*s.v)-.23-s.flaps*.011)/5;
    const wantedPitch=clamp(s.gamma+alpha,-7*rad,(flare?11:10)*rad);
    const f=forces(s);
    const power=flare?0:clamp((f.drag+kg*g*Math.sin(s.gamma)+kg*(speedGoal-s.v)*.44-60)/(f.maxThrust-60),0,1);
    const desiredSlip=flare?clamp(-s.course,-12*rad,12*rad):0;
    const restore=.55*(s.pitch-s.gamma-s.trimAlpha-s.trim*rad);
    return {pitch:clamp((wantedPitch-s.pitch)*8+restore/(8*rad),-1,1),roll:clamp((wantedBank-s.bank)*3,-1,1),
      rudder:flare?desiredSlip/(12*rad):0,power:0,brake:s.phase==="rollout",powerTarget:power};
  }
  function end(s,reason){s.phase="failed";s.reason=reason;}
  function contact(s,vel){
    const sink=Math.max(0,-vel.y);
    if(s.z<0||s.z>runway.length||Math.abs(s.x)>runway.halfWidth){end(s,s.z<0?"Touched down before the threshold":s.z>runway.length?"Touched down beyond the runway":"Touched down outside the runway");return;}
    s.contacts++;s.touchTime=s.time;s.touchX=s.x;s.touchZ=s.z;s.touchHeading=s.course+s.slip;
    if(!s.contact)s.contact={sink,speed:indicatedKnots(s),z:s.z,x:s.x,bank:s.bank/rad,heading:wrap(s.course+s.slip)/rad};
    s.contact.sink=Math.max(s.contact.sink,sink);
    if(sink>4.0||Math.abs(s.bank)>11*rad||s.pitch< -4*rad||s.pitch>16*rad){
      end(s,sink>4?"Excessive vertical speed at touchdown":Math.abs(s.bank)>11*rad?"Wingtip struck the runway":"Unsafe touchdown attitude");return;
    }
    s.bump=clamp(sink*.45,.1,1.4);
    if(sink>2.25&&s.contacts===1){s.h=.02;s.gamma=Math.asin(clamp(sink*.29/s.v,0,.15));s.pitchRate*=-.35;return;}
    const bodyHeading=s.course+s.slip;
    s.phase="rollout";s.groundSpeed=Math.hypot(vel.x,vel.z);s.course=Math.atan2(vel.x,vel.z);
    s.slip=wrap(bodyHeading-s.course);s.gamma=0;s.stall=false;
  }
  function step(s,manual,dt){
    if(s.phase!=="air"&&s.phase!=="rollout")return;
    s.time+=dt;s.bump*=Math.exp(-3*dt);
    const c=s.assist?guide(s):manual;
    s.aileron=follow(s.aileron,c.roll,12,dt);s.elevator=follow(s.elevator,c.pitch,12,dt);
    s.rudderDeflection=follow(s.rudderDeflection,c.rudder,12,dt);
    s.propAngle=(s.propAngle+(82+s.engine*162)*dt)%(2*Math.PI);
    const rolling=s.phase==="rollout";
    s.wheelOmega=follow(s.wheelOmega,rolling?s.groundSpeed/.255:0,rolling?9:1.2,dt);
    s.wheelAngle=(s.wheelAngle+s.wheelOmega*dt)%(2*Math.PI);
    s.gearCompression=follow(s.gearCompression,rolling?.075+.13*s.bump:0,14,dt);
    if(s.assist)s.throttle=follow(s.throttle,s.phase==="rollout"?0:c.powerTarget,2.7,dt);
    else s.throttle=clamp(s.throttle+c.power*.38*dt,0,1);
    s.engine=follow(s.engine,s.throttle,1.8,dt);
    s.flaps+=clamp(s.flapSetting-s.flaps,-7*dt,7*dt);
    s.braking=c.brake && s.phase==="rollout";
    if(s.aero){aerobatics.step(s,c,dt,windAt(s),valley.height);return;}
    if(s.phase==="rollout"){
      const w=windAt(s),gsp=s.groundSpeed;
      const steering=s.assist?clamp((-s.x*.035-wrap(s.course)*2),-.7,.7):clamp(c.rudder+c.roll*.45,-1,1);
      s.course+=steering*clamp(.44-gsp*.008,.12,.44)*clamp(gsp/3,0,1)*dt;
      const stopping=(s.weather.wet?2.15:3.85)*(s.braking?1:0);
      const drag=.16+.00098*gsp*gsp+stopping;
      s.groundSpeed=Math.max(0,gsp+(s.engine*2.15-drag)*dt);
      s.v=Math.max(0,Math.hypot(s.groundSpeed*Math.sin(s.course)-w.x,s.groundSpeed*Math.cos(s.course)-w.z));
      s.x+=s.groundSpeed*Math.sin(s.course)*dt;s.z+=s.groundSpeed*Math.cos(s.course)*dt;
      s.bank=follow(s.bank,0,4,dt);s.slip=follow(s.slip,0,3,dt);s.pitch=follow(s.pitch,0,1.5,dt);
      if(Math.abs(s.x)>runway.halfWidth||s.z>runway.length)end(s,"Runway excursion during rollout");
      else if(s.groundSpeed<.65){s.groundSpeed=0;s.phase="stopped";}
      return;
    }
    s.rollRate=follow(s.rollRate,c.roll*34*rad-s.bank*.14,4.2,dt);
    const pitchStability=.55*(s.pitch-s.gamma-s.trimAlpha-s.trim*rad);
    s.pitchRate=follow(s.pitchRate,c.pitch*8*rad-pitchStability-(s.stall?3.8*rad:0),3.5,dt);
    s.bank=clamp(s.bank+s.rollRate*dt,-65*rad,65*rad);
    s.pitch=clamp(s.pitch+s.pitchRate*dt,-29*rad,29*rad);
    s.slip=follow(s.slip,c.rudder*12*rad,2.7,dt);
    const f=forces(s);
    s.stall=f.alpha>f.stallAngle-1.4*rad;
    const acceleration=(f.thrust*Math.cos(f.alpha)-f.drag)/kg-g*Math.sin(s.gamma);
    const turning=f.lift*Math.sin(s.bank)/(kg*Math.max(12,s.v*Math.cos(s.gamma)));
    const climb=(f.lift*Math.cos(s.bank)+f.thrust*Math.sin(f.alpha)-kg*g*Math.cos(s.gamma))/(kg*Math.max(s.v,12));
    s.course=wrap(s.course+(turning+s.slip*.11)*dt);
    s.gamma=clamp(s.gamma+climb*dt,-55*rad,38*rad);
    s.v=clamp(s.v+acceleration*dt,10,90);
    const v=velocities(s);
    s.x+=v.x*dt;s.z+=v.z*dt;s.h+=v.y*dt;
    s.lowest=Math.min(s.lowest,s.h);
    if(s.engine>.83 && v.y>1.6 && s.lowest<55 && !s.contacts)s.climbTime+=dt;else s.climbTime=0;
    if(s.weather.valley&&s.h>0&&clearance(s)<=0){end(s,"Contact with the valley slope");}
    else if(s.h<=0){s.h=0;contact(s,v);}
    else if(s.climbTime>5 && s.h>s.lowest+17){s.phase="missed";s.reason="A positive climb was established after the low approach.";}
    else if(s.z>runway.length+300)end(s,"Passed the airfield without landing");
    else if(Math.abs(s.x)>4000||s.z< -7200||s.h>1400)end(s,"Left the approach area");
  }
  return {reset,step,guide,indicatedKnots,altitudeFeet,clearance,valleyTrack,velocities,windAt,glideAngle,papiWhites,runway,scenarios,knots,feet,rad,flat,clamp,wrap};
})();
if(typeof module!=="undefined" && module.exports)module.exports=LandingSim;
