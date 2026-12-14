import type { Scene } from './graphicDesign';
import { random } from './graphicDesign';

type Paint = string | CanvasGradient;

// Portrait in local coordinates. Each contour, reflection and garment is drawn independently.
export function drawAgent(c: CanvasRenderingContext2D, scene: Scene, seed: number, rim:string, key:string) {
  const rng = random(seed);
  const evening = scene.glamour && scene.outfit !== 'jacket';
  const cut = scene.haircut ?? (evening ? 'long' : (['long','bob','ponytail'] as const)[seed % 3]);
  const hair = scene.hair ?? (['black','brown','black','red','blonde'] as const)[seed % 5];
  const base = {black:'#151125', brown:'#42202b', red:'#8f291e', blonde:'#dca269'}[hair];
  const suit = scene.suit ?? (evening ? '#9d143d' : '#1b1b32');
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
  if (evening) {
    // Asymmetric neckline, light across the shoulder and satin folds.
    const gold = ramp(164,390,392,467,'#e59350','#fff4c4','#aa5430','#fff3ad');
    shape('M239 284 C260 394 198 422 137 448 Q84 470 74 527 L45 723 H583 Q570 585 532 487 C506 410 426 443 382 398 Q347 371 363 263Z',
      ramp(164,524,443,341,'#9b3b4c','#fca180',skin,'#d37667','#87334f'),rim,3);
    shape('M245 309 L365 253 Q341 331 268 388 L226 408 Q251 366 245 309','#391326a6');
    shape('M244 387 Q271 421 277 445 L255 440Z','#84374670');
    shape('M282 456 Q348 414 428 438 Q355 433 282 456','#a84e53a1');
    line('M276 448 Q364 415 432 434 M460 433 Q514 442 522 488','#ffe2bd',3.3);
    line('M177 443 L214 455 M382 396 Q431 431 466 429',key,2.5);
    shape('M56 732 Q58 626 97 559 C149 469 136 448 189 421 Q176 474 224 574 C270 508 364 514 437 487 Q471 478 508 451 Q476 510 480 562 L441 709Z',
      ramp(97,506,320,717,black,suit,'#240c23',suit,black));
    shape('M225 574 Q311 561 432 490 L494 460 C433 536 362 575 225 574Z',
      ramp(237,579,430,488,'#381328',suit,'#fff0ccaa',suit));
    shape('M72 654 Q125 578 225 574 Q140 548 140 471 Q156 562 225 574 Q93 596 72 654Z','#ffc4bf9e');
    line('M61 661 Q119 565 225 574 Q368 559 492 465',gold,2);
    line('M245 608 Q382 580 451 519 M201 612 Q110 626 84 714',suit,4);
    line('M248 636 Q377 616 435 568 M277 656 Q355 652 411 612','#07071888',9);
    line('M396 709 Q409 602 525 547 Q535 638 581 710',rim,3);
    shape('M392 719 Q422 593 526 531 L585 741Z',ramp(446,595,570,681,suit,black,suit));
    line('M227 400 Q207 429 241 500 Q298 482 381 394',gold,2.7);
    shape('M241 497 L252 510 243 534 233 512Z',ramp(232,500,252,512,key,'#f9ffff',rim),gold,2);
  } else {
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
  }
  // Face, lit planes and jaw
  c.save();
  c.translate(295,312); c.rotate((rng()-.5)*.16 + (evening ? -.12 : 0)); c.translate(-295,-312);
  shape('M188 160 Q192 67 310 83 Q405 100 380 223 L350 283 Q313 337 265 357 Q246 364 232 351 L198 314 Q188 300 183 271 L180 240 186 215Z',complexion);
  shape('M186 221 L185 270 198 308 229 346 251 358 221 321 210 291Z','#9f434455');
  shape('M344 231 L287 260 271 296 280 319 340 282 361 225Z','#7e29443a');
  shape('M274 242 Q298 229 341 233 L299 249Z','#ffe0c38c');
  shape('M220 141 Q236 119 275 128 L303 161 234 164Z','#ffddbf66');
  shape('M355 214 C397 173 398 236 368 264 Q349 281 349 259Z',warm,key,2);
  line('M360 232 Q380 199 380 224 L364 248','#702837',5);
  if (scene.glamour) {
    for (const [x,y,r] of [[295,248,44],[201,249,21],[296,196,42]]) {
      const tint=c.createRadialGradient(x,y,0,x,y,r);
      tint.addColorStop(0, y<200 ? '#53072d93' : '#e82b4b73');
      tint.addColorStop(1,'#e82b4b00');
      c.fillStyle=tint; c.fillRect(x-r,y-r,2*r,2*r);
    }
    shape('M186 194 Q190 172 227 186 L225 191 Q196 181 186 194 M254 184 Q302 151 339 180 Q310 162 261 190Z',shade);
  } else {
  // Brows, liner and eyes
  shape('M185 197 L192 181 225 190 229 199 202 190Z',shade);
  shape('M255 191 Q306 157 336 182 Q307 173 262 199Z',shade);
  }
  for(const [x,y,s] of [[209,214,.7],[292,211,1]]) {
    c.save(); c.translate(x,y); c.scale(s,1);
    if (scene.glamour) {
      c.scale(1.09,1.15);
      for (let k=0;k<6;k++) line('M'+(12+k*2)+' -6 q9 -4 '+(15+k)+' '+(-9-k),black,1.5);
    }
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
  if (scene.glamour) {
    shape('M211 296 Q228 284 238 290 Q253 279 283 289 Q260 318 234 314 Q224 312 211 296Z',
      ramp(236,286,240,316,'#841232','#de1036','#fa3057','#a30c3c'));
    shape('M212 296 Q229 298 238 295 Q255 291 281 289 Q244 307 212 296Z','#460d20');
    line('M229 296 Q247 294 259 294','#ffd6c9',2);
    line('M236 307 Q248 309 255 305','#ffb9ab',2.4);
    shape('M285 279a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',shade);
  }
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
  if (evening && cut==='long') {
    // Loose hair curled over the shoulder, away from the face.
    shape('M259 70 C128 30 85 191 130 315 C168 420 43 414 70 550 Q72 500 145 456 C114 490 108 552 147 604 C117 523 222 457 182 340 C135 208 186 159 259 70Z',strands,rim,2.7);
    shape('M334 54 C439 97 401 223 392 290 C368 421 541 411 439 556 Q527 494 494 424 C584 492 492 545 512 621 C530 539 622 502 522 376 C408 232 533 54 334 54Z',strands,rim,3);
    for(let i=0;i<9;i++){
      const j=i*4;
      line('M201 84 C'+(34+j)+' 252 '+(258-j)+' 302 '+(109+j)+' 461',gloss,2);
      line('M389 96 C'+(478+j)+' 220 '+(311+j)+' 321 '+(495+j)+' 456',gloss,1.8);
    }
    line('M188 124 C140 288 255 330 155 431 M393 265 C335 382 532 391 470 512',base,5);
  }
  if (scene.glasses ?? !evening) {
    const glass = ramp(265,185,276,254,'#32284b','#070b1a','#131526','#291e36');
    shape('M171 202 Q194 198 232 207 Q232 250 202 249 Q176 250 171 202Z',glass,'#080919',5);
    shape('M245 207 Q279 189 343 192 L335 220 Q324 250 284 246 Q250 243 245 207Z',glass,'#080919',5);
    line('M231 212 Q239 206 246 211 M338 198 L377 206',black,7);
    line('M249 208 Q286 192 343 194 M174 205 Q190 199 227 208',key,2.6);
    shape('M267 205 L306 198 278 234 265 229Z','#dddfff22');
    line('M299 230 L318 206 M183 221 L199 207',rim,1.6);
  }
  if (evening) {
    const jewel=ramp(358,267,374,311,key,'#fff7c0',rim);
    line('M362 260 L366 295',jewel,3);
    shape('M366 285 L375 304 367 321 357 304Z',jewel,'#ffdea6',1.8);
    line('M357 266 L365 254 Q375 231 372 225',key,2);
  } else {
  // In-ear receiver
  c.beginPath(); c.ellipse(367,243,9,13,.4,0,Math.PI*2);c.fillStyle=black;c.fill();c.strokeStyle=key;c.lineWidth=2;c.stroke();
  line('M364 248 Q381 296 323 310 L293 311',black,4);
  line('M291 311 L303 310',key,5);
  }
  c.restore();
  c.restore();
}
