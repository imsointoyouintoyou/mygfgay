(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0 };
  let sketch = null;
  let starBurst = null;
  let active = false;
  let careHandler = null;
  let caring = false;
  let reaction = '';
  let reactionUntil = 0;
  let lastCareTime = 0;
  let lastMood = null;
  let careStats = { pets: 0, feeds: 0 };
  let resetBubbleTimer = 0;

  window.addEventListener('pointermove', event => {
    pointer.x = (event.clientX / Math.max(1, window.innerWidth) - .5) * 2;
    pointer.y = (event.clientY / Math.max(1, window.innerHeight) - .5) * 2;
  }, { passive: true });
  window.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; });

  function startStars() {
    if (sketch || typeof window.p5 !== 'function') return;
    const host = $('spaceBackground');
    if (!host) return;
    try {
      sketch = new window.p5(p => {
        let stars = [], dust = [], offsetX = 0, offsetY = 0, scrollDepth = 0;
        let seed = 241;
        const rand = () => { seed = (Math.imul(seed,1664525) + 1013904223) >>> 0; return seed / 4294967296; };
        const wrap = (v, size) => ((v % size) + size) % size;
        const palette = [[235,237,255],[191,194,255],[164,218,255],[255,211,234]];
        function seedStars() {
          seed = 241;
          const count = Math.round(Math.min(460, Math.max(180, p.width * p.height / 3200)));
          stars = Array.from({length:count}, () => ({
            x:rand(), y:rand(), depth:Math.pow(rand(),1.7)*1.45+.1,
            radius:.35+Math.pow(rand(),3)*1.55, alpha:45+rand()*150,
            phase:rand()*Math.PI*2, tone:palette[Math.floor(rand()*palette.length)]
          }));
          dust = Array.from({length:95}, () => {
            const a=rand()*Math.PI*2, r=Math.sqrt(rand());
            return {x:.67+Math.cos(a)*r*.33,y:.28+Math.sin(a)*r*.21,alpha:13+rand()*45,depth:.35+rand()*.3};
          });
        }
        p.setup = () => {
          p.pixelDensity(Math.min(window.devicePixelRatio || 1, 1.6));
          p.createCanvas(window.innerWidth, window.innerHeight);
          p.frameRate(30);
          host.classList.add('has-canvas');
          seedStars();
          if (reduced.matches) p.noLoop();
        };
        p.draw = () => {
          p.clear();
          const t = reduced.matches ? 0 : p.millis()/1000;
          if (!reduced.matches) {
            offsetX += (pointer.x*21-offsetX)*.035;
            offsetY += (pointer.y*14-offsetY)*.035;
            scrollDepth += (window.scrollY*.13-scrollDepth)*.05;
          } else { offsetX=offsetY=scrollDepth=0; }
          p.noStroke();
          for (const d of dust) {
            const x=wrap(d.x*p.width-offsetX*d.depth,p.width);
            const y=wrap(d.y*p.height-offsetY*d.depth-scrollDepth*.3,p.height);
            p.fill(182,162,249,d.alpha);
            p.ellipse(x,y,.9,.9);
          }
          for (const s of stars) {
            const drift = t*(.4+s.depth*.4);
            const x = wrap(s.x*p.width + offsetX*s.depth + drift,p.width);
            const y = wrap(s.y*p.height + offsetY*s.depth - scrollDepth*s.depth + drift*.2,p.height);
            const twinkle = .80+.20*Math.sin(t*.9+s.phase);
            const [r,g,b] = s.tone;
            p.noStroke();
            if(s.radius>1.38){
              p.fill(r,g,b,s.alpha*.08);
              p.circle(x,y,s.radius*7);
            }
            p.fill(r,g,b,s.alpha*twinkle);
            p.circle(x,y,s.radius*1.65);
            if(s.radius>1.75 && s.alpha>125){
              p.stroke(r,g,b,s.alpha*.65);
              p.strokeWeight(.7);
              p.line(x-3,y,x+3,y);
              p.line(x,y-3,x,y+3);
            }
          }
          // A tiny shooting star crosses the field every 27 seconds.
          if(!reduced.matches){
            const comet=(t+11)%27;
            if(comet<1.25){
              const k=comet/1.25, x=p.width*(.79-.30*k), y=p.height*(.08+.22*k);
              p.strokeWeight(1.2);p.stroke(203,205,255,Math.sin(k*Math.PI)*185);
              p.line(x+42,y-22,x,y);p.noStroke();p.fill(255,255,255,190);p.circle(x,y,2.4);
            }
          }
          if(starBurst && !reduced.matches){
            const age=(performance.now()-starBurst.time)/1300;
            if(age>=1)starBurst=null;
            else {
              for(let i=0;i<32;i++){
                const a=i*2.399963, len=(30+(i%7)*8)*age*2.8, x=starBurst.x+Math.cos(a)*len, y=starBurst.y+Math.sin(a)*len;
                p.noStroke();p.fill(225,218,255,255*(1-age));p.circle(x,y,1.5+(i%3));
              }
            }
          }
        };
        p.windowResized=()=>{p.resizeCanvas(window.innerWidth,window.innerHeight);seedStars();if(reduced.matches)p.redraw();};
      }, host);
    } catch (_) {
      host.classList.remove('has-canvas');
      sketch = null; // The CSS starfield remains a useful fallback.
    }
  }
  const p5Script = $('p5Library');
  if (typeof window.p5 === 'function') startStars();
  else p5Script?.addEventListener('load', startStars, { once:true });
  document.addEventListener('visibilitychange', () => {
    if (!sketch) return;
    if (document.hidden || reduced.matches) sketch.noLoop();
    else sketch.loop();
  });
  reduced.addEventListener?.('change', () => {
    if (!sketch) return;
    if (reduced.matches) { sketch.noLoop(); sketch.redraw(); }
    else if (!document.hidden) sketch.loop();
  });

  function burst() {
    const origin = $('originBurst');
    if (!origin || reduced.matches) return;
    const rect = origin.getBoundingClientRect();
    starBurst = { x:rect.left+rect.width/2, y:rect.top+rect.height/2, time:performance.now() };
    origin.classList.remove('burst');
    void origin.offsetWidth;
    origin.classList.add('burst');
    window.setTimeout(() => origin.classList.remove('burst'), 850);
  }
  $('originBurst')?.addEventListener('click', burst);

  // Vito: an original 48 × 40 pixel sprite, drawn directly on a low-res canvas.
  // His white fur, black ears, spots, paws and tail are deliberately chunky.
  const canvas = $('vitoCanvas');
  const ctx = canvas?.getContext('2d', { alpha:true });
  const c = { edge:'#292437', black:'#22212c', ink:'#12111b', white:'#f0edf6', shade:'#b9b7cd', pink:'#f1aeca', eyes:'#a9d7ab' };
  const box = (x,y,w,h,color) => { ctx.fillStyle=color;ctx.fillRect(x,y,w,h); };
  function pixelHeart(x,y,color) {
    box(x+1,y,2,1,color);box(x+4,y,2,1,color);
    box(x,y+1,7,2,color);box(x+1,y+3,5,1,color);box(x+2,y+4,3,1,color);box(x+3,y+5,1,1,color);
  }
  function drawVito() {
    if (!ctx || !active || document.hidden) return;
    const time=performance.now(), anim=reduced.matches?0:time;
    const happy = time < reactionUntil;
    const feeding=happy&&reaction==='feed';
    const blink = !happy && Math.floor(anim/165)%29===0;
    const wag = Math.floor(anim/450)%2;
    const bob = happy&&!reduced.matches?Math.round(Math.sin(anim/100)*1):0;
    ctx.clearRect(0,0,48,40);
    // Small crescent of moon rock, not another UI card.
    box(6,33,36,1,'#615c87');box(3,34,42,2,'#45445f');box(7,36,34,2,'#2e304a');
    box(11,34,6,1,'#7d739b');box(30,35,5,1,'#5c5c82');box(27,37,4,1,'#4b4b69');
    ctx.save();ctx.translate(0,bob);
    // Curved mostly-black tail behind the body, white tip.
    box(34,22,4,8,c.edge);box(37,19-wag,4,8,c.edge);box(40,17-wag*2,3,5,c.edge);
    box(35,23,2,6,c.black);box(38,20-wag,2,6,c.black);box(41,18-wag*2,1,3,c.white);
    // plump sitting body silhouette
    box(16,20,17,2,c.edge);box(13,22,23,8,c.edge);box(15,30,20,2,c.edge);
    box(17,21,15,2,c.white);box(14,23,21,7,c.white);box(16,30,17,1,c.shade);
    // body patches, uneven black spots
    box(26,22,7,6,c.black);box(24,24,3,3,c.black);box(31,23,3,5,c.black);
    box(14,25,4,3,c.black);box(14,27,3,2,c.black);
    // white paws
    box(14,29,6,4,c.edge);box(21,29,6,4,c.edge);
    box(15,30,4,2,c.white);box(22,30,4,2,c.white);
    box(16,31,1,1,c.shade);box(23,31,1,1,c.shade);
    // ears, wide head and outline
    box(12,6,3,2,c.edge);box(11,8,6,5,c.edge);box(11,11,8,5,c.edge);
    box(28,6,3,2,c.edge);box(27,8,5,6,c.edge);box(25,11,8,5,c.edge);
    box(13,7,2,4,c.black);box(12,9,5,5,c.black);box(14,10,2,3,c.pink);
    box(29,7,1,4,c.black);box(27,9,4,5,c.black);box(28,10,2,3,c.pink);
    box(14,11,16,2,c.edge);box(11,13,23,9,c.edge);box(13,22,19,2,c.edge);
    box(15,12,14,2,c.white);box(12,14,21,8,c.white);box(14,22,17,1,c.shade);
    // asymmetrical facial patches (left ear and right cheek)
    box(12,13,6,4,c.black);box(12,16,4,3,c.black);box(29,13,3,4,c.black);box(30,16,3,3,c.black);
    box(18,12,4,2,c.shade);
    // eyes blink and become satisfied arcs when fed or petted.
    if(happy||blink){
      box(16,17,4,1,c.ink);box(17,16,2,1,c.ink);box(25,17,4,1,c.ink);box(26,16,2,1,c.ink);
    }else{
      box(16,16,3,3,c.eyes);box(17,16,1,2,c.ink);box(25,16,3,3,c.eyes);box(26,16,1,2,c.ink);
      box(16,16,1,1,'#fff');box(25,16,1,1,'#fff');
    }
    box(21,19,2,1,c.pink);box(21,20,1,1,c.ink);box(20,21,2,1,c.ink);box(22,21,2,1,c.ink);
    box(14,19,2,1,c.pink);box(29,19,2,1,c.pink);
    box(9,19,3,1,c.shade);box(9,21,4,1,c.shade);box(33,19,4,1,c.shade);box(33,21,3,1,c.shade);
    // Pixel scarf: a muted little celestial bow.
    box(19,23,7,2,'#a6a2da');box(22,25,3,2,'#817ab1');
    ctx.restore();
    if(happy) {
      const drift=reduced.matches?0:Math.floor((time-(reactionUntil-2300))/300);
      if(feeding){
        box(37,26,6,3,'#94c8e5');box(36,27,2,1,'#d4f2ff');box(43,25,2,1,'#94c8e5');box(43,29,2,1,'#94c8e5');box(39,27,1,1,'#302e40');
        if(drift>2)pixelHeart(34,6,'#dfc1ff');
      }else{
        pixelHeart(33,Math.max(1,9-drift),'#e6accd');
        pixelHeart(5,Math.max(1,13-drift),'#d1c7ff');
      }
    }
  }
  function setButtons(disabled) {
    for (const id of ['vitoPet','vitoFeed','vitoPetSprite']) { const el=$(id);if(el)el.disabled=disabled; }
  }
  function updateCare(stats) {
    careStats = { pets:Math.max(0, Number(stats?.pets)||0), feeds:Math.max(0,Number(stats?.feeds)||0) };
    if (!active) return;
    $('vitoPets').textContent = careStats.pets+' '+(careStats.pets===1?'pet':'pets');
    $('vitoFeeds').textContent = careStats.feeds+' '+(careStats.feeds===1?'snack':'snacks');
    $('vitoMood').textContent = careStats.pets+careStats.feeds>0?'♡':'✧';
    const total=careStats.pets+careStats.feeds;
    if(lastMood!==null&&total>lastMood&&!caring){
      $('vitoSpeech').textContent='someone loves me!';
      clearTimeout(resetBubbleTimer);resetBubbleTimer=setTimeout(()=>{if(active&&!caring)$('vitoSpeech').textContent='mrrp.'},2500);
    }
    lastMood=total;
  }
  async function care(action) {
    if(!active||caring||!careHandler)return;
    // Keep a mini game from hammering the Sheets API when a button is spammed.
    if(Date.now()-lastCareTime<2000)return;
    caring=true;lastCareTime=Date.now();setButtons(true);
    $('vitoSpeech').textContent=action==='feed'?'finding a snack…':'incoming headpats…';
    try {
      await careHandler(action);
      if(!active)return;
      reaction=action;reactionUntil=performance.now()+2300;
      $('vitoSpeech').textContent=action==='feed'?'nom nom. ♡':'purrrrr. ♡';
      clearTimeout(resetBubbleTimer);resetBubbleTimer=setTimeout(()=>{if(active&&!caring)$('vitoSpeech').textContent='mrrp.'},2600);
      drawVito();
    } catch(error) {
      if(active)$('vitoSpeech').textContent=error.message||'try again in a moment.';
    } finally {
      caring=false;setButtons(!active);
    }
  }
  $('vitoPet')?.addEventListener('click',()=>care('pet'));
  $('vitoPetSprite')?.addEventListener('click',()=>care('pet'));
  $('vitoFeed')?.addEventListener('click',()=>care('feed'));
  setInterval(drawVito,120);
  function setActive(on) {
    active=Boolean(on);setButtons(!active);lastMood=null;
    if(!active){
      reaction='';reactionUntil=0;careStats={pets:0,feeds:0};lastCareTime=0;
      clearTimeout(resetBubbleTimer);
      if(canvas&&ctx)ctx.clearRect(0,0,48,40);
      if($('vitoSpeech'))$('vitoSpeech').textContent='mrrp.';
      if($('vitoMood'))$('vitoMood').textContent='✧';
      if($('vitoPets'))$('vitoPets').textContent='0 pets';
      if($('vitoFeeds'))$('vitoFeeds').textContent='0 snacks';
    }else { updateCare(careStats);drawVito(); }
  }
  window.OURS_SPACE=Object.freeze({setActive,updateCare,onCare:handler=>careHandler=handler,burst});
})();
