import { random, type Box, type Scene, type design } from './graphicDesign';
import { drawAgent } from './graphicPortrait';

type Context = CanvasRenderingContext2D;

export function backdrop(ctx: Context, scene:Scene, d:ReturnType<typeof design>, area:Box, paper:string) {
  const {width:w, height:h, accent, seed} = d;
  const unit=Math.min(w,h);
  const a=accent, b=scene.secondary ?? (d.dark?'#58d8ff':'#4355ac');
  const cx=area.x+area.w*.5, cy=area.y+area.h*.5;
  const has=(id:Scene['layers'][number])=>scene.layers.includes(id);
  const horizon = h*(.63+random(seed)()*.18);
  function glow(x:number,y:number,r:number,color:string,strength:string) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color+strength);g.addColorStop(1,color+'00');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function line(x:number,y:number,u:number,v:number,color:string,size=1) {
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=size;ctx.strokeStyle=color;ctx.stroke();
  }
  if (scene.plain) return;
  ctx.save();
  glow(cx+unit*.21,cy-unit*.17,unit*.85,b,'83');
  glow(cx-unit*.17,cy+unit*.2,unit*.94,a,'cd');
  if (has('stars')) {
    const rng=random(seed+21);
    for(let i=0;i<420;i++){
      const x=rng()*w,y=rng()*h,s=rng()**4*unit*.004+.6;
      ctx.fillStyle=i%3?'#ffffffb0':b;
      ctx.fillRect(x,y,s,s);
      if (s>unit*.004) glow(x,y,s*4,'#ffffff','74');
    }
  }
  if (has('sun') || has('moon')) {
    const rng=random(seed+72);
    const x=cx+area.w*(rng()-.5)*.4, y=horizon*(.33+rng()*.46);
    const r=unit*(has('sun') ? .18 : .09), color=has('sun')?'#ffbf6c':'#d0ecff';
    glow(x,y,r*3.1,color,'bc');
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    if (has('moon')) {
      for(let i=0;i<60;i++){
        const angle=rng()*Math.PI*2,radius=rng()*.87*r;
        ctx.fillStyle='#7798aa25';ctx.beginPath();
        ctx.arc(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius,r*rng()*.118,0,Math.PI*2);ctx.fill();
      }
    }
  }
  if (has('peaks')) {
    for(let k=0;k<5;k++){
      const rng=random(seed+k*863);
      let noise=0;
      const phase=rng()*6.28;
      const g=ctx.createLinearGradient(0,.24*h,0,horizon);
      g.addColorStop(0,k<2?b:a);g.addColorStop(1,paper);
      ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,h);
      for(let x=0;x<w+4;x+=3) {
        noise=noise*.91+(rng()-.5)*unit*.02;
        const ridge=Math.abs(Math.sin(x/unit*4+phase)*.72+Math.sin(x/unit*11+phase)*.21);
        ctx.lineTo(x,horizon-unit*(.31-k*.085+ridge*.22)+noise);
      }
      ctx.lineTo(w,h);ctx.closePath();ctx.fill();ctx.strokeStyle='#ffffff45';ctx.stroke();
    }
  }
  if (has('skyline')) {
    const rng=random(seed+91);
    for(let k=0;k<3;k++){
      let x=-20;
      while(x<w) {
        const width=unit*(.033+rng()*.091);
        const y=horizon-unit*(rng()**2*.42+.11)+unit*k*.09;
        ctx.fillStyle=['#12153778','#11142dd9','#070b20'][k];
        ctx.fillRect(x,y,width,h-y);
        line(x,y,x+width,y,k%2?a:b,1.3);
        if (rng()>.65) {
          line(x+width*.48,y,x+width*.48,y-unit*.09,'#141530',1.8);
          glow(x+width*.48,y-unit*.09,unit*.009,'#ff497a','fd');
        }
        ctx.fillStyle=k===2?'#ffffff15':'#ffffff21';ctx.fillRect(x,y,width*.2,h-y);
        for(let j=1;j<6;j++){
          for(let row=1;row<16;row++) {
            if(rng()<.72)continue;
            ctx.fillStyle=rng()>.5?b+'ac':'#ffce98d0';
            ctx.fillRect(x+j*width/7,y+row*unit*.021,width/14,unit*.007);
          }
        }
        x+=width+unit*.008;
      }
    }
  }
  if (has('trees')) {
    const rng=random(seed+27);
    for(let i=0;i<160;i++) {
      const x=rng()*w,s=(.035+rng()**3*.26)*unit;
      ctx.fillStyle='#061823';ctx.beginPath();ctx.moveTo(x,horizon-s);
      ctx.lineTo(x-s*.22,horizon);ctx.lineTo(x+s*.22,horizon);ctx.fill();
    }
    ctx.fillRect(0,horizon,w,h-horizon);
  }
  if (has('water')) {
    const rng=random(seed+171);
    const g=ctx.createLinearGradient(0,horizon,0,h);g.addColorStop(0,b);g.addColorStop(.24,a);g.addColorStop(1,paper);
    ctx.fillStyle=g;ctx.fillRect(0,horizon,w,h-horizon);
    for(let i=0;i<550;i++) {
      const x=rng()*w,y=horizon+(h-horizon)*rng();
      line(x,y,x+unit*.14*rng(),y,Math.abs(x-cx)<unit*.14?'#fffbd9aa':'#05052099',rng()*2.5);
    }
  }
  if (has('grid')) {
    for(let i=-25;i<=25;i++) line(cx,horizon,cx+i*unit*.19,h,a+'ba',1.8);
    for(let i=1;i<=16;i++) {
      const y=horizon+(h-horizon)*(i/16)**2;
      line(0,y,w,y,b+'a0');
    }
  }
  if (has('network')) {
    const rng=random(seed+119);
    const nodes=Array.from({length:108},()=>[rng()*w,rng()*h]);
    for (const [x,y] of nodes) {
      for(const [u,v] of nodes) if(u>x && Math.hypot(u-x,v-y)<unit*.21) line(x,y,u,v,b+'72');
      glow(x,y,unit*.016,b,'fc');ctx.fillStyle='#fafaff';ctx.fillRect(x-1,y-1,2.4,2.4);
    }
  }
  if (has('rays')) {
    const rng=random(seed+32);
    for(let i=0;i<11;i++){
      const x=cx+unit*(rng()-.5)*1.5;
      line(x,0,x-unit*.65,h,(i%2?a:b)+(i%3?'60':'23'),i%3?unit*.004:unit*.061);
    }
  }
  if (has('mist')) {
    const rng=random(seed+81);
    for(let i=0;i<38;i++)glow(rng()*w,horizon+unit*(rng()-.5)*.51,unit*(.18+rng()*.34),'#dfdeef','21');
  }
  if (has('rain')) {
    const rng=random(seed+33);
    for(let i=0;i<470;i++){
      const x=rng()*w,y=rng()*h,s=unit*rng()*.068;
      line(x,y,x-s*.35,y+s,'#deefff58',rng()*1.8);
    }
  }
  ctx.restore();
}

export function portrait(ctx:Context, scene:Scene, d:ReturnType<typeof design>, box:Box) {
  ctx.save();
  const scale=Math.min(box.w/535,box.h/668);
  ctx.translate(box.x+box.w*.5,box.y+box.h);
  ctx.scale(d.side==='right'?-scale:scale,scale);
  ctx.translate(-300,-695);
  drawAgent(ctx,scene,d.seed,d.accent,scene.secondary ?? '#90efff');
  ctx.restore();
}
