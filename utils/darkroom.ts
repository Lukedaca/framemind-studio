export type Darkroom = Partial<Record<'temperature'|'tint'|'black'|'white'|'haze'|'red'|'green'|'blue'|
  'low'|'mid'|'high'|'hue'|'sat'|'light'|'band'|'radius'|'x'|'y'|'radial'|'gradient'|'shade'|'tone'|'shine'|'lumaNoise'|'chromaNoise',number>>;
const unit=(x:number)=>Math.min(1,Math.max(0,x));
const limit=(n:number)=>Math.max(-100,Math.min(100,Math.round(n)));

// Piecewise linear curves, split toning and feathered masks in output coordinates.
export function grade(data:Uint8ClampedArray | Float32Array,w:number,h:number,d:Darkroom,zebra=false,top=0) {
  const {temperature=0,tint=0,black=0,white=0,haze=0,red=0,green=0,blue=0,low=0,mid=0,high=0,
    hue=0,sat=0,light=0,band=0,radius=40,x=50,y=50,radial=0,gradient=0,shade=0,tone=0,shine=0}=d;
  const curve=[black*.6,64+low*.6,128+mid*.6,192+high*.6,255+white*.6];
  for(let i=0;i<data.length;i+=4) {
    let r=data[i],g=data[i+1],b=data[i+2];
    const px=i/4%w, py=top+Math.floor(i/4/w);
    if (hue || sat || light) {
      const hi=Math.max(r,g,b),lo=Math.min(r,g,b),c=hi-lo;
      if(c>0) {
        const a=((hi===r?(g-b)/c:hi===g?(b-r)/c+2:(r-g)/c+4)+6)%6;
        const mask=unit(1-Math.abs((a-band+9)%6-3));
        const angle=(a+hue*.005*mask+6)%6;
        const l=(hi+lo)/2, chroma=Math.min(2*Math.min(l,255-l),c*(1+sat*.01*mask));
        const base=l-chroma/2+light*.6*mask;
        r=base+chroma*unit(Math.abs(angle-3)-1);
        g=base+chroma*unit(2-Math.abs(angle-2));
        b=base+chroma*unit(2-Math.abs(angle-4));
      }
    }
    // HSL can push channels below zero. Extend the first curve segment there instead of
    // indexing before the curve, which produced NaN and turned saturated colours black.
    const l=.2126*r+.7152*g+.0722*b,inside=Math.max(0,l),t=inside/255,k=Math.min(3,Math.floor(inside/64));
    const bend=curve[k]+(curve[k+1]-curve[k])*(l-k*64)/(k===3?63:64)-l;
    const split=temperature*.45+.45*(shade*(1-t)**2+tone*4*t*(1-t)+shine*t*t);
    const dist=radial ? Math.hypot(px-w*x/100,py-h*y/100)/(Math.min(w,h)*Math.max(radius,1)/100) : 1;
    const local=radial*unit(1-dist)+gradient*unit(.5+y/100-py/h);
    const shift=bend+local+(l-128)*haze*.004;
    const m=1-(2*t-1)**2;
    data[i]=r+shift+split+red*.65*m;
    data[i+1]=g+shift-tint*.45+green*.65*m;
    data[i+2]=b+shift-split+blue*.65*m;
    if(zebra && (px+py)%8<4) {
      const over=Math.max(data[i],data[i+1],data[i+2])===255;
      if(over || Math.max(data[i],data[i+1],data[i+2])<=2) {
        data[i]=over?255:0; data[i+1]=60; data[i+2]=over?0:255;
      }
    }
  }
}

export function sampleTone(image:ImageBitmap) {
  const c=document.createElement('canvas'); c.width=c.height=64;
  const ctx=c.getContext('2d')!;
  ctx.drawImage(image,0,0,64,64);
  const a=ctx.getImageData(0,0,64,64).data;
  let mean=0,sq=0,rb=0,mg=0;
  for(let i=0;i<a.length;i+=4) {
    const l=.2126*a[i]+.7152*a[i+1]+.0722*a[i+2];
    mean+=l; sq+=l*l; rb+=a[i]-a[i+2]; mg+=(a[i]+a[i+2])/2-a[i+1];
  }
  mean/=4096;
  return {mean,spread:Math.sqrt(Math.max(0,sq/4096-mean*mean)),rb:rb/4096,mg:mg/4096};
}

export function matchTone(ref:ReturnType<typeof sampleTone>, src:ReturnType<typeof sampleTone>) {
  return {brightness:limit(100*Math.log2((ref.mean+10)/(src.mean+10))),
    contrast:limit((ref.spread-src.spread)*.5), temperature:limit(ref.rb-src.rb), tint:limit(2*(ref.mg-src.mg))};
}
