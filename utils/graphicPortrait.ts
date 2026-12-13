import type { Scene } from './graphicDesign';
import { random } from './graphicDesign';

type Paint = string | CanvasGradient;

// Portrait in local coordinates. Each contour, reflection and garment is drawn independently.
export function drawAgent(c: CanvasRenderingContext2D, scene: Scene, seed: number, rim:string, key:string) {
  const rng = random(seed);
  const cut = scene.haircut ?? (['long','bob','ponytail'] as const)[seed % 3];
  const hair = scene.hair ?? (['black','brown','black','red','blonde'] as const)[seed % 5];
  const base = {black:'#151125', brown:'#42202b', red:'#8f291e', blonde:'#dca269'}[hair];
  const suit = scene.suit ?? '#1b1b32';
  const warm = rng() > .5 ? '#ce765e' : '#ba604d';
  const skin = rng() > .5 ? '#ffdbad' : '#ffc7a6';
  function ramp(x:number,y:number,u:number,v:number,...colors:string[]) {
    const g = c.createLinearGradient(x,y,u,v);
    colors.forEach((s,i) => g.addColorStop(i / (colors.length-1),s));
    return g;
  }
  function shape(path:string, fill:Paint, stroke?:Paint, width=1) {
    const p = new Path2D(path);
    c.fillStyle = fill; c.fill(p);
    if (stroke) {c.lineWidth=width; c.strokeStyle=stroke; c.stroke(p);}
  }
  function line(path:string, color:Paint, width=1) {
    c.strokeStyle=color; c.lineWidth=width; c.stroke(new Path2D(path));
  }
  const shade='#211120', black='#090914';
  const satin=ramp(100,420,470,605,black,suit,'#070814',suit,black);
  const strands=ramp(135,180,479,85,black,base,'#100d1c',base,black);
  const gloss = ramp(170,110,400,315,rim,base,'#090819',base,key);
  const complexion=ramp(189,165,386,270,skin,'#f9b293',warm,'#7c3143',rim);
  c.save();
  c.lineJoin='round'; c.lineCap='round';
  // Back hair and ponytail
  if (cut === 'ponytail') {
    shape('M374 96 Q437 10 501 88 C571 170 486 304 602 364 Q554 360 513 298 Q534 380 617 405 C405 386 500 165 376 159Z',strands,rim,3);
    for(let i=0;i<13;i++) line('M390 105 C'+(560-i*8)+' 16 452 '+(286+i*5)+' 600 393',gloss,1.6);
  }
  const end=cut==='long' ? 510 : cut==='bob' ? 364 : 267;
  shape('M173 148 C132 211 183 301 104 '+end+' Q200 '+(end+42)+' 292 342 Q390 '+(end+36)+' 493 '+(end-49)+' C412 285 514 85 315 47Z',strands,rim,3);
  // Tailored jacket and neck
  shape('M-28 740 L18 550 Q22 490 95 466 L209 426 322 406 482 452 Q570 471 579 544 L658 740Z',satin,rim,4);
  shape('M247 306 L357 241 Q342 395 394 425 L238 635 159 480 Q240 439 247 306Z',ramp(204,348,331,472,shade,'#733142',warm,skin,'#ad5154'));
  shape('M247 306 L356 251 350 316 230 427 Q245 365 247 306',shade);
  line('M350 307 Q340 392 391 425',key,4);
  shape('M182 473 Q252 482 287 501 L344 478 233 667Z',scene.glamour ? '#31162655' : '#e5e3eb');
  shape('M26 710 L51 492 197 435 259 726Z',ramp(23,494,271,624,suit,black,suit));
  shape('M256 744 L430 433 Q584 464 585 568 L630 733Z',satin);
  shape('M232 389 L119 475 144 502 98 521 258 705 185 470Z',ramp(122,467,244,616,suit,'#090913',suit),rim,2);
  shape('M367 373 L460 452 421 482 469 503 223 721Z',ramp(314,411,416,529,black,suit,'#060810'),key,2);
  line('M218 731 L367 373 431 430 M479 455 Q562 478 570 533',key,4);
  line('M61 511 L18 710 M519 516 Q477 578 480 704 M196 458 L250 663', '#070914',8);
  line('M118 475 L148 502 M412 485 L457 504', '#fff8ef77',2);
  if (scene.glamour) {
    line('M214 447 Q225 485 242 515 Q313 478 362 399','#fce0a7',2);
    shape('M242 512 l6 12 -7 12 -5 -12Z',key,'#fff5cf',1.8);
  }
  // Face, lit planes and jaw
  c.save();
  c.translate(295,312); c.rotate((rng()-.5)*.16); c.translate(-295,-312);
  shape('M188 160 Q192 67 310 83 Q405 100 380 223 L350 283 Q313 337 265 357 Q246 364 232 351 L198 314 Q188 300 183 271 L180 240 186 215Z',complexion);
  shape('M186 221 L185 270 198 308 229 346 251 358 221 321 210 291Z','#9f434455');
  shape('M344 231 L287 260 271 296 280 319 340 282 361 225Z','#7e29443a');
  shape('M274 242 Q298 229 341 233 L299 249Z','#ffe0c38c');
  shape('M220 141 Q236 119 275 128 L303 161 234 164Z','#ffddbf66');
  shape('M355 214 C397 173 398 236 368 264 Q349 281 349 259Z',warm,key,2);
  line('M360 232 Q380 199 380 224 L364 248','#702837',5);
  // Brows, liner and eyes
  shape('M185 197 L192 181 225 190 229 199 202 190Z',shade);
  shape('M255 191 Q306 157 336 182 Q307 173 262 199Z',shade);
  for(const [x,y,s] of [[209,214,.7],[292,211,1]]) {
    c.save(); c.translate(x,y); c.scale(s,1);
    shape('M-30 3 Q-4 -15 26 -6 Q8 14 -30 3Z','#f4e3df');
    for (const [radius, color] of [[9,shade],[7,key],[5,black]] as const) {
      c.beginPath(); c.arc(-5,0,radius,0,Math.PI*2); c.fillStyle=color; c.fill();
    }
    c.fillStyle='white';c.fillRect(-9,-5,3.8,3.8);
    shape('M-32 5 Q-17 -12 7 -10 Q29 -9 39 -19 L25 -3 Q-4 -10 -32 5Z',black);
    line('M-28 -5 Q-3 -23 20 -15','#813040',2);
    line('M-11 8 Q15 11 26 -5',shade,1.8);
    c.restore();
  }
  // Nose, lips and highlights
  shape('M238 210 L214 265 234 274 257 267 239 265Z','#87314588');
  shape('M236 224 L218 261 235 265Z',skin);
  line('M218 267 L225 270 M241 269 Q246 265 251 267',shade,2.4);
  shape('M214 298 Q227 293 234 291 L242 294 Q246 288 255 290 L279 292 Q258 320 233 312Z','#942339');
  shape('M214 298 Q242 304 279 292 Q254 316 232 310Z',scene.glamour?'#ef354b':'#ce625b');
  line('M215 298 Q239 302 277 292',shade,2.3);
  line('M235 307 L251 305','#ffe3cc',2.4);
  line('M231 322 L252 322','#853a4266',3);
  // Swept fringe, individual highlights
  shape('M147 246 C161 186 98 109 217 49 C292 0 443 34 442 169 Q440 219 385 272 Q408 196 362 215 Q280 187 268 104 Q220 178 181 181 L163 260Z',strands,rim,3.5);
  shape('M269 103 Q342 69 380 211 Q307 178 269 103Z',ramp(267,97,388,211,base,black,base));
  shape('M269 101 Q190 109 149 224 Q205 177 269 101Z',base);
  for(let i=0;i<15;i++) {
    line('M'+(145+i*2)+' 178 C168 '+(75-i*2)+' '+(246+i*3)+' '+(78-i*4)+' 275 101',gloss,i%4===0?2.5:1);
    line('M266 99 Q'+(352+i*7)+' '+(100-i*6)+' '+(382+i*3)+' 213',gloss,i%3===0?2:1);
  }
  line('M177 185 Q165 124 220 79 Q301 8 386 70',key,2.4);
  line('M265 104 Q150 178 165 298',base,4);
  if (scene.glasses !== false) {
    const glass = ramp(265,185,276,254,'#32284b','#070b1a','#131526','#291e36');
    shape('M171 202 Q194 198 232 207 Q232 250 202 249 Q176 250 171 202Z',glass,'#080919',5);
    shape('M245 207 Q279 189 343 192 L335 220 Q324 250 284 246 Q250 243 245 207Z',glass,'#080919',5);
    line('M231 212 Q239 206 246 211 M338 198 L377 206',black,7);
    line('M249 208 Q286 192 343 194 M174 205 Q190 199 227 208',key,2.6);
    shape('M267 205 L306 198 278 234 265 229Z','#dddfff22');
    line('M299 230 L318 206 M183 221 L199 207',rim,1.6);
  }
  // In-ear receiver
  c.beginPath(); c.ellipse(367,243,9,13,.4,0,Math.PI*2);c.fillStyle=black;c.fill();c.strokeStyle=key;c.lineWidth=2;c.stroke();
  line('M364 248 Q381 296 323 310 L293 311',black,4);
  line('M291 311 L303 310',key,5);
  c.restore();
  c.restore();
}
