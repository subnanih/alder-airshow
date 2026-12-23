"use strict";
const AlderValley = (() => {
  // The same regularly sampled relief drives the visible ridges, the map and ground contact.
  const cells=256, stride=cells+1, spacing=64, extent=cells*spacing/2;
  let heights;
  function samples(){
    if(heights)return heights;
    const data=typeof AlderData!=="undefined"?AlderData:require("./valley-data.js");
    const bytes=atob(data.heights);
    heights=new Float32Array(stride*stride);
    for(let i=0;i<heights.length;i++)heights[i]=(bytes.charCodeAt(2*i)+256*bytes.charCodeAt(2*i+1))/8;
    return heights;
  }
  function height(x,z){
    const a=Math.max(0,Math.min(cells-.0001,(x+extent)/spacing));
    const b=Math.max(0,Math.min(cells-.0001,(z+extent)/spacing));
    const i=Math.floor(a),j=Math.floor(b),k=j*stride+i,u=a-i,v=b-j,h=samples();
    // Interpolate on the same diagonal as the rendered triangles.
    return u+v<=1?h[k]*(1-u-v)+h[k+1]*u+h[k+stride]*v:
      h[k+stride+1]*(u+v-1)+h[k+1]*(1-v)+h[k+stride]*(1-u);
  }
  const bendStart=-2000,bendEnd=-1600;
  function courseX(z){
    if(z<bendStart)return z+1800;
    if(z<bendEnd)return -((z-bendEnd)**2)/800;
    return 0;
  }
  const bridgeZ=-2170;
  function riverX(z){
    const center=z<-4450?-2650+390*Math.sin((z+4450)/1300):z>2300?1150*(1-Math.cos((z-2300)/1550)):courseX(z);
    return center-315+68*Math.sin(z*.0027)+31*Math.sin(z*.0061+1);
  }
  function occluded(eye,x,y,z){
    const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2],steps=Math.min(60,Math.ceil(Math.hypot(dx,dz)/85));
    for(let i=1;i<steps;i++){
      const t=i/steps;
      if(height(eye[0]+dx*t,eye[2]+dz*t)>eye[1]+dy*t+1.2)return true;
    }
    return false;
  }
  function slope(z){return Math.max(0,Math.min(1,(bendEnd-z)/400));}
  function distance(z){
    if(z>=bendEnd)return Math.max(0,-z);
    // Arc length of x(z) through the bend, plus the straight entry and final legs.
    const m=slope(z);
    return -bendEnd+200*(m*Math.hypot(1,m)+Math.asinh(m))+Math.max(0,bendStart-z)*Math.SQRT2;
  }
  return {height,samples,courseX,riverX,bridgeZ,occluded,slope,distance,cells,stride,spacing,extent,bendStart,bendEnd};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=AlderValley;
