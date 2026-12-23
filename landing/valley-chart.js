"use strict";
const ValleyChart=(()=>{
  function create(canvas){
    const width=340,height=230,scale=width/5720;
    const east=x=>166+x*scale,along=z=>(z+3880)*scale;
    const g=canvas.getContext("2d");let base;
    function chart(){
      base=document.createElement("canvas");base.width=width;base.height=height;
      const b=base.getContext("2d"),pixels=b.createImageData(width,height);
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const wx=(y-166)/scale,wz=x/scale-3880,h=AlderValley.height(wx,wz);
        const light=Math.max(-9,Math.min(13,(h-AlderValley.height(wx-40,wz+20))*.22));
        const contour=h>35&&h%110<13?15:0,tone=light+contour+Math.min(20,h*.022),k=(y*width+x)*4;
        pixels.data[k]=29+tone;pixels.data[k+1]=47+tone;pixels.data[k+2]=45+tone;pixels.data[k+3]=255;
      }
      b.putImageData(pixels,0,0);
      b.strokeStyle="#e8bb7c";b.lineWidth=2.3;b.setLineDash([8,5]);b.beginPath();
      for(let z=-3550;z<=0;z+=25){const x=along(z),y=east(AlderValley.courseX(z));if(z===-3550)b.moveTo(x,y);else b.lineTo(x,y);}
      b.stroke();b.setLineDash([]);
      b.fillStyle="#e4e7d7";b.fillRect(along(0),east(0)-3.2,1520*scale,6.4);
      b.fillStyle="#e4e7d7";b.font="600 18px monospace";b.fillText("RWY 27",along(0),east(0)-13);
      const bridgeX=along(AlderValley.bridgeZ),bridgeY=east(AlderValley.riverX(AlderValley.bridgeZ));
      b.strokeStyle="#a8ceca";b.lineWidth=2;
      for(const a of [-3,3]){b.beginPath();b.moveTo(bridgeX+a,bridgeY-8);b.lineTo(bridgeX+a,bridgeY+8);b.stroke();}
      b.fillStyle="#c7d7cb";b.font="14px monospace";b.fillText("BRIDGE",bridgeX-22,bridgeY-14);
      b.fillStyle="#d6dfd3";b.font="600 17px monospace";b.fillText("ALDER PASS",12,23);
    }
    return s=>{
      if(!base)chart();g.drawImage(base,0,0);
      const x=Math.max(10,Math.min(width-10,along(s.z))),y=Math.max(10,Math.min(height-10,east(s.x)));
      g.save();g.translate(x,y);g.rotate(s.course+s.slip);
      g.strokeStyle="#1c302b";g.lineWidth=3;g.fillStyle="#ffce85";
      g.beginPath();g.moveTo(14,0);g.lineTo(-8,8);g.lineTo(-4,0);g.lineTo(-8,-8);g.closePath();g.stroke();g.fill();g.restore();
    };
  }
  return {create};
})();
