"use strict";
const LandingAirframe=(()=>{
  const vertices=[],triangles=[],vertexIndex=new Map(),tau=Math.PI*2;
  const paint={ivory:[228,225,210],petrol:[29,74,82],copper:[202,109,62],belly:[170,178,171],metal:[161,170,172],rubber:[36,39,39],dark:[43,53,54],glass:[92,136,151],seat:[88,75,65],skin:[174,125,95]};
  function normalize(n){const d=Math.hypot(...n)||1;return n.map(v=>v/d);}
  function face(points,mat,inside,part="fixed",normals=null,uv=null){
    const [a,b,c]=points,ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
    let n=normalize([ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]]);
    if(n.reduce((sum,v,i)=>sum+v*(a[i]-inside[i]),0)<0)n=n.map(v=>-v);
    const indices=points.map((p,i)=>{
      const normal=normals?normals[i]:n,tex=uv?uv[i]:[0,0];
      const key=part+":"+[...p,...normal,...tex].map(value=>Math.round(value*1e5)).join(",");
      if(vertexIndex.has(key))return vertexIndex.get(key);
      const index=vertices.length;vertices.push({p,n:normal,uv:tex,part});vertexIndex.set(key,index);return index;
    });
    for(let i=1;i<points.length-1;i++)triangles.push({a:indices[0],b:indices[i],c:indices[i+1],mat});
  }
  // Each station gives the longitudinal position, center height, width and vertical radius.
  function loft(stations,mat,sides=20,offsetX=0,sector=null){
    const at=(j,i)=>{
      const [z,y,w,h]=stations[j],a=(i/sides-.25)*tau,cs=Math.cos(a),sn=Math.sin(a);
      const A=stations[Math.max(0,j-1)],B=stations[Math.min(stations.length-1,j+1)],dz=B[0]-A[0];
      const nx=cs/w,ny=sn/h,nz=-(nx*(B[2]-A[2])*cs+ny*(B[1]-A[1]+(B[3]-A[3])*sn))/dz;
      return {p:[offsetX+w*cs,y+h*sn,z],n:normalize([nx,ny,nz]),uv:[(z+4.18)/6.77,i/sides]};
    };
    for(let j=1;j<stations.length;j++)for(let i=0;i<sides;i++){
      const material=sector?sector(i,j,sides):mat;if(!material)continue;
      const corners=[at(j-1,i),at(j,i),at(j,i+1),at(j-1,i+1)];
      face(corners.map(p=>p.p),material,[offsetX,stations[j][1],stations[j][0]],"fixed",corners.map(p=>p.n),corners.map(p=>p.uv));
    }
  }
  function tube(a,b,r1,r2,mat,part="fixed",sides=8){
    const axis=normalize(b.map((v,i)=>v-a[i]));
    const u=Math.abs(axis[1])>.98?[1,0,0]:normalize([-axis[2],0,axis[0]]);
    const v=[axis[1]*u[2]-axis[2]*u[1],axis[2]*u[0]-axis[0]*u[2],axis[0]*u[1]-axis[1]*u[0]];
    const n=i=>u.map((val,k)=>val*Math.cos(i*tau/sides)+v[k]*Math.sin(i*tau/sides));
    const ring=(p,r,i)=>p.map((val,k)=>val+r*n(i)[k]);
    for(let i=0;i<sides;i++)face([ring(a,r1,i),ring(b,r2,i),ring(b,r2,i+1),ring(a,r1,i+1)],mat,a,part,[n(i),n(i),n(i+1),n(i+1)]);
  }
  loft([[-4.18,1.40,.028,.07],[-3.88,1.40,.145,.225],[-3.2,1.39,.246,.29],[-2.38,1.36,.35,.35],
    [-1.58,1.32,.47,.425],[-.89,1.24,.61,.49],[-.22,1.22,.67,.50],[.7,1.23,.65,.51],[1.38,1.26,.58,.48],
    [1.76,1.27,.55,.45],[2.22,1.29,.48,.40],[2.47,1.29,.38,.33],[2.59,1.29,.07,.13]],"fuselage",26);
  const roof=[[-1.53,1.54,.10,.12],[-1.12,1.53,.44,.38],[-.69,1.56,.56,.59],[.06,1.58,.55,.65],[.51,1.58,.52,.59],[1.21,1.60,.43,.19],[1.33,1.60,.34,.075]];
  loft(roof,"glass",24,0,(i)=>i>=6&&i<18?"glass":null);
  // The windscreen and canopy bows enclose two seats and the pilot.
  for(const j of [1,4]){
    const z=roof[j][0],y=roof[j][1],w=roof[j][2],h=roof[j][3];
    loft([[z-.027,y,w+.012,h+.012],[z+.026,y,w+.012,h+.012]],"ivory",24,0,i=>i>=6&&i<18?"ivory":null);
  }
  for(const side of [-1,1]){
    loft([[-.74,1.65,.16,.06],[-.65,1.69,.205,.29],[-.56,1.70,.195,.30],[-.51,1.69,.125,.22]],"seat",12,side*.243);
  }
  loft([[-.57,1.71,.10,.11],[-.37,1.72,.20,.22],[-.14,1.70,.17,.16],[-.06,1.69,.12,.10]],"petrol",12,-.24);
  loft([[-.39,1.97,.06,.10],[-.33,1.99,.114,.147],[-.22,1.99,.105,.14],[-.16,1.97,.066,.09]],"skin",14,-.24);
  loft([[-.40,2.02,.045,.055],[-.34,2.05,.118,.094],[-.25,2.06,.11,.083],[-.20,2.06,.076,.051]],"dark",14,-.24);
  tube([-.35,2.012,-.295],[-.34,2.015,-.27],.052,.054,"dark");
  loft([[.7,1.62,.46,.12],[.80,1.63,.48,.14],[.97,1.62,.43,.115]],"dark",14);
  loft([[2.49,1.32,.215,.21],[2.66,1.32,.163,.168],[2.81,1.32,.068,.07],[2.84,1.32,.015,.017]],"copper",18);
  for(const side of [-1,1]){
    const inlet=[[side*.16,1.35,2.55],[side*.40,1.33,2.47],[side*.38,1.23,2.48],[side*.17,1.23,2.55]];
    face(inlet,"dark",[0,1.28,2.0]);
  }
  tube([.27,.98,1.84],[.29,.78,1.67],.058,.065,"dark");
  tube([-.02,2.16,-.45],[-.02,2.49,-.56],.014,.006,"dark");
  const wing=[[.48,1.06,1.06,-1.01],[1.12,1.065,1.04,-1.02],[2.67,1.15,.86,-.91],[3.82,1.22,.72,-.79],
    [4.08,1.24,.69,-.77],[4.19,1.245,.67,-.76],[4.4,1.265,.65,-.735],[4.86,1.29,.56,-.67],[5.02,1.29,.46,-.56],[5.13,1.29,.21,-.30]];
  function section(row,side){
    const [x,y,lead,back]=row,chord=lead-back;
    return [[0,0],[.065,.064],[.24,.101],[.52,.078],[.82,.034],[1,0],[.73,-.020],[.30,-.036],[.08,-.03]].map(([u,t])=>[side*x,y+t*chord,lead-u*chord]);
  }
  function wheel(x,z,r,width){
    const wheelPart=x===0?"noseWheel":"mainWheel";
    const profile=[[-1,.53],[-.91,.81],[-.58,.98],[0,1],[.58,.98],[.91,.81],[1,.53]];
    const at=(p,i)=>[x+p[0]*width,r+r*p[1]*Math.sin(i*tau/18),z+r*p[1]*Math.cos(i*tau/18)];
    for(let j=1;j<profile.length;j++)for(let i=0;i<18;i++)face([at(profile[j-1],i),at(profile[j],i),at(profile[j],i+1),at(profile[j-1],i+1)],"rubber",[x,r,z],wheelPart);
    for(const side of [-1,1]){
      const mid=x+side*(width+.002);
      for(let i=0;i<18;i++){
        const vertex=i=>[mid,r+r*.53*Math.sin(i*tau/18),z+r*.53*Math.cos(i*tau/18)];
        face([[mid,r,z],vertex(i),vertex(i+1)],i%6<2?"dark":"metal",[x,r,z],wheelPart);
      }
    }
  }
  for(const side of [-1,1]){
    for(let j=1;j<wing.length;j++){
      const A=section(wing[j-1],side),B=section(wing[j],side);
      const paint=j===5||j===9?"copper":j===4||j===6||j===8?"petrol":"ivory";
      for(let i=0;i<A.length;i++){const k=(i+1)%A.length;
        const quad=[A[i],B[i],B[k],A[k]],upper=i<5;
        const uv=upper?quad.map((point,n)=>{
          const row=wing[n===0||n===3?j-1:j];
          return [row[0]/5.13,(row[2]-point[2])/(row[2]-row[3])];
        }):null;
        face(quad,upper?"upperWing":paint==="ivory"?"belly":paint,[side*wing[j-1][0],wing[j][1]+.04,.02],"fixed",null,uv);
      }
    }
    face(section(wing[wing.length-1],side),"petrol",[side*4.98,1.29,0]);
    // The trailing edges hinge aft of the fixed wing.
    for(const [inner,outer,material,part] of [[.70,2.65,"ivory","flap"],[2.72,4.78,"ivory",side>0?"rightAileron":"leftAileron"]]){
      const trailing=x=>-1.10+.09*x,level=x=>1.035+.053*x;
      face([[side*inner,level(inner),trailing(inner)],[side*outer,level(outer),trailing(outer)],
        [side*outer,level(outer)-.02,trailing(outer)-.31],[side*inner,level(inner)-.02,trailing(inner)-.36]],material,[0,.83,-1],part);
    }
    face([[side*.66,1.227,.68],[side*.99,1.24,.66],[side*.99,1.14,-.68],[side*.66,1.14,-.73]],"dark",[0,.9,0]);
    face([[side*.08,1.44,-2.85],[side*1.75,1.51,-3.35],[side*1.82,1.51,-3.66],[side*.11,1.44,-3.55]],"ivory",[0,1.2,-3.4]);
    face([[side*.09,1.439,-3.57],[side*1.80,1.51,-3.68],[side*1.78,1.50,-3.98],[side*.12,1.43,-3.98]],"ivory",[0,1.2,-3.6],"elevator");
    face([[side*1.55,1.519,-3.29],[side*1.76,1.535,-3.35],[side*1.82,1.53,-3.65],[side*1.60,1.52,-3.63]],"petrol",[0,1.2,-3.4]);
    const fx=side*.058;
    face([[fx,1.46,-2.72],[fx,2.84,-3.48],[fx,2.90,-3.72],[fx,1.47,-3.59]],"petrol",[0,1.7,-3.4]);
    face([[fx*1.04,2.27,-3.15],[fx*1.04,2.45,-3.25],[fx*1.04,2.65,-3.69],[fx*1.04,2.48,-3.68]],"copper",[0,1.7,-3.4]);
    face([[fx*.83,1.48,-3.62],[fx*.83,2.90,-3.74],[fx*.83,2.88,-3.94],[fx*.83,1.45,-4.07]],"ivory",[0,1.7,-3.65],"rudder");
    tube([side*.98,1.03,-.19],[side*1.37,.28,-.23],.081,.044,"metal");
    tube([side*1.35,.42,-.22],[side*1.395,.25,-.23],.045,.034,"metal","slider");
    wheel(side*1.41,-.23,.255,.104);
  }
  tube([0,1.10,1.52],[0,.39,1.64],.064,.047,"metal");
  tube([0,.49,1.63],[.072,.214,1.69],.041,.033,"metal","slider");
  wheel(0,1.69,.202,.078);
  const blade=[[-.09,.10],[-.105,.54],[-.075,.86],[.006,.92],[.064,.87],[.082,.57],[.065,.12]];
  for(const side of [-1,1])face(blade.map(([x,y])=>[side*x,1.32+side*y,2.61]),"prop",[0,1.32,2.2],"prop");
  for(let i=0;i<48;i++){
    const rim=a=>[.90*Math.cos(a),1.32+.90*Math.sin(a),2.615];
    face([[0,1.32,2.615],rim(i*tau/48),rim((i+1)*tau/48)],"disc",[0,1.32,2.1]);
  }
  paint.prop=[42,48,45];paint.disc=[116,123,113];
  vertexIndex.clear();
  return {vertices,triangles,paint};
})();
