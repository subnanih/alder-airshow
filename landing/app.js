"use strict";
(()=>{
  const $=id=>document.getElementById(id);
  const {rad,feet,knots,clamp}=LandingSim, keys=new Set(), pedals=new Map();
  let s=LandingSim.reset(),mode="brief",previous="brief",world,ready=false,drag=null,view="chase",trimNotice=0;
  const drawChart=ValleyChart.create($("routeMap"));
  let look=null;
  const moveButtons={rudderLeft:"left",rudderRight:"right",brake:"brake",rollLeft:"rollLeft",rollRight:"rollRight",pull:"pull"};
  let last=null,accumulator=0,visualTime=0,hudTime=0,soundOn=false,audio=null,audioBlocked=false;
  const fixed=1/90;
  const panel=LandingInstruments.create($("instruments"));
  const papiLamps=[...$("papi").querySelectorAll("i")],sessionBests=new Map();
  function bestKey(){return "short-final.rwy27.centerline.v1."+s.weather.name;}
  function readBest(){
    const key=bestKey();
    let best=sessionBests.get(key)??Infinity;
    try{
      const saved=localStorage.getItem(key);
      if(saved!==null&&/^\d+$/.test(saved))best=Math.min(best,Number(saved));
    }catch{/* Some file viewers only allow a session record. */}
    return best;
  }
  function centerlineResult(){
    if(s.usedCopilot)return "Copilot assisted · fly manually to set a centerline record.";
    const score=Math.round(Math.abs(s.contact.x)*10),best=readBest();
    if(score<best){
      sessionBests.set(bestKey(),score);
      try{localStorage.setItem(bestKey(),String(score));}catch{/* Kept for this session. */}
      return (best===Infinity?"First manual landing":"New personal best")+" · "+(score/10).toFixed(1)+" m off centerline.";
    }
    return (score===best?"Matched your best":"Personal best")+" · "+(best/10).toFixed(1)+" m off centerline.";
  }
  function initAudio(){
    if(audio||audioBlocked)return;
    try{
      const C=window.AudioContext||window.webkitAudioContext,a=new C(),master=a.createGain();master.gain.value=0;master.connect(a.destination);
      const osc=a.createOscillator(),engine=a.createGain(),filter=a.createBiquadFilter();
      osc.type="sawtooth";osc.frequency.value=46;filter.type="lowpass";filter.frequency.value=285;filter.Q.value=.45;
      osc.connect(filter);filter.connect(engine);engine.connect(master);osc.start();
      const buf=a.createBuffer(1,a.sampleRate*2,a.sampleRate),p=buf.getChannelData(0);
      let prev=0;for(let i=0;i<p.length;i++){prev=(prev+.18*(Math.random()*2-1))/1.04;p[i]=prev;}
      const wind=a.createBufferSource(),windGain=a.createGain();wind.buffer=buf;wind.loop=true;wind.connect(windGain);windGain.connect(master);wind.start();
      const alarm=a.createOscillator(),warn=a.createGain();alarm.frequency.value=610;alarm.type="sine";alarm.connect(warn);warn.connect(master);warn.gain.value=0;alarm.start();
      audio={a,master,osc,engine,filter,windGain,warn};
    }catch{audioBlocked=true;}
  }
  function updateAudio(){
    if(!audio)return;
    const {a,master,osc,engine,filter,windGain,warn}=audio,t=a.currentTime;
    let volume=.41,doppler=1,cutoff=350+s.engine*850;
    if(view==="runway"){
      const eye=LandingCamera.runwayEye,dx=s.x-eye[0],dy=s.h+1.3-eye[1],dz=s.z-eye[2],distance=Math.hypot(dx,dy,dz);
      const v=LandingSim.velocities(s),receding=(dx*v.x+dy*v.y+dz*v.z)/distance;
      doppler=343/(343+receding);volume*=Math.min(1,65/distance);cutoff*=.68+.32*Math.min(1,140/distance);
    }else if(view==="cockpit"){volume=.35;cutoff=160+s.engine*590;}
    master.gain.setTargetAtTime((mode==="flight")&&soundOn?volume:0,t,.07);
    osc.frequency.setTargetAtTime((31+46*s.engine)*doppler,t,.08);
    filter.frequency.setTargetAtTime(cutoff,t,.1);engine.gain.setTargetAtTime(.055+s.engine*.12,t,.13);
    windGain.gain.setTargetAtTime(.07+Math.min(.17,s.v*.002)+(s.weather.wet?.10:0)+(s.phase==="rollout"?s.groundSpeed*.011:0),t,.1);
    warn.gain.setTargetAtTime(s.stall&&s.phase==="air"?.11:0,t,.05);
  }
  function thump(){
    if(!audio||!soundOn)return;const {a,master}=audio,t=a.currentTime,o=a.createOscillator(),gain=a.createGain();
    o.frequency.setValueAtTime(90,t);o.frequency.exponentialRampToValueAtTime(32,t+.13);gain.gain.setValueAtTime(.22,t);gain.gain.exponentialRampToValueAtTime(.001,t+.19);
    o.connect(gain);gain.connect(master);o.start(t);o.stop(t+.2);o.onended=()=>{o.disconnect();gain.disconnect();};
  }
  function clearInputs(){keys.clear();pedals.clear();drag=null;look=null;$("dragStick").hidden=true;for(const b of document.querySelectorAll(".pedal"))b.classList.remove("held");}
  function viewControls(){
    const cameraAvailable=mode==="flight";
    $("sim").dataset.view=view;$("camera").value=view;$("camera").hidden=!cameraAvailable;
    $("orbitPad").hidden=!cameraAvailable||view!=="orbit";
    const outside=(cameraAvailable||(mode==="modal"&&previous==="flight"))&&view!=="cockpit";
    $("sim").dataset.outside=String(outside);
    $("outsideReadout").hidden=!outside;$("dials").hidden=outside;world?.resize();if(!outside)panel.resize();
  }
  function setMode(next){
    clearInputs();mode=next;$("sim").dataset.mode=mode;
    $("sim").dataset.light=s.weather.night?"night":"day";
    $("nightHelp").hidden=!s.weather.night;$("landingLight").hidden=next!=="flight"||!s.weather.night;
    $("brief").hidden=next!=="brief";$("modal").hidden=next!=="modal";$("result").hidden=next!=="result";$("flightHud").hidden=next!=="flight";
    $("pause").hidden=next!=="flight";$("assist").disabled=next!=="flight";
    $("sim").dataset.aero=String(!!s.aero);$("assist").hidden=!!s.aero;
    $("finish").hidden=$("smoke").hidden=!s.aero||next!=="flight";
    $("stuntYoke").hidden=$("aeroHelp").hidden=!s.aero;
    $("airshowCamera").hidden=!s.aero;viewControls();
    $("throttle").disabled=next!=="flight";for(const b of document.querySelectorAll("[data-flap],.pedal"))b.disabled=next!=="flight";
    $("help").disabled=next==="modal";last=null;accumulator=0;updateAudio();
  }
  function showBrief(){
    const i=Number($("conditions").value);s=LandingSim.reset(i);
    const mountain=s.weather.valley,field=mountain?"Alder Pass":"Plover Bay";
    document.title="Short Final · "+field;$("fieldName").textContent=field;
    $("fieldUse").textContent=s.aero?"AIRSHOW":"RWY 27";$("demo").hidden=!!s.aero;
    $("startText").textContent=s.aero?"Fly stunts":"Fly approach";
    $("briefTitle").textContent=s.aero?"Alder Airshow":"Short Final";
    $("briefField").textContent=mountain?"Alder Pass Airfield":"Plover Bay Regional";
    $("briefLead").textContent=s.aero?"Fly a roll, a loop, and a two-second inverted hold. Use the arrow keys or hold the on-screen flight controls.":mountain?"Follow the river through the valley. At the bridge, bank left onto Runway 27 and land.":"Land a light trainer on Runway 27, then brake to a full stop.";
    if(s.aero){
      const pose={...LandingSim.flat(),roll:-.44,pitch:.14};
      for(let step=0;step<75;step++)LandingSim.step(s,pose,1/90);
    }else if(mountain){s.z=-2190;s.x=AlderValley.courseX(s.z);s.h=127;s.course=.70;s.bank=-6*rad;}
    else {s.x=-56;s.z=-610;s.h=42;s.course=4.3*rad;s.pitch=1.7*rad;}
    $("weatherBrief").textContent=s.weather.description+" · "+s.weather.wind+" kt";
    const best=s.aero?Infinity:readBest();$("bestBrief").hidden=!Number.isFinite(best);
    if(Number.isFinite(best))$("bestBrief").textContent="Your best · "+(best/10).toFixed(1)+" m off centerline";
    setMode("brief");updateHUD();render();
  }
  function start(assisted){
    if(!ready)return;s=LandingSim.reset(Number($("conditions").value));s.assist=!s.aero&&assisted;
    view=s.aero?"airshow":"chase";trimNotice=0;world.camera.resetOrbit();
    setMode("flight");if(audio&&soundOn)audio.a.resume().catch(()=>{});updateHUD();render();
  }
  function setAssist(value){s.assist=value;if(value)s.usedCopilot=true;$("assist").setAttribute("aria-pressed",String(value));$("assist").textContent=value?"Copilot on":"Copilot off";}
  function takeControls(){if(s.assist)setAssist(false);}
  function modal(title){
    if(mode==="modal")return;previous=mode;setMode("modal");$("modalTitle").textContent=title;
    $("restart").textContent="Choose flight";
    $("resume").textContent=previous==="flight"?"Resume flight":"Back";$("restart").hidden=previous!=="flight";$("resume").focus();
  }
  function resume(){setMode(previous);updateHUD();render();(previous==="flight"?$("pause"):previous==="result"?$("again"):$("start")).focus({preventScroll:true});}
  function result(){
    const ok=s.phase==="stopped",missed=s.phase==="missed",t=s.contact;
    setMode("result");$("resultLabel").textContent=ok?"RUNWAY 27 · LANDING REPORT":"APPROACH ENDED";
    $("resultTitle").textContent=ok?(s.contacts>1?"Bounce recovered":t.sink<1.3?"Soft landing":t.sink<2.1?"Safe landing":"Firm landing"):missed?"Go-around established":"Landing incomplete";
    $("resultDetail").textContent=ok?"Stopped on the runway with "+Math.round(1520-s.z)+" m remaining.":missed?s.reason:s.reason+".";
    const dl=$("scores");dl.replaceChildren();
    let rows=t?[["Touchdown speed",Math.round(t.speed)+" kt"],["Vertical speed",Math.round(t.sink*feet*60)+" ft/min down"],["From threshold",Math.round(t.z)+" m"],["Centerline offset",Math.abs(t.x).toFixed(1)+" m"]]:[["Airspeed",Math.round(LandingSim.indicatedKnots(s))+" kt"],["Position",s.z<0?Math.round(-s.z)+" m before threshold":Math.round(s.z)+" m past threshold"]];
    if(s.aero){
      const count=Object.values(s.aero.counts).filter(Boolean).length;
      $("resultLabel").textContent="ALDER PASS · AIRSHOW";
      $("resultTitle").textContent=count===3?"Full routine flown":"Flight finished";
      $("resultDetail").textContent=s.reason+" · "+s.aero.score+" points";
      rows=Object.entries(Aerobatics.figures).map(([key,figure])=>[figure.name,String(s.aero.counts[key])]);
    }
    for(const [a,b] of rows){const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=a;dd.textContent=b;row.append(dt,dd);dl.append(row);}
    $("bestResult").hidden=!ok;
    if(ok)$("bestResult").textContent=centerlineResult();
    $("again").focus({preventScroll:true});updateHUD();render();
  }
  function controls(){
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b)),p=[...pedals.values()];
    return {pitch:clamp(axis("ArrowDown","ArrowUp")+Number(p.includes("pull"))+(drag?.y||0),-1,1),roll:clamp(axis("ArrowRight","ArrowLeft")+Number(p.includes("rollRight"))-Number(p.includes("rollLeft"))+(drag?.x||0),-1,1),
      rudder:clamp(axis("KeyD","KeyA")+Number(p.includes("right"))-Number(p.includes("left")),-1,1),
      power:axis("KeyW","KeyS"),brake:keys.has("Space")||p.includes("brake")};
  }
  function stuntMessage(){
    const a=s.aero,f=a.axes.forward;
    if(LandingSim.clearance(s)<90)return ["Terrain close · climb away",true];
    if(Math.hypot(s.x,s.z)>5900)return ["Display area boundary · turn back toward the airfield",true];
    if(a.award&&s.time-a.award.time<2.1){
      const figure=Aerobatics.figures[a.award.id];
      return [figure.name+"  +"+figure.points+(Object.values(a.counts).every(Boolean)?" · Full routine flown":""),false];
    }
    if(a.hold>0&&!a.invertedAward)return ["Hold inverted · "+a.hold.toFixed(1)+" / 2.0 s",false];
    if(a.loop&&a.loop.angle>.40)return ["Inside loop · "+Math.round(Math.min(360,a.loop.angle/rad))+"°",false];
    if(a.roll&&a.roll.angle>.25)return ["Roll · "+Math.round(Math.min(360,a.roll.angle/rad))+"°",false];
    if(s.stall)return ["Airspeed low · lower the nose and add power",true];
    if(a.axes.up[1]<-.55)return ["Release roll upside down · hold steady for 2 s",false];
    if(!a.counts.roll)return ["Hold ← or → for a full roll",false];
    if(!a.counts.loop)return [Math.abs(f[1])>.36?"Level the nose to enter a loop":"Hold ↓ or Pull through a full loop",false];
    if(!a.counts.inverted)return ["Half-roll, release upside down, and hold for 2 s",false];
    return ["Freestyle · fly another figure or finish your flight",false];
  }
  function message(){
    if(s.aero)return stuntMessage();
    if(s.phase==="rollout")return [s.assist?"Rolling out · copilot braking":s.braking?"Braking · steer with A / D":"Hold Space or Brake to stop",false];
    if(s.stall)return ["Stall warning · lower the nose and add power",true];
    if(s.time<trimNotice)return ["Pitch trim "+(s.trim>0?"+":"")+s.trim.toFixed(1)+"°",false];
    if(s.climbTime>1.5)return ["Go-around · positive climb",false];
    const vel=LandingSim.velocities(s),agl=LandingSim.clearance(s)*feet;
    if(s.contacts)return ["Bounce · hold the landing attitude",true];
    if(agl<18 && s.z>-130)return [vel.y< -2.4?"High sink rate · ease the nose up":"Flare · reduce power and ease the nose up",vel.y< -2.4];
    if(s.z>400)return ["Runway remaining "+Math.max(0,Math.round(1520-s.z))+" m",true];
    if(LandingSim.indicatedKnots(s)<54)return ["Low airspeed · add power",true];
    if(s.weather.valley&&s.z<AlderValley.bendEnd){
      const target=LandingSim.valleyTrack(s),courseError=LandingSim.wrap(target-Math.atan2(vel.x,vel.z))/rad;
      if(agl<140)return ["Terrain close · add power and climb",true];
      if(Math.abs(s.x-AlderValley.courseX(s.z))>110)return [courseError<0?"Course is left · bank toward the dashed line":"Course is right · bank toward the dashed line",true];
      if(s.z>AlderValley.bendStart-175)return ["At the bridge · bank left toward heading 270°",false];
      return ["Follow the river toward the bridge",false];
    }
    const angle=LandingSim.glideAngle(s);
    if(s.h<65 && Math.abs(s.x)>24)return ["Check runway alignment",true];
    if(s.z>=0&&agl<50)return ["Over the runway · hold the centerline",false];
    if(angle<2.5)return ["Below glidepath · add power",true];
    if(angle>3.55)return ["Above glidepath · reduce power",true];
    if(s.assist)return ["Copilot flying · move the yoke to take control",false];
    if(s.time<8)return ["65 kt on final · pull down to raise the nose",false];
    return ["On glidepath",false];
  }
  function updateHUD(){
    $("extSpeed").textContent=Math.round(LandingSim.indicatedKnots(s));
    $("extHeight").textContent=Math.max(0,Math.round(LandingSim.clearance(s)*feet));
    $("extSink").textContent=Math.round(LandingSim.velocities(s).y*feet*6)*10;
    $("landingLight").setAttribute("aria-pressed",String(s.landingLight));
    const valleyLeg=!s.aero&&s.weather.valley&&s.z<AlderValley.bendEnd;
    $("routeMap").hidden=mode!=="flight"||!valleyLeg||s.phase!=="air";
    if(!$("routeMap").hidden)drawChart(s);
    $("papi").hidden=!!s.aero||valleyLeg||mode!=="flight"||s.phase!=="air"||s.z>=0||s.h<5.2;
    if(!$("papi").hidden){
      const white=LandingSim.papiWhites(s);
      papiLamps.forEach((lamp,i)=>lamp.classList.toggle("white",i<white));
      const guidance=["Low","Slightly low","On glidepath","Slightly high","High"][white];
      $("papiText").textContent=guidance;$("papi").setAttribute("aria-label","Glidepath indicator: "+guidance+", "+white+" white and "+(4-white)+" red");
    }
    const speed=Math.round(s.throttle*100);$("powerValue").textContent=speed+"%";$("throttle").value=speed;
    for(const b of document.querySelectorAll("[data-flap]"))b.setAttribute("aria-pressed",String(Number(b.dataset.flap)===s.flapSetting));
    setAssist(s.assist);
    $("flightPhase").textContent=s.phase==="rollout"?"ROLLOUT":s.z>=0?"RUNWAY 27":valleyLeg?(s.z>AlderValley.bendStart-175?"LEFT TURN":"VALLEY"):"FINAL";
    $("range").textContent=s.z<0?((valleyLeg?AlderValley.distance(s.z):-s.z)/1852).toFixed(2)+" NM":Math.max(0,Math.round(1520-s.z))+" m left";
    $("figureCard").hidden=mode!=="flight"||!s.aero;
    if(s.aero){
      const a=s.aero,done=Object.values(a.counts).filter(Boolean).length;
      $("flightPhase").textContent=done===3?"FREESTYLE":"AIRSHOW";
      $("range").textContent=a.score+" pts · "+done+"/3";
      $("smoke").textContent=a.smoke?"Smoke on":"Smoke off";$("smoke").setAttribute("aria-pressed",String(a.smoke));
      for(const el of $("figureCard").children){
        const id=el.dataset.figure,scored=a.counts[id]>0;
        const progress=id==="inverted"?a.hold/2:(a[id]?.angle??0)/(Math.PI*2);
        el.classList.toggle("done",scored);el.style.setProperty("--progress",clamp(scored?1:progress,0,1)*100+"%");
        el.setAttribute("aria-label",Aerobatics.figures[id].name+(scored?" complete":" pending"));
      }
    }
    const wind=LandingSim.windAt(s);
    $("windText").textContent="WIND "+s.weather.from+"° / "+Math.round(Math.hypot(wind.x,wind.z)*knots)+" kt";
    $("headingText").textContent="HDG "+String((Math.round(270+(s.course+s.slip)/rad)+360)%360).padStart(3,"0")+"°";
    const [m,warn]=message();if($("callout").textContent!==m)$("callout").textContent=m;$("callout").classList.toggle("warn",warn);
    $("callout").classList.toggle("earned",!!s.aero?.award&&!warn&&s.time-s.aero.award.time<2.1);
    let status="65 kt final · Fixed gear · Piston single";
    if(s.phase==="stopped")status="Stopped on Runway 27 · 0 kt groundspeed";
    else if(mode==="flight"||(mode==="modal"&&previous==="flight"))status=view==="cockpit"
      ? Math.round(LandingSim.clearance(s)*feet)+" ft AGL  ·  "+Math.round(LandingSim.indicatedKnots(s))+" kt  ·  Flaps "+Math.round(s.flaps)+"°"
      : s.weather.description;
    else if(mode==="result")status=s.phase==="missed"?"Go-around established":"Approach ended";
    $("statusline").textContent=s.aero?"Alder Pass · Freestyle aerobatics":status;
    $("dials").setAttribute("aria-label","Airspeed "+Math.round(LandingSim.indicatedKnots(s))+" knots, height "+Math.round(LandingSim.clearance(s)*feet)+" feet above ground, vertical speed "+Math.round(LandingSim.velocities(s).y*feet*60)+" feet per minute");
    updateAudio();
  }
  function render(){world?.draw(s,mode==="brief"||(mode==="modal"&&previous==="brief")?"preview":view);if(!$("dials").hidden)panel.draw(s);}
  function changeView(choice){
    if(mode!=="flight")return;
    const modes=s.aero?["airshow",...LandingCamera.modes]:LandingCamera.modes;
    view=modes.includes(choice)?choice:modes[(modes.indexOf(view)+1)%modes.length];
    look=null;viewControls();updateHUD();render();
  }
  function frame(time){
    if(mode==="flight"){
      const dt=last===null?0:Math.min(.18,Math.max(0,(time-last)/1000));accumulator+=dt;const input=controls();
      while(accumulator>=fixed && mode==="flight"){
        const n=s.contacts;LandingSim.step(s,input,fixed);accumulator-=fixed;
        if(s.contacts>n)thump();
        if(s.phase!=="air"&&s.phase!=="rollout"){result();break;}
      }
      if(mode==="flight"){
        if(time-hudTime>90){updateHUD();hudTime=time;}
        if(time-visualTime>1000/35){render();visualTime=time;}
      }
    }
    last=time;requestAnimationFrame(frame);
  }
  $("start").onclick=()=>start(false);$("demo").onclick=()=>start(true);$("again").onclick=()=>start(false);
  $("conditions").onchange=showBrief;$("change").onclick=showBrief;$("restart").onclick=showBrief;
  $("assist").onclick=()=>{if(mode==="flight"){setAssist(!s.assist);updateHUD();}};
  $("help").onclick=()=>modal("Flight controls");$("pause").onclick=()=>modal("Flight paused");$("resume").onclick=resume;
  $("camera").onchange=e=>{changeView(e.target.value);e.target.blur();};
  function switchSmoke(){
    if(mode!=="flight"||!s.aero)return;
    s.aero.smoke=!s.aero.smoke;s.aero.stroke++;updateHUD();render();
  }
  $("smoke").onclick=switchSmoke;
  $("finish").onclick=()=>{if(mode==="flight"&&s.aero){s.phase="finished";s.reason="Display ended";result();}};
  function switchLight(){
    if(mode!=="flight"||!s.weather.night)return;
    s.landingLight=!s.landingLight;updateHUD();render();
  }
  $("landingLight").onclick=switchLight;
  $("sound").onclick=()=>{initAudio();if(!audio){$("sound").textContent="Audio unavailable";return;}soundOn=!soundOn;if(soundOn)audio.a.resume().catch(()=>{});$("sound").setAttribute("aria-pressed",String(soundOn));$("sound").textContent=soundOn?"Sound on":"Sound off";updateAudio();};
  $("throttle").oninput=e=>{if(mode==="flight"){takeControls();s.throttle=Number(e.target.value)/100;updateHUD();}};
  for(const b of document.querySelectorAll("[data-flap]"))b.onclick=()=>{if(mode==="flight"){takeControls();s.flapSetting=Number(b.dataset.flap);updateHUD();}};
  const mapped=new Set(["ArrowDown","ArrowUp","ArrowLeft","ArrowRight","KeyA","KeyD","KeyW","KeyS","Space","KeyF","KeyR","KeyZ","KeyX"]);
  document.addEventListener("keydown",e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(mode==="flight"&&s.weather.night&&e.code==="KeyL"){e.preventDefault();if(!e.repeat)switchLight();return;}
    if((mode==="flight")&&e.code==="KeyV"){e.preventDefault();if(!e.repeat)changeView();return;}
    if(mode==="flight"&&s.aero&&e.code==="KeyC"){e.preventDefault();if(!e.repeat)switchSmoke();return;}
    if(e.code==="Escape"||e.code==="KeyP"){if(e.repeat)return;if(mode==="modal"){e.preventDefault();resume();}else if(mode==="flight"){e.preventDefault();modal("Flight paused");}return;}
    if(mode==="modal" && e.key==="Tab"){
      const buttons=Array.from($("modal").querySelectorAll("button")).filter(b=>!b.hidden);
      if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons[buttons.length-1].focus();}
      else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus();}return;
    }
    if(mode!=="flight"||!mapped.has(e.code))return;
    if((e.target===$("throttle")||e.target===$("camera"))&&e.code.startsWith("Arrow"))return;
    if(s.aero&&["KeyF","KeyR","KeyX","KeyZ","Space"].includes(e.code))return;
    e.preventDefault();takeControls();keys.add(e.code);
    if(!e.repeat && (e.code==="KeyF"||e.code==="KeyR")){s.flapSetting=clamp(s.flapSetting+(e.code==="KeyF"?10:-10),0,30);updateHUD();}
    if(!e.repeat && (e.code==="KeyX"||e.code==="KeyZ")){s.trim=clamp(s.trim+(e.code==="KeyX"?.5:-.5),-4,4);trimNotice=s.time+2;updateHUD();}
  });
  document.addEventListener("keyup",e=>keys.delete(e.code));
  const glass=$("scenery");
  const pad=$("orbitPad");
  function startLook(e){
    e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);look={id:e.pointerId,x:e.clientX,y:e.clientY};
  }
  pad.addEventListener("pointerdown",e=>{if(!look&&e.button===0)startLook(e);});
  function moveLook(e){
    if(look?.id!==e.pointerId)return;
    world.camera.orbit(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;render();
  }
  pad.addEventListener("pointermove",moveLook);
  pad.addEventListener("dblclick",()=>{world.camera.resetOrbit();render();});
  pad.addEventListener("keydown",e=>{
    const offsets={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,12],ArrowDown:[0,-12]};
    if(offsets[e.key])world.camera.orbit(...offsets[e.key]);
    else if(e.key==="Home")world.camera.resetOrbit();
    else if(e.key==="+"||e.key==="=")world.camera.zoomBy(.9);
    else if(e.key==="-")world.camera.zoomBy(1.1);
    else return;
    e.preventDefault();e.stopPropagation();render();
  });
  for(const item of [pad,glass])item.addEventListener("wheel",e=>{
    if(view!=="orbit"||mode!=="flight")return;
    e.preventDefault();world.camera.zoomBy(Math.exp(clamp(e.deltaY,-200,200)*.0015));render();
  },{passive:false});
  glass.addEventListener("pointerdown",e=>{
    if(view==="orbit"&&!look&&mode==="flight"&&(s.assist||e.button===2)){startLook(e);return;}
    if(mode!=="flight"||drag||e.button!==0)return;e.preventDefault();takeControls();glass.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,fromX:e.clientX,fromY:e.clientY,x:0,y:0};const box=glass.getBoundingClientRect();
    const stick=$("dragStick");stick.style.left=(e.clientX-box.left)+"px";stick.style.top=(e.clientY-box.top)+"px";stick.hidden=false;stick.firstElementChild.style.transform="";
  });
  glass.addEventListener("pointermove",e=>{
    if(look?.id===e.pointerId){moveLook(e);return;}
    if(!drag||drag.id!==e.pointerId)return;drag.x=clamp((e.clientX-drag.fromX)/65,-1,1);drag.y=clamp((e.clientY-drag.fromY)/65,-1,1);
    $("dragStick").firstElementChild.style.transform="translate("+drag.x*23+"px,"+drag.y*23+"px)";
  });
  for(const [id,key] of Object.entries(moveButtons)){
    const b=$(id);b.addEventListener("pointerdown",e=>{if(mode!=="flight"||e.button!==0)return;e.preventDefault();takeControls();b.setPointerCapture(e.pointerId);pedals.set(e.pointerId,key);b.classList.add("held");});
  }
  function release(e){
    if(look?.id===e.pointerId)look=null;
    if(drag?.id===e.pointerId){drag=null;$("dragStick").hidden=true;}
    if(pedals.delete(e.pointerId)){for(const [id,key] of Object.entries(moveButtons))$(id).classList.toggle("held",[...pedals.values()].includes(key));}
  }
  for(const event of ["pointerup","pointercancel","lostpointercapture"])document.addEventListener(event,release);
  glass.addEventListener("contextmenu",e=>{if(view==="orbit")e.preventDefault();});
  function leaveWindow(){if(mode==="flight")modal("Flight paused");}
  window.addEventListener("blur",leaveWindow);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)leaveWindow();});
  window.addEventListener("resize",()=>{world?.resize();panel.resize();render();});
  showBrief();
  LandingView.create($("landscape"),glass).then(renderer=>{
    world=renderer;render();ready=true;$("start").disabled=$("demo").disabled=false;$("loadNote").textContent="";requestAnimationFrame(frame);
  }).catch(e=>{$("loadNote").textContent="The scenery could not load. Keep index.html and its landing folder together, then reload.";console.error(e);});
})();
