(function(){
"use strict";
const G=20, KEY="gatecraft-lite-v1";
const TYPES={
  IN :{n:0,w:60,h:40,label:"IN"},  AND:{n:2,w:80,h:60,label:"AND"}, OR:{n:2,w:80,h:60,label:"OR"},
  XOR:{n:2,w:80,h:60,label:"XOR"}, NOT:{n:1,w:70,h:40,label:"NOT"}, LED:{n:1,w:50,h:50,label:"LED",noOut:true},
  CLK:{n:0,w:70,h:40,label:"CLK"}
};
const svg=document.getElementById("board");
let gates=new Map(), wires=[], nextId=1, tick=0, running=false, timer=null;
let selected=null, pending=null, drag=null, mouse={x:0,y:0};
const freshG=new Map(), freshW=new Set();
const $=id=>document.getElementById(id), HN=64, HK=["IN","CLK","LED"], hist=new Map(); let activity=0;
const esc=t=>String(t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));
const ph=p=>`style="animation-delay:-${((performance.now()/1000)%p).toFixed(2)}s"`; // keeps loops seamless across re-renders

/* ---------- model ---------- */
function uniqName(type,map){map=map||gates;const used=new Set([...map.values()].map(g=>g.name));let n=1;while(used.has(type+n))n++;return type+n;}
function addGate(type,x,y,val,name){
  const id="g"+(nextId++);
  gates.set(id,{id,type,name:name||uniqName(type),x,y,val:val?1:0,out:type==="IN"?(val?1:0):0});
  freshG.set(id,freshG.size*70);
  return id;
}
function addWire(from,to,pin){
  wires=wires.filter(w=>!(w.to===to&&w.pin===pin));      // one wire per input pin
  const wid="w"+(nextId++);wires.push({id:wid,from,to,pin});freshW.add(wid);
}
function deleteGate(id){
  gates.delete(id);hist.delete(id);
  wires=wires.filter(w=>w.from!==id&&w.to!==id);          // no dangling wires
  if(selected===id) selected=null;
  if(pending&&pending.from===id) pending=null;
}
/* wire lookup: "gateId:pin" -> source gateId */
function wireMap(){ const m=new Map(); for(const w of wires) m.set(w.to+":"+w.pin,w.from); return m; }
function inputsOf(g,wm){
  const a=[]; for(let i=0;i<TYPES[g.type].n;i++){
    const src=gates.get(wm.get(g.id+":"+i)); a.push(src?src.out:0);
  } return a;
}

/* ---------- double-buffered simulation ---------- */
function evaluateGate(g,inp,t){
  switch(g.type){
    case "AND": return inp[0]&inp[1];
    case "OR":  return inp[0]|inp[1];
    case "XOR": return inp[0]^inp[1];
    case "NOT": return inp[0]^1;
    case "LED": return inp[0];
    case "IN":  return g.val;
    case "CLK": return Math.floor(t/4)%2;
  } return 0;
}
function stepSimulation(){
  const wm=wireMap(), next=new Map(), prevOut=new Map([...gates].map(([i,g])=>[i,g.out]));
  for(const g of gates.values()) next.set(g.id,evaluateGate(g,inputsOf(g,wm),tick)); // read previous tick only
  for(const [id,v] of next) gates.get(id).out=v;                                      // then commit
  activity=0;
  for(const g of gates.values()){
    g.changed=prevOut.get(g.id)!==g.out; if(g.changed) activity++;
    if(HK.includes(g.type)){const a=hist.get(g.id)||[];a.push(g.out);if(a.length>HN)a.shift();hist.set(g.id,a);}
  }
  tick++;
}

/* ---------- geometry ---------- */
const pinIn =(g,i)=>({x:g.x,y:g.y+TYPES[g.type].h*(i+1)/(TYPES[g.type].n+1)});
const pinOut=g=>({x:g.x+TYPES[g.type].w,y:g.y+TYPES[g.type].h/2});
const curve=(a,b)=>{const d=Math.max(40,Math.abs(b.x-a.x)/2);return `M${a.x} ${a.y}C${a.x+d} ${a.y} ${b.x-d} ${b.y} ${b.x} ${b.y}`;};

/* ---------- render ---------- */
function render(){
  const wm=wireMap(); let h="";
  for(const w of wires){
    const a=gates.get(w.from), b=gates.get(w.to); if(!a||!b) continue;
    const d=curve(pinOut(a),pinIn(b,w.pin));
    h+=`<g class="wire ${a.out?"hi":""}" data-wire="${w.id}"><path class="hit" d="${d}"/><path class="w ${freshW.has(w.id)?"draw":""}" pathLength="1" d="${d}"/>${a.out?`<path class="glow2" d="${d}" ${ph(1)}/><path class="flow" d="${d}" ${ph(.5)}/>`:""}</g>`;
  }
  for(const g of gates.values()){
    const T=TYPES[g.type], inp=inputsOf(g,wm), on=g.type==="LED"?inp[0]:g.out;
    h+=`<g class="gate ${g.type==="IN"?"inp":""} ${selected===g.id?"sel":""} ${g.type==="IN"&&g.val?"hi":""}" data-gate="${g.id}" transform="translate(${g.x} ${g.y})"><g class="${freshG.has(g.id)?"pop":""}" style="animation-delay:${freshG.get(g.id)||0}ms"><text class="nm" x="${TYPES[g.type].w/2}" y="-8">${esc(g.name)}</text>`;
    if(g.type==="LED"){
      h+=`<circle class="led ${on?"hi":""}" ${on?ph(1.6):""} cx="${T.w/2}" cy="${T.h/2}" r="18"/><text x="${T.w/2}" y="${T.h+13}">${on}</text>`;
      if(selected===g.id) h+=`<circle cx="${T.w/2}" cy="${T.h/2}" r="23" fill="none" stroke="var(--accent)" stroke-width="2"/>`;
    }else{
      h+=`<rect class="body" width="${T.w}" height="${T.h}" rx="9"/>`;
      if(g.type==="IN") h+=`<text class="big" x="${T.w/2}" y="${T.h/2+6}" style="fill:${g.val?"var(--high)":"var(--mute)"}">${g.val}</text>`;
      else h+=`<text x="${T.w/2}" y="${T.h/2+5}">${T.label}</text>`;
    }
    for(let i=0;i<T.n;i++){const p=pinIn(g,i);h+=`<circle class="pin ${inp[i]?"hi":""}" data-gate="${g.id}" data-pin="i${i}" cx="${p.x-g.x}" cy="${p.y-g.y}" r="6"/>`;}
    if(!T.noOut){const p=pinOut(g);h+=`${g.changed?`<circle class="ripple ${g.out?"":"lo"}" cx="${p.x-g.x}" cy="${p.y-g.y}" r="6"/>`:""}<circle class="pin ${g.out?"hi":""}" data-gate="${g.id}" data-pin="o" cx="${p.x-g.x}" cy="${p.y-g.y}" r="6"/>`;}
    h+=`</g></g>`;
  }
  if(pending){const a=gates.get(pending.from); if(a) h+=`<path class="preview" ${ph(.6)} d="${curve(pinOut(a),mouse)}"/>`;}
  svg.innerHTML=h;
  document.getElementById("tick").textContent=tick;
  document.getElementById("gc").textContent=gates.size;
  document.getElementById("wc").textContent=wires.length;
  document.getElementById("empty").classList.toggle("gone",gates.size>0);
  freshG.clear();freshW.clear();for(const g of gates.values())g.changed=false;updateUI();
}

/* ---------- persistence ---------- */
function serialize(){return JSON.stringify({version:1,nextId,gates:[...gates.values()].map(({id,type,name,x,y,val})=>({id,type,name,x,y,val})),wires});}
function save(){try{localStorage.setItem(KEY,serialize());}catch(e){}}
function load(json){
  const d=JSON.parse(json);
  if(!d||!Array.isArray(d.gates)||!Array.isArray(d.wires)) throw new Error("Not a Gatecraft circuit file.");
  const g2=new Map();
  for(const g of d.gates){
    if(!TYPES[g.type]||typeof g.x!=="number"||typeof g.y!=="number"||!g.id) throw new Error("Invalid gate in file.");
    g2.set(g.id,{id:String(g.id),type:g.type,name:String(g.name||"").slice(0,8)||uniqName(g.type,g2),x:g.x,y:g.y,val:g.val?1:0,out:g.type==="IN"&&g.val?1:0});
  }
  const w2=d.wires.filter(w=>g2.has(w.from)&&g2.has(w.to)&&Number.isInteger(w.pin)&&w.pin>=0&&w.pin<TYPES[g2.get(w.to).type].n&&!TYPES[g2.get(w.from).type].noOut)
                  .map(w=>({id:String(w.id||"w"+Math.random().toString(36).slice(2)),from:w.from,to:w.to,pin:w.pin}));
  gates=g2; wires=w2; selected=null; pending=null; tick=0; hist.clear();
  const maxId=Math.max(0,...[...g2.keys(),...w2.map(w=>w.id)].map(k=>parseInt(String(k).replace(/\D/g,""),10)||0));
  nextId=Math.max(Number(d.nextId)||1,maxId+1);   // new IDs can never clash with imported ones
}
function msg(t){const m=document.getElementById("msg");m.textContent=t;m.classList.remove("show");void m.offsetWidth;m.classList.add("show");}
function changed(){save();render();}

/* ---------- presets ---------- */
const PRESETS={
  half(){const A=addGate("IN",100,100,0,"A"),B=addGate("IN",100,200,0,"B"),X=addGate("XOR",300,80),N=addGate("AND",300,220),S=addGate("LED",500,95,0,"SUM"),C=addGate("LED",500,235,0,"CARRY");
    addWire(A,X,0);addWire(B,X,1);addWire(A,N,0);addWire(B,N,1);addWire(X,S,0);addWire(N,C,0);},
  sr(){const S=addGate("IN",80,80,0,"S"),R=addGate("IN",80,320,1,"R"),O1=addGate("OR",260,300),N1=addGate("NOT",400,310),O2=addGate("OR",260,100),N2=addGate("NOT",400,110),Q=addGate("LED",560,300,0,"Q"),Qb=addGate("LED",560,100,0,"Qbar");
    addWire(R,O1,0);addWire(N2,O1,1);addWire(O1,N1,0);addWire(N1,O2,1);addWire(S,O2,0);addWire(O2,N2,0);addWire(N1,Q,0);addWire(N2,Qb,0);},
  osc(){const N=addGate("NOT",200,160),L=addGate("LED",400,155,0,"OUT");addWire(N,N,0);addWire(N,L,0);}
};
function loadPreset(k){
  gates=new Map();wires=[];selected=null;pending=null;tick=0;hist.clear();nextId=1;PRESETS[k]();
  changed(); msg(k==="sr"?"SR-Latch: R starts HIGH (reset). Press Play, then toggle S/R.":"Preset loaded. Press Play.");
}

/* ---------- sim controls ---------- */
const playBtn=document.getElementById("play"), speed=document.getElementById("speed");
function loop(){ if(!running) return; stepSimulation(); render(); timer=setTimeout(loop,1000/speed.value); }
function setRunning(v){running=v;clearTimeout(timer);playBtn.textContent=v?"Pause":"Play";document.body.classList.toggle("running",v);document.getElementById("state").textContent=v?"Running":"Paused";playBtn.classList.toggle("on",v);playBtn.classList.toggle("primary",!v);if(v)loop();}
playBtn.onclick=()=>setRunning(!running);
document.getElementById("step").onclick=()=>{setRunning(false);stepSimulation();render();};
speed.oninput=()=>document.getElementById("spv").textContent=speed.value+" t/s";

/* ---------- toolbar ---------- */
let spawn=0;
document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{
  const r=svg.getBoundingClientRect(), o=(spawn++%8)*G;
  const id=addGate(b.dataset.add,Math.round((r.width/2-40+o)/G)*G,Math.round((r.height/2-40+o)/G)*G);
  selected=id;changed();
});
document.getElementById("preset").onchange=e=>{if(e.target.value)loadPreset(e.target.value);e.target.value="";};
document.getElementById("delSel").onclick=()=>{if(selected){deleteGate(selected);changed();}else msg("Select a gate first.");};
document.getElementById("clear").onclick=()=>{gates=new Map();wires=[];selected=null;pending=null;tick=0;hist.clear();changed();};
document.getElementById("export").onclick=()=>{
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([serialize()],{type:"application/json"}));
  a.download="circuit.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);msg("Exported circuit.json");
};
const file=document.getElementById("file");
document.getElementById("import").onclick=()=>file.click();
file.onchange=()=>{
  const f=file.files[0]; if(!f) return;
  const r=new FileReader();
  r.onload=()=>{try{load(r.result);changed();msg("Circuit imported.");}catch(e){msg("Import failed: "+e.message);}};
  r.readAsText(f); file.value="";
};

/* ---------- pointer interaction ---------- */
function pt(e){const r=svg.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
svg.addEventListener("pointerdown",e=>{
  mouse=pt(e); const t=e.target;
  const pin=t.closest("[data-pin]");
  if(pin){
    const id=pin.dataset.gate,k=pin.dataset.pin;
    if(k==="o") pending={from:id};
    else if(pending){addWire(pending.from,id,+k.slice(1));pending=null;save();}
    render();return;
  }
  const wr=t.closest("[data-wire]");
  if(wr){wires=wires.filter(w=>w.id!==wr.dataset.wire);changed();return;}
  const ge=t.closest("[data-gate]");
  if(ge){const g=gates.get(ge.dataset.gate);selected=g.id;pending=null;drag={id:g.id,dx:mouse.x-g.x,dy:mouse.y-g.y,sx:mouse.x,sy:mouse.y,moved:false};render();return;}
  selected=null;pending=null;render();
});
svg.addEventListener("pointermove",e=>{
  mouse=pt(e);
  if(drag){
    if(Math.hypot(mouse.x-drag.sx,mouse.y-drag.sy)>3) drag.moved=true;
    if(drag.moved){const g=gates.get(drag.id);g.x=Math.max(0,Math.round((mouse.x-drag.dx)/G)*G);g.y=Math.max(0,Math.round((mouse.y-drag.dy)/G)*G);render();}
  }else if(pending) render();
});
window.addEventListener("pointerup",()=>{
  if(!drag) return;
  const g=gates.get(drag.id);
  if(g&&!drag.moved&&g.type==="IN"){g.val^=1;g.out=g.val;}      // click (not drag) toggles input
  drag=null;changed();
});
window.addEventListener("keydown",e=>{
  if(e.key==="Escape"){pending=null;render();}
  if((e.key==="Delete"||e.key==="Backspace")&&selected&&!/INPUT|SELECT/.test(document.activeElement.tagName)){deleteGate(selected);changed();}
  if(e.key===" "&&document.activeElement===document.body){e.preventDefault();setRunning(!running);}
});

/* ---------- stats, inspector, timing ---------- */
function setT(id,v){const e=$(id);v=String(v);if(e.textContent!==v){e.textContent=v;e.classList.remove("bump");void e.offsetWidth;e.classList.add("bump");}}
function updateUI(){
  const wm=wireMap(); let hi=0; for(const w of wires){const a=gates.get(w.from);if(a&&a.out)hi++;}
  setT("sGates",gates.size);setT("sWires",wires.length);setT("sHigh",hi);setT("sAct",activity);
  const pc=wires.length?Math.round(hi/wires.length*100):0;
  $("barHigh").style.width=pc+"%";$("barTxt").textContent=pc+"% of wires HIGH";
  const cnt={};for(const g of gates.values())cnt[g.type]=(cnt[g.type]||0)+1;
  const ch=Object.entries(cnt).map(([k,v])=>`<span>${k} ×${v}</span>`).join("");
  if($("chips").dataset.k!==ch){$("chips").innerHTML=ch;$("chips").dataset.k=ch;}
  const g=gates.get(selected);
  $("ins").hidden=!g;$("insEmpty").hidden=!!g;
  if(g){
    const inp=inputsOf(g,wm),on=g.type==="LED"?inp[0]:g.out;
    if(document.activeElement!==$("insName")&&$("insName").value!==g.name)$("insName").value=g.name;
    $("insType").textContent=g.type;
    const o=$("insOut");o.textContent=on;o.className="badge"+(on?" hi":"");
    $("insIn").textContent=TYPES[g.type].n?inp.join("  "):"—";
    $("insToggle").hidden=g.type!=="IN";
    let t="";
    if(["AND","OR","XOR","NOT"].includes(g.type)){
      const rows=TYPES[g.type].n===2?[[0,0],[0,1],[1,0],[1,1]]:[[0],[1]];
      t=`<tr><th>A</th>${rows[0].length===2?"<th>B</th>":""}<th>Q</th></tr>`+rows.map(r=>`<tr class="${r.join()===inp.join()?"on":""}"><td>${r.join("</td><td>")}</td><td>${evaluateGate({type:g.type},r,0)}</td></tr>`).join("");
    }
    $("tt").innerHTML=t;
  }
  $("tinfo").textContent=`tick ${tick} · last ${HN} ticks`;
  drawTiming();
}
function drawTiming(){
  const tm=$("timing"),nr=Math.min(6,[...gates.values()].filter(g=>hist.has(g.id)).length);
  const hh=tm.classList.contains("collapsed")?36:36+Math.max(nr,2)*26+10;
  if(tm.style.height!==hh+"px")tm.style.height=hh+"px";
  if(tm.classList.contains("collapsed")) return;
  const cv=$("tcv"),r=cv.getBoundingClientRect(); if(r.width<10||r.height<10) return;
  const dpr=window.devicePixelRatio||1,W=r.width,H=r.height;
  if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(H*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);}
  const c=cv.getContext("2d");c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
  const rows=[...gates.values()].filter(g=>hist.has(g.id)).sort((a,b)=>a.y-b.y||a.x-b.x).slice(0,6);
  c.font="12px ui-monospace,Menlo,Consolas,monospace";c.textBaseline="middle";
  if(!rows.length){c.fillStyle="#7d8bab";c.textAlign="center";c.fillText("Press Step or Play to record Input, Clock and LED signals",W/2,H/2);return;}
  const L=78,R=14,top=6,rh=Math.min(34,(H-top-6)/rows.length),dx=(W-L-R)/(HN-1);
  c.strokeStyle="#1f2a40";c.lineWidth=1;
  for(let i=0;i<HN;i+=8){const x=L+i*dx;c.beginPath();c.moveTo(x,top);c.lineTo(x,top+rh*rows.length);c.stroke();}
  rows.forEach((g,k)=>{
    const a=hist.get(g.id),y0=top+k*rh,yH=y0+6,yL=y0+rh-6,xs=i=>L+(HN-a.length+i)*dx,ys=v=>v?yH:yL;
    if(k%2===0){c.fillStyle="#ffffff06";c.fillRect(0,y0,W,rh);}
    c.textAlign="left";c.fillStyle="#7d8bab";c.fillText(g.name,10,y0+rh/2);
    const cur=a[a.length-1];c.fillStyle=cur?"#ffb938":"#41567d";c.fillText(cur,L-18,y0+rh/2);
    c.beginPath();c.moveTo(xs(0),ys(a[0]));
    for(let i=1;i<a.length;i++){c.lineTo(xs(i),ys(a[i-1]));c.lineTo(xs(i),ys(a[i]));}
    c.lineTo(xs(a.length-1)+dx*.5,ys(cur));
    c.strokeStyle="#ffb938";c.lineWidth=2;c.lineJoin="round";c.shadowColor="#ffb938";c.shadowBlur=6;c.stroke();c.shadowBlur=0;
  });
  c.setLineDash([4,4]);c.strokeStyle="#5ad1c4";c.beginPath();c.moveTo(W-R+2,top);c.lineTo(W-R+2,top+rh*rows.length);c.stroke();c.setLineDash([]);
}
$("insName").oninput=e=>{const g=gates.get(selected);if(g){g.name=e.target.value.slice(0,8)||g.type;save();render();}};
$("insToggle").onclick=()=>{const g=gates.get(selected);if(g&&g.type==="IN"){g.val^=1;g.out=g.val;changed();}};
$("ttoggle").onclick=()=>{const t=$("timing"),c=t.classList.toggle("collapsed");$("ttoggle").textContent=c?"▴":"▾";drawTiming();setTimeout(drawTiming,380);};
window.addEventListener("resize",drawTiming);

/* ---------- boot ---------- */
try{const s=localStorage.getItem(KEY); if(s) load(s); else PRESETS.half();}catch(e){gates=new Map();wires=[];PRESETS.half();}
render();
})();
