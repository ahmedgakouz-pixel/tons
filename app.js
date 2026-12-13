'use strict';
/* Mes tons: Ahmed's own tone trainer, with the live microphone that claude.ai pages cannot have.
   The judging is engine.js, taken unchanged from « Paires de tons ». Everything stays on the phone (localStorage). */
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const SR=8000;

/* ---------- saved state ---------- */
const SK='mestons-v1';
let ST={cal:null,calHist:[],best:{},hist:{},days:{},delay:'3',seen:[],carte:{},cw:{},sons:{},phr:[],bilans:[]};
try{Object.assign(ST,JSON.parse(localStorage.getItem(SK)||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem(SK,JSON.stringify(ST))}catch(e){}};
function rec(mode,k,ok){const d=ST.days[today()]||(ST.days[today()]={});const m=d[mode]||(d[mode]={});const c=m[k]||(m[k]=[0,0]);c[0]+=ok?1:0;c[1]++;save();
  /* the series page (Oreille, Production, Suivi, jalons) reads the same journal: measured first tries go to pchk, single tones to t1 */
  const pm={mots:'pchk',carte:'pchk',seuls:'t1'}[mode];if(pm)ptRec(pm,k,ok)}
const PTK='tons-v1',PVK='tons-voix';
const ptGet=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};
const ptSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
function ptRec(mode,k,ok){const S=ptGet(PTK)||{days:{},checkins:{}};S.days=S.days||{};const id=today(),d=S.days[id]||(S.days[id]={perc:{},prod:{}});d[mode]=d[mode]||{};const c=d[mode][k]||(d[mode][k]=[0,0]);c[0]+=ok?1:0;c[1]++;d.updated=Date.now();ptSet(PTK,S)}
/* one calibration for both: the most recent of Mes tons' and the series page's */
function curCal(){const V=ptGet(PVK),a=ST.cal,b=V&&V.cur;if(!a)return b||null;if(!b)return a;return(b.date||'')>(a.date||'')?b:a}
function shareCal(c){const V=ptGet(PVK)||{best:{},hist:[]};V.cur=c;V.hist=(V.hist||[]).concat([c]).slice(-20);V.updated=Date.now();ptSet(PVK,V)}
const scale=()=>{const c=curCal();return c?vxScale(c):null};
/* the speaker's pitch range for the tracker: from 1.5 times below the bottom of the glides to 2 semitones above their top (+ margins) */
const hzS=s=>100*Math.pow(2,s/12);
const rangeOf=()=>{const c=curCal();if(!c||c.lo==null||c.hi==null)return null;return{lo:Math.max(55,hzS(Math.min(c.lo,c.slo??c.lo))/1.5),hi:Math.min(500,hzS(Math.max(c.hi,c.shi??c.hi)+2))}};

/* ---------- sound out ---------- */
let AC=null;
function ac(){if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();return AC}
const PK={};
function pack(name){if(!PK[name])PK[name]=fetch('audio/'+name).then(r=>{if(!r.ok)throw new Error(name);return name.endsWith('.json')?r.json():r.arrayBuffer()}).catch(e=>{delete PK[name];throw e});return PK[name]}
const DEC=new Map();
async function decode(id,buf,off,len){if(DEC.has(id))return DEC.get(id);const a=ac();
  const ab=await new Promise((res,rej)=>{const p=a.decodeAudioData(buf.slice(off,off+len),res,rej);if(p&&p.catch)p.catch(rej)});DEC.set(id,ab);return ab}
let playing=null;
function playAB(ab){return new Promise(res=>{const a=ac();if(playing){try{playing.stop()}catch(e){}}const n=a.createBufferSource();n.buffer=ab;n.connect(a.destination);playing=n;n.onended=()=>{if(playing===n)playing=null;res()};n.start()})}
async function sylAB(s,t,v){const[ix,b]=await Promise.all([pack('syl.json'),pack('syl'+v+'.mp3')]);const o=ix.off['v'+v][s+t];return o?decode('s'+v+s+t,b,o[0],o[1]):null}
async function wordAB(h){const[ix,b]=await Promise.all([pack('mots.json'),pack('mots.mp3')]);const o=ix.off[h];return o?decode('w'+h,b,o[0],o[1]):null}
async function to8k(ab){const n=Math.max(1,Math.ceil(ab.duration*SR));
  try{const oc=new OfflineAudioContext(1,n,SR),s=oc.createBufferSource();s.buffer=ab;s.connect(oc.destination);s.start();return(await oc.startRendering()).getChannelData(0)}
  catch(e){const y=ab.getChannelData(0),r=ab.sampleRate/SR,x=new Float32Array(n);for(let i=0;i<n;i++){let s=0,c=0;for(let j=Math.floor(i*r);j<Math.floor((i+1)*r)&&j<y.length;j++){s+=y[j];c++}x[i]=c?s/c:0}return x}}

/* ---------- microphone ---------- */
let MS=null;
async function micOpen(){if(MS)return MS;
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
  const a=ac(),src=a.createMediaStreamSource(stream),sink=a.createGain();sink.gain.value=0;sink.connect(a.destination);let node;
  const ms={stream,src,sink,sr:a.sampleRate,cb:null};const on=d=>{if(ms.cb)ms.cb(d)};
  try{const code="class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('cap',C)";
    await a.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'application/javascript'})));node=new AudioWorkletNode(a,'cap');node.port.onmessage=e=>on(e.data)}
  catch(e){node=a.createScriptProcessor(2048,1,1);node.onaudioprocess=e=>on(e.inputBuffer.getChannelData(0).slice(0))}
  src.connect(node);node.connect(sink);ms.node=node;MS=ms;return ms}
function micClose(){if(!MS)return;try{MS.cb=null;MS.src.disconnect();MS.node.disconnect();MS.stream.getTracks().forEach(t=>t.stop())}catch(e){}MS=null}
document.addEventListener('visibilitychange',()=>{if(document.hidden){mirStop();micClose()}});
/* box-filter down to 8 kHz, as the engine expects */
function mkDown(sr){const r=sr/SR;let acc=0,cnt=0,pos=0,next=r;return ch=>{const out=[];for(let i=0;i<ch.length;i++){acc+=ch[i];cnt++;pos++;if(pos>=next){out.push(acc/cnt);acc=0;cnt=0;next+=r}}return out}}
/* one YIN frame (the same as the engine's), for the live curve */
function yinAt(X,i){const W=320,tmin=16,tmax=115;let cum=0,prev=1;const d=new Float32Array(tmax+2);d[0]=1;
  for(let t=1;t<=tmax+1;t++){let s=0;for(let j=0;j<W;j++){const v=X[i+j]-X[i+j+t];s+=v*v}cum+=s;d[t]=cum?s*t/cum:1}
  for(let t=tmin;t<=tmax;t++){if(d[t]<0.15){while(t+1<=tmax&&d[t+1]<d[t])t++;return SR/t}}
  let b=1,bt=-1;for(let t=tmin;t<=tmax;t++)if(d[t]<b){b=d[t];bt=t}return b<0.3?SR/bt:0}
/* Listen until a voice has come and gone (or until stop()). Returns the 8 kHz clip with some silence around it, or null. */
async function to16k(raw,sr){const n=Math.max(1,Math.round(raw.length*16000/sr));if(Math.abs(sr-16000)<1)return Float32Array.from(raw);
  try{const oc=new OfflineAudioContext(1,n,16000),b=oc.createBuffer(1,raw.length,sr);b.getChannelData(0).set(raw);const s=oc.createBufferSource();s.buffer=b;s.connect(oc.destination);s.start();return(await oc.startRendering()).getChannelData(0).slice(0)}
  catch(e){const r=sr/16000,x=new Float32Array(n);for(let i=0;i<n;i++){const p=i*r,j=Math.floor(p),f=p-j;x[i]=(raw[j]||0)*(1-f)+(raw[j+1]||0)*f}return x}}
function capture(o){o=Object.assign({maxWait:5,maxDur:3,manual:false,onPitch:null,keep16:false,quiet:60},o);let stopFn=()=>{};
  const p=(async()=>{const m=await micOpen();const dn=mkDown(m.sr),X=[],R=[],W=320,H=80;let nf=0,fr=0,floor=null,peak=-120,st=-1,last=-1,quiet=0,done=false;const E0=[];
    return await new Promise(res=>{
      const fin=async()=>{if(done)return;done=true;m.cb=null;if(st<0&&!o.manual){res(null);return}
        const a=Math.max(0,(o.manual?0:st-35)*H),b=Math.min(X.length,o.manual?X.length:(last+45)*H+W),out=Float32Array.from(X.slice(a,b));
        if(!o.manual){let pk=0,cl=0;for(const v of out){const q=Math.abs(v);if(q>pk)pk=q;if(q>0.97)cl++}out.q=cl>out.length*0.003?'sat':pk<0.02?'faible':null}
        if(o.keep16){let tot=0;for(const c of R)tot+=c.length;const raw=new Float32Array(tot);let p=0;for(const c of R){raw.set(c,p);p+=c.length}
          const k=m.sr/SR;try{out.x16=await to16k(raw.subarray(Math.floor(a*k),Math.min(raw.length,Math.ceil(b*k))),m.sr)}catch(e){}}
        res(out)};
      stopFn=fin;
      m.cb=d=>{if(done)return;if(o.keep16)R.push(d);for(const v of dn(d))X.push(v);
        while(X.length-nf>=W+120){const i=nf;let e=0;for(let j=0;j<W;j++)e+=X[i+j]*X[i+j];const E=10*Math.log10(e/W+1e-10);fr++;nf+=H;
          if(fr<=20){E0.push(E);floor=Math.min(-42,[...E0].sort((u,v)=>u-v)[Math.floor(E0.length*0.3)]);continue}/* if he speaks at once, the floor must not climb onto his voice */
          peak=Math.max(peak,E);const loud=E>Math.max(floor+14,-58);
          if(loud){if(st<0)st=fr;last=fr;quiet=0}else if(st>=0)quiet++;
          if(o.onPitch&&E>Math.max(floor+10,peak-35)){const f=yinAt(X,i);if(f)o.onPitch((fr*H)/SR,f)}
          if(o.manual){if(fr*H/SR>o.maxDur)fin();continue}
          if(st<0&&fr*H/SR>o.maxWait){fin();return}
          if(st>=0&&(quiet>=o.quiet||(fr-st)*H/SR>o.maxDur)){fin();return}}}})})();
  return{done:p,stop:()=>stopFn()}}

/* ---------- live drawing ---------- */
const LV=f=>{const sc=scale();const s=vSt(f);return sc?1+4*(s-sc.lo)/((sc.hi-sc.lo)||1):1+4*(s-vSt(90))/(vSt(330)-vSt(90))};
function Live(cv,dur){const ctx=cv.getContext('2d');let pts=[],t0=null,span=dur||2.5;
  const css=v=>{const e=document.getElementById('cprobe')||Object.assign(document.body.appendChild(document.createElement('i')),{id:'cprobe',hidden:true});e.style.color=`var(${v})`;return getComputedStyle(e).color};/* light-dark() must be resolved by the browser */
  function size(){const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;cv.width=Math.max(10,r.width*d);cv.height=Math.max(10,r.height*d);ctx.setTransform(d,0,0,d,0,0)}
  function draw(){const r=cv.getBoundingClientRect(),W=r.width,H=r.height,Y=v=>H-8-(Math.max(0.5,Math.min(6.5,v))-0.5)*(H-16)/6;ctx.clearRect(0,0,W,H);ctx.font='11px system-ui';
    ctx.lineWidth=1;for(let v=1;v<=5;v++){ctx.strokeStyle=css('--line');ctx.beginPath();ctx.moveTo(22,Y(v));ctx.lineTo(W-6,Y(v));ctx.stroke();ctx.fillStyle=css('--mut');ctx.fillText(v,6,Y(v)+4)}
    const tEnd=pts.length?pts[pts.length-1][0]:0,tS=Math.max(0,tEnd-span),X=t=>22+(t-tS)/span*(W-30);
    ctx.strokeStyle=css('--t4');ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();let pv=null;
    for(const p of pts){if(p[0]<tS)continue;if(pv&&p[0]-pv[0]<0.06)ctx.lineTo(X(p[0]),Y(p[1]));else ctx.moveTo(X(p[0]),Y(p[1]));pv=p}ctx.stroke()}
  return{reset(){size();pts=[];draw()},add(t,f){pts.push([t,LV(f)]);if(pts.length>2000)pts.shift();draw()}}}

/* ---------- drawings of a result ---------- */
function svg1(curve,t,best){const W=300,H=120,pad=22,X=v=>pad+v*(W-2*pad),Y=v=>H-10-(Math.max(0.5,Math.min(7,v))-0.5)*(H-20)/6.5;let g='';
  for(let v=1;v<=5;v++)g+=`<line x1="${pad}" x2="${W-pad}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="4" y="${Y(v)+4}" font-size="10" fill="var(--mut)">${v}</text>`;
  const ex={1:[5,5],2:[3,5],3:[2,1,1,4],4:[5,1]}[t];g+=`<polyline points="${ex.map((v,i)=>`${X(0.06+0.88*i/(ex.length-1))},${Y(v)}`).join(' ')}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="4 4" opacity=".6"/>`;
  const line=c=>{let d='',prev=-1;for(const p of c){d+=(prev<0||p[0]-prev>0.08?'M':'L')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)+' ';prev=p[0]}return d};
  if(best&&best.length)g+=`<path d="${line(best)}" fill="none" stroke="var(--t2)" stroke-width="2" opacity=".85" stroke-linecap="round"/>`;
  return`<svg viewBox="0 0 ${W} ${H}" class="vsvg" role="img" aria-label="Ta courbe pour le ton ${t}">${g}<path d="${line(curve)}" fill="none" stroke="var(--t4)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
function svg2(r,nat){const W=300,H=110,pad=22,X=t=>pad+t*(W-2*pad),Y=v=>H-12-(v-1)*(H-24)/4;let g='';
  for(let v=1;v<=5;v++)g+=`<line x1="${pad}" x2="${W-pad}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-width="1"/><text x="4" y="${Y(v)+4}" font-size="10" fill="var(--mut)">${v}</text>`;
  const[[fa],[fb]]=shape(r.k),seg=(arr,x0,x1)=>arr.map((v,i)=>`${X(x0+(x1-x0)*i/Math.max(1,arr.length-1))},${Y(v)}`).join(' ');
  g+=`<polyline points="${seg(fa,0.04,0.46)}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="4 4" opacity=".6"/>`;
  if(r.k[1]!=='0')g+=`<polyline points="${seg(fb,0.54,0.96)}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="4 4" opacity=".6"/>`;
  if(nat&&nat.length)g+=`<polyline points="${nat.map(p=>`${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="var(--t2)" stroke-width="2" opacity=".75"/>`;
  g+=`<line x1="${X(r.cut)}" x2="${X(r.cut)}" y1="8" y2="${H-8}" stroke="var(--line)" stroke-dasharray="2 3"/>`;
  let path='',prev=-1;for(const p of r.curve){path+=(prev<0||p[0]-prev>0.08?'M':'L')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)+' ';prev=p[0]}
  return`<svg viewBox="0 0 ${W} ${H}" class="vsvg" role="img" aria-label="Ta courbe pour ${esc(r.h)}">${g}<path d="${path}" fill="none" stroke="var(--t4)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`}

/* ---------- analysis of a clip (same rules as « Paires de tons ») ---------- */
function loudest(T){let S=vxSegs(T,0.35);if(!S.length)S=vxSegs(T,0.2);if(!S.length)return null;vxClean(T,S);
  const nv=z=>{let v=0;for(let f=z[0];f<=z[1];f++)if(T.F[f])v++;return v};return S.reduce((a,b)=>nv(b)>nv(a)?b:a)}
function judgeSyl(x,t){const sc=scale();if(!sc)return{err:'cal'};if(x&&x.q)return{err:x.q};const T=vxTrack(x,SR,rangeOf()),z=loudest(T);if(!z)return{err:'vide'};
  const lv=st=>Math.max(-1,Math.min(8,1+4*(st-sc.lo)/((sc.hi-sc.lo)||1))),P=vVoiced(T,z[0],z[1]),M=vxFeat1(P,lv);let j=vxRobust(M=>vxJudge1(t,M),M);
  j=vxOct(j,t,M);
  /* a low 3rd often turns creaky in its trough (the advice given to learners, and what natives do): the voice goes on but its pitch
     cannot be measured there. Then the 3rd is judged on what can be measured: where it starts and how high it comes back. */
  if(P.length>1&&t===3&&M){let hole=0;for(let f=P[0].f;f<=P[P.length-1].f;f++)if(!T.F[f]&&T.E[f]>=z.m-28)hole++;
    if(hole>0.25*(P[P.length-1].f-P[0].f+1)){const c=v=>f1(Math.min(v,7));
      j=vxRobust(M=>M.e>5?{ok:false,msg:`remonte jusqu'à ${c(M.e)} après la voix grinçante : trop haut, le ton 3 remonte à peine (vers 4), sinon il ressemble à un ton 2`}
        :M.s>4.1?{ok:false,msg:`démarre à ${c(M.s)} : trop haut, le ton 3 part du milieu (2 à 3) avant de descendre`}
        :{ok:true,msg:`part de ${c(M.s)} et descend jusque dans la voix grinçante (le bas grince : c'est normal, il n'est juste pas mesurable)`},M)}}
  if(P.length&&(t===3||t===4)){let eb=z[1];while(eb>z[0]&&T.E[eb]<z.m-28)eb--;const a=P[0].f,b=P[P.length-1].f;if(eb-b>0.25*(eb-a)){
    if(t===4&&j.ok===false&&/^chute de/.test(j.msg))j={ok:true,msg:`part de ${f1(Math.min(M.s,7))}, puis ta voix devient grinçante en tombant : la chute continue là où elle n'est plus mesurable`};
    else j.msg+=' · la fin, en voix grinçante, n\'est pas mesurable : c\'est normal en bas de la voix'}}
  return{j,curve:P.map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),lv(o.s)])}}
function judgeWord(x,w){const sc=scale();if(!sc)return{err:'cal'};if(x&&x.q)return{err:x.q};const T=vxTrack(x,SR,rangeOf()),z=loudest(T);if(!z)return{err:'vide'};return{row:vxRow(T,z,w,vxLv(sc))}}
const NAT={};
async function natCurve(h){if(h in NAT)return NAT[h];NAT[h]=null;try{const ab=await wordAB(h);if(!ab)return null;const x=await to8k(ab),T=vxTrack(x,SR),S=vxSegs(T,0.3);if(!S.length)return null;
  const z=[S[0][0],S[S.length-1][1]],lo=vSt(186),hi=vSt(394);NAT[h]=vVoiced(T,z[0],z[1]).map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),Math.max(0.5,Math.min(5.5,1+4*(o.s-lo)/(hi-lo)))])}catch(e){}return NAT[h]}
const vibe=ms=>{try{navigator.vibrate&&navigator.vibrate(ms)}catch(e){}};
const errMsg=e=>e==='sat'?'Enregistrement saturé (trop fort ou trop près) : éloigne un peu le téléphone et recommence. Je ne juge pas un son abîmé.':e==='faible'?'Enregistrement trop faible : rapproche le téléphone et recommence. Je ne juge pas un son trop faible.':e==='cal'?'Fais d\'abord l\'étalonnage (onglet Étalonnage).':e==='mic'?'Micro refusé : autorise le micro pour cette appli dans les réglages du navigateur.':'Je n\'ai pas entendu de voix. Parle un peu plus près du téléphone et réessaie.';

/* ---------- tabs ---------- */
const TITLES={pt:'Mes tons',home:'Mes tons',seuls:'Tons seuls',mots:'Mots',carte:'Carte des tons',sons:'Consonnes et voyelles',phrases:'Mes phrases',voix:'Ta voix',bilan:'Bilan rapide',miroir:'Miroir',cal:'Étalonnage',suivi:'Mes données'};
const ON={};let CUR='home';
const PTT={ecoute:'Oreille',prod:'Production',suivi:'Suivi',plan:'Plan'};
function show(id){const[sec,tab]=id.split(':');CUR=id;document.querySelectorAll('main>section').forEach(s=>s.hidden=s.id!==sec);$('back').hidden=sec==='home';
  $('htitle').textContent=sec==='pt'?PTT[tab]:TITLES[sec]||'Mes tons';document.body.classList.toggle('inpt',sec==='pt');
  document.querySelectorAll('#bnav button').forEach(b=>b.toggleAttribute('aria-current',b.dataset.go===id||(b.dataset.go==='home'&&sec!=='pt'&&false)));
  if(sec==='home')$('bnav').querySelector('[data-go="home"]').setAttribute('aria-current','page');else document.querySelectorAll('#bnav button[aria-current]').forEach(b=>{if(b.dataset.go===id)b.setAttribute('aria-current','page')});
  const f=$('ptf');if(sec==='pt'){const want='pt.html?embed#'+tab;if(!f.src.includes('pt.html'))f.src=want;else if(f.contentWindow)f.contentWindow.location.hash=tab}
  else if(f.src&&f.src.includes('pt.html'))f.src='about:blank';/* the series page saves as it goes; reloading it each time keeps both pages on the same data */
  if(sec!=='miroir')mirStop();window.speechSynthesis&&speechSynthesis.cancel();if(ON[sec])ON[sec]();window.scrollTo(0,0)}
function go(id){if(id===CUR)return;history.pushState({id},'');show(id)}
window.addEventListener('popstate',e=>show((e.state&&e.state.id)||'home'));
$('back').onclick=()=>history.length>1&&history.state?history.back():show('home');
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
ON.suivi=()=>{renderStats();sigCount();vxStatus()};ON.cal=()=>renderCal();ON.home=()=>renderHome();
const calWarn=()=>{$('calwarn').hidden=!!curCal()};

/* ---------- Tons seuls ---------- */
const T1={x:null,tries:{},busy:false};
const valid=t=>{const a=ST.hist[t]||[];return a.length>=3&&a.slice(-3).every(Boolean)};
const runOf=t=>{let r=0;const a=ST.hist[t]||[];for(let i=a.length-1;i>=0&&a[i];i--)r++;return r};
async function sylPick(){const ix=await pack('syl.json');let x;do{x=ix.syl[Math.floor(Math.random()*ix.syl.length)]}while(T1.x&&x.s===T1.x.s&&ix.syl.length>1);T1.x=x;T1.tries={};renderTones()}
function bestHTML(t){const b=ST.best[t];return b?`<p class="small">Trait fin orange : ton dernier essai réussi (${new Date(b.d+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'})}). Pointillés : la forme attendue.</p>${svg1([],t,b.c)}`:''}
function renderTones(){const x=T1.x;if(!x)return;$('sylname').textContent='Syllabe : '+x.s;
  $('tones').innerHTML=[1,2,3,4].map(t=>`<div class="tone" id="tr${t}"><div><b>Ton ${t}</b> · <span style="font-size:26px">${esc(x.h[t-1])}</span> ${esc(x.p[t-1])} · <span class="small">${valid(t)?'✓ validé':Math.min(runOf(t),3)+' / 3 de suite'}</span></div>
    <div class="row" style="margin-top:6px"><button class="btn" data-play="${t}">Écouter</button><button class="btn rec" data-rec="${t}">🎙 ${T1.tries[t]?'Réessayer':'Parler'}</button></div>
    <canvas class="live" hidden></canvas><div class="status"></div><div class="res">${bestHTML(t)}</div></div>`).join('')}
$('tones').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||T1.busy)return;const x=T1.x;
  if(b.dataset.play){const t=b.dataset.play;try{const ab=await sylAB(x.s,t,Math.random()<0.5?1:2);if(ab)await playAB(ab)}catch(err){}return}
  if(!b.dataset.rec)return;const t=+b.dataset.rec,row=$('tr'+t),cv=row.querySelector('canvas'),st=row.querySelector('.status'),res=row.querySelector('.res');
  if(!scale()){st.textContent=errMsg('cal');return}
  T1.busy=true;row.querySelectorAll('button').forEach(z=>z.disabled=true);cv.hidden=false;const L=Live(cv,1.6);L.reset();st.textContent='Parle…';
  let clip=null;try{const c=capture({maxWait:5,maxDur:2.5,keep16:true,onPitch:(tt,f)=>L.add(tt,f)});clip=await c.done}catch(err){st.textContent=errMsg('mic');T1.busy=false;row.querySelectorAll('button').forEach(z=>z.disabled=false);return}
  T1.busy=false;
  const r=clip?judgeSyl(clip,t):{err:'vide'};
  if(r.err){st.textContent=errMsg(r.err);row.querySelectorAll('button').forEach(z=>z.disabled=false);return}
  const first=!T1.tries[t];T1.tries[t]=(T1.tries[t]||0)+1;const prev=ST.best[t];
  if(first&&r.j.ok!==null){(ST.hist[t]=ST.hist[t]||[]).push(r.j.ok);ST.hist[t]=ST.hist[t].slice(-30);rec('seuls',String(t),r.j.ok)}
  if(r.j.ok){const s=Math.max(1,Math.floor(r.curve.length/40));ST.best[t]={c:r.curve.filter((_,i)=>i%s===0).map(([a,b])=>[+a.toFixed(3),+b.toFixed(2)]),d:today()}}save();
  renderTones();const row2=$('tr'+t);
  row2.querySelector('.res').innerHTML=`<div class="verdict ${r.j.ok===null?'':r.j.ok?'ok':'ko'}">${r.j.ok===null?(r.j.edge?'≈':'?'):r.j.ok?'✓':'✗'} <span class="small">${esc(r.j.msg)}${first?'':' · nouvel essai, il ne compte pas'}</span></div>${svg1(r.curve,t,prev&&prev.c)}${prev?'<p class="small">Trait épais : cet essai. Trait fin orange : ton essai réussi précédent.</p>':''}<div class="snd"></div>${sigBtn('tons seuls',x.p[t-1],clip)}`;
  soundsInto(row2.querySelector('.snd'),clip,[[x.s,t]],[x.h[t-1]])});
$('sylnew').onclick=()=>sylPick();

/* ---------- Mots ---------- */
let WL=[],MW=null,MT=0,MBUSY=false;
function wPick(){const st={},from=new Date(Date.now()-14*864e5);for(const id in ST.days){if(new Date(id+'T12:00')<from)continue;const m=ST.days[id].mots||{};for(const k in m){const c=st[k]||(st[k]=[0,0]);c[0]+=m[k][0];c[1]+=m[k][1]}}
  const keys=[...new Set(WL.map(w=>w.k))],acc=k=>{const s=st[k]||[0,0];return(s[0]+2)/(s[1]+4)},wt=keys.map(k=>0.6+3*(1-acc(k)));
  let r=Math.random()*wt.reduce((a,b)=>a+b,0),k=keys[0];for(let i=0;i<keys.length;i++){r-=wt[i];if(r<=0){k=keys[i];break}}
  const L=WL.filter(w=>w.k===k),fresh=L.filter(w=>!ST.seen.includes(w.h)),w=(fresh.length?fresh:L)[Math.floor(Math.random()*(fresh.length?fresh:L).length)];
  ST.seen.push(w.h);ST.seen=ST.seen.slice(-20);save();return w}
function wShow(){$('mh').textContent=MW?MW.h:'？';$('mpy').textContent=MW?MW.py:' ';$('mgl').textContent=MW?MW.gl:' '}
async function wNext(){if(MBUSY)return;if(!WL.length)WL=await pack('mots_list.json');MW=wPick();MT=0;$('mres').innerHTML='';$('mstat').textContent='';$('mlive').hidden=true;$('mgo').textContent='▶ Écouter et répondre';wShow()}
$('mnext').onclick=()=>wNext();
$('delay').value=ST.delay||'3';$('delay').onchange=()=>{ST.delay=$('delay').value;save()};
$('mgo').onclick=async()=>{if(MBUSY)return;if(!MW)await wNext();if(!scale()){$('mstat').textContent=errMsg('cal');return}
  MBUSY=true;$('mgo').disabled=$('mnext').disabled=true;const w=MW;
  try{const ab=await wordAB(w.h);if(ab)await playAB(ab)}catch(e){}
  let n=+$('delay').value;$('mcount').hidden=n===0;while(n>0){$('mcount').textContent=n;await new Promise(r=>setTimeout(r,1000));n--}
  $('mcount').hidden=true;vibe(120);$('mstat').textContent='Parle !';const cv=$('mlive');cv.hidden=false;const L=Live(cv,2.5);L.reset();
  let clip=null;try{clip=await capture({maxWait:4,maxDur:3,keep16:true,onPitch:(t,f)=>L.add(t,f)}).done}catch(e){$('mstat').textContent=errMsg('mic');MBUSY=false;$('mgo').disabled=$('mnext').disabled=false;return}
  MBUSY=false;$('mgo').disabled=$('mnext').disabled=false;
  const r=clip?judgeWord(clip,w):{err:'vide'};if(r.err){$('mstat').textContent=errMsg(r.err);return}
  const first=!MT;MT++;const row=r.row;if(first&&row.ok!==null)rec('mots',w.k,row.ok);
  $('mstat').textContent='';$('mgo').textContent='↻ Réessayer';
  const html=nat=>`<div class="card"><div class="verdict ${row.ok===null?'':row.ok?'ok':'ko'}">${row.ok===null?(row.j1.edge||row.j2.edge?'≈ à la limite':'?'):row.ok?'✓ juste':'✗ à revoir'}${first?'':' · nouvel essai, il ne compte pas'}</div>
    <div class="small">1re syllabe : ${esc(row.j1.msg)}${w.k[1]!=='0'?` · 2e : ${esc(row.j2.msg)}`:''}</div>${svg2(row,nat)}<p class="small">Trait épais : ta voix. Pointillés : la forme attendue. Trait fin orange : le modèle natif.</p><div class="snd"></div>${sigBtn('mots',w.h+' '+w.py,clip)}</div>`;
  $('mres').innerHTML=html(null);soundsInto($('mres').querySelector('.snd'),clip,ASR.parse(w.py),[...w.h]);const nat=await natCurve(w.h);
  if(MW===w&&nat){const sv=$('mres').querySelector('svg');if(sv)sv.outerHTML=svg2(row,nat)}};

/* ---------- Miroir ---------- */
let MIR=null;
function mirStop(){if(MIR){MIR.stop();MIR=null}$('mirgo').textContent='🎙 Démarrer'}
$('mirgo').onclick=async()=>{if(MIR){mirStop();return}const L=Live($('mirc'),4);L.reset();$('mirgo').textContent='■ Arrêter';$('mirstat').textContent=scale()?'':'Sans étalonnage, l\'échelle est approximative.';
  const c=capture({manual:true,maxDur:600,onPitch:(t,f)=>L.add(t,f)});MIR=c;c.done.catch(()=>{$('mirstat').textContent=errMsg('mic');mirStop()})};

/* ---------- Étalonnage ---------- */
const STEPS=[{id:'gl',t:'1. Glissades : 3 à 5, du plus grave au plus aigu, une seconde de silence entre chacune. Puis « Terminé ».'},
  {id:'1',t:'2. Dis 妈 (mā), le ton 1, normalement.'},{id:'2',t:'3. Dis 麻 (má).'},{id:'3',t:'4. Dis 马 (mǎ).'},{id:'4',t:'5. Dis 骂 (mà).'}];
let CAL=null;
const hz=s=>Math.round(100*Math.pow(2,s/12));
function renderCal(){calWarn();const c=curCal();$('calnow').innerHTML=c?`Étalonné le ${new Date(c.date+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'})} : 5 = ton 妈, <b>${hz(c.t1)} Hz</b> · bas de ta voix ≈ <b>${hz(vxScale(c).lo)} Hz</b> · glissades de ${hz(c.lo)} à ${hz(c.hi)} Hz (${Math.round(c.hi-c.lo)} demi-tons).`:'Pas encore étalonné.'}
$('calgo').onclick=async()=>{if(CAL)return;CAL={i:0,clips:{}};$('calgo').disabled=true;
  for(;CAL.i<STEPS.length;CAL.i++){const s=STEPS[CAL.i];$('calstep').textContent=s.t;const L=Live($('calc'),s.id==='gl'?6:1.6);L.reset();$('calstat').textContent='Je t\'écoute…';
    let c;try{c=capture(s.id==='gl'?{manual:true,maxDur:25,onPitch:(t,f)=>L.add(t,f)}:{maxWait:6,maxDur:2.5,onPitch:(t,f)=>L.add(t,f)})}catch(e){}
    if(s.id==='gl'){$('calstop').hidden=false;$('calstop').onclick=()=>c.stop()}
    let x=null;try{x=await c.done}catch(e){$('calstat').textContent=errMsg('mic');break}$('calstop').hidden=true;
    if(!x){$('calstat').textContent='Je n\'ai rien entendu, on recommence cette étape.';CAL.i--;await new Promise(r=>setTimeout(r,1200));continue}
    CAL.clips[s.id]=x;$('calstat').textContent='✓';await new Promise(r=>setTimeout(r,500))}
  const r=CAL.i>=STEPS.length?calCompute(CAL.clips):null;CAL=null;$('calgo').disabled=false;$('calstep').textContent=' ';
  if(!r){$('calstat').textContent='Étalonnage incomplet : recommence.';return}
  if(r.err){$('calstat').textContent=r.err;return}
  ST.cal=r;ST.calHist=(ST.calHist||[]).concat([r]).slice(-20);save();shareCal(r);renderCal();$('calstat').textContent='Étalonnage enregistré.';calWarn()};
function calCompute(cl){const pts=x=>{const T=vxTrack(x,SR),S=vxClean(T,vxSegs(T,0.3));return{T,S}};
  const g=pts(cl.gl),dur=z=>(z[1]-z[0]+1)*g.T.hop,vs=(T,z)=>vVoiced(T,z[0],z[1]).map(o=>o.s);
  let G=g.S.filter(z=>dur(z)>=0.6);if(!G.length)G=g.S;const L=G.map(z=>vs(g.T,z)).filter(a=>a.length>=10);if(!L.length)return{err:'Je n\'ai pas pu mesurer tes glissades : recommence, un peu plus fort.'};
  const lo=vMed(L.map(a=>vPc(a,0.05))),hi=vMed(L.map(a=>vPc(a,0.95)));
  const syl={};for(const t of['1','2','3','4']){const T=vxTrack(cl[t],SR),z=loudest(T);syl[t]=z?vs(T,z):[]}
  if(syl['1'].length<5||syl['3'].length<5)return{err:'Je n\'ai pas bien entendu 妈 ou 马 : recommence.'};
  const all=[].concat(syl['1'],syl['2'],syl['3'],syl['4']),t1=vMed(syl['1']),t3=vPc(syl['3'],0.1);
  if(t1-t3<4)return{err:`Ton 妈 (${hz(t1)} Hz) et le bas de ton 马 (${hz(t3)} Hz) sont trop proches : dis 马 bien plus grave et recommence.`};
  return{date:today(),lo,hi,slo:vPc(all,0.1),shi:vPc(all,0.9),t1,t3,ng:G.length,ns:4}}

/* ---------- Suivi ---------- */
function renderStats(){const ids=Object.keys(ST.days).sort().reverse().slice(0,14),c=(o,k)=>o&&o[k]?`${o[k][0]}/${o[k][1]}`:'–',sum=o=>{let a=0,n=0;for(const k in o||{}){a+=o[k][0];n+=o[k][1]}return n?`${a}/${n} (${Math.round(100*a/n)} %)`:'–'};
  $('stats').innerHTML=`<p>Tons validés : ${[1,2,3,4].map(t=>`ton ${t} ${valid(t)?'✓':Math.min(runOf(t),3)+'/3'}`).join(' · ')}</p>`+
    cartesStats()+(ids.length?`<table><tr><th>Jour</th><th>Ton 1</th><th>Ton 2</th><th>Ton 3</th><th>Ton 4</th><th>Mots</th></tr>${ids.map(id=>{const d=ST.days[id];return`<tr><td>${id.slice(5)}</td>${[1,2,3,4].map(t=>`<td>${c(d.seuls,String(t))}</td>`).join('')}<td>${sum(d.mots)}</td></tr>`}).join('')}</table><p class="small">Premiers essais justes / premiers essais.</p>`:'<p class="small">Pas encore de séance.</p>')}
$('copy').onclick=async()=>{const from=new Date(Date.now()-30*864e5),days={};for(const id in ST.days)if(new Date(id+'T12:00')>=from)days[id]=ST.days[id];
  const txt='Mes tons — résultats\n'+JSON.stringify({cal:ST.cal,valid:[1,2,3,4].map(valid),hist:ST.hist,carte:ST.carte,sons:ST.sons,bilans:ST.bilans,phrases:ST.phr.map(p=>[p.h,p.best]),days});try{await navigator.clipboard.writeText(txt);$('copied').textContent='Copié.'}catch(e){$('copied').textContent='Copie impossible ici.'}};


/* ---------- sounds (initials and finals), checked in the phone ---------- */
let LASTSND='';
const pyOf=(s,t)=>ASR.toks(s,t).join('');
async function sounds(clip,sy){if(!clip||!clip.x16||!sy)return null;try{return await ASR.check(clip.x16,sy)}catch(e){console.warn('asr',e);return null}}
function soundsHTML(res,sy,hz){if(!res)return'<p class="small">Sons : la reconnaissance n\'a pas pu tourner (première ouverture hors ligne ?).</p>';
  if(res.length&&res[0].unrec)return`<p class="small" style="margin-top:8px"><b>Sons</b> : je n'entends pas clairement ${esc((hz||[]).join(''))} ${esc(sy.map(([a,b])=>pyOf(a,b)).join(' '))}. Soit un autre mot, soit des sons assez éloignés du modèle (un h qui disparaît, par exemple) : réécoute le modèle et recommence. Je ne note pas les sons cette fois, plutôt que de risquer un faux verdict.</p>`;
  const sy2=ASR.sandhi(sy);const chip=(r,i)=>{const lab=`${hz&&hz[i]?esc(hz[i])+' ':''}${esc(pyOf(r.s,sy2[i][1]))}`;
    return r.verdict==='ok'?`<span class="chip ok">${lab} ✓</span>`:r.verdict==='ko'?`<span class="chip ko">${lab} ✗ on entend ${esc(r.heard)}</span>`:`<span class="chip dt">${lab} pas net</span>`};
  const tips=res.filter(r=>r.verdict==='ko').map(r=>ASR.tip(r.s,r.heard)).filter(Boolean);
  return`<div class="small" style="margin-top:8px"><b>Sons</b>${res.some(r=>r.verdict==='doute')?' · « pas net » : je n\'en suis pas sûr, je ne compte pas d\'erreur':''}</div>`+`<div class="chips">${res.map(chip).join('')}</div>${tips.length?`<p class="small">${[...new Set(tips)].map(esc).join('<br>')}</p>`:''}`}
function soundsInto(el,clip,sy,hz){if(!el)return Promise.resolve(null);el.innerHTML='<p class="small">Sons : j\'écoute tes consonnes et voyelles…</p>';
  return sounds(clip,sy).then(r=>{LASTSND=soundsHTML(r,sy,hz);if(el.isConnected)el.innerHTML=LASTSND;return r})}
const sndPts=r=>r?r.reduce((a,x)=>a+(x.verdict==='ko'?0:15),0):null;/* « pas net » is not counted as an error */
setTimeout(()=>{(window.requestIdleCallback||setTimeout)(()=>ASR.load().catch(()=>{}))},4000);

/* shared: score of a 2-syllable word on 100 = 35 per right tone (neutral column: 70 for the 1st) + 15 per syllable with the right sounds */
function wordScore(row,snd,k){const pt=j=>j.ok?35:j.edge?17:0;let s=pt(row.j1);if(k[1]==='0')s+=pt(row.j1);else s+=pt(row.j2);const p=sndPts(snd);return p===null?Math.round(s*100/70):s+p}
async function words(){if(!WL.length)WL=await pack('mots_list.json');return WL}

/* ---------- Carte des tons ---------- */
const CROWS=['1','2','3','4'],CCOLS=['1','2','3','4','0'],CKEYS=CROWS.flatMap(a=>CCOLS.map(b=>a+b));
const cAvg=k=>{const a=(ST.carte[k]||[]).slice(-5);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
const cMast=k=>(ST.carte[k]||[]).length>=3&&cAvg(k)>=80;
const cCount=()=>CKEYS.filter(cMast).length;
let CK=null,CW=null,CT=0,CBUSY=false;
function cWord(k){const L=WL.filter(w=>w.k===k);const i=(ST.cw[k]||0)%L.length;return L[i]}
function cNextKey(){const open=CKEYS.filter(k=>!cMast(k));if(!open.length)return CKEYS[0];const tried=open.filter(k=>(ST.carte[k]||[]).length);
  return(tried.length?tried.sort((a,b)=>cAvg(a)-cAvg(b))[0]:open[0])}
function renderCarte(){$('cprog').textContent=`Maîtrisées : ${cCount()} / 20`;const lab={1:'1 ‾',2:'2 ˊ',3:'3 ˇ',4:'4 ˋ',0:'N'};
  let g='<div></div>'+CCOLS.map(c=>`<div class="hd">${lab[c]}</div>`).join('');
  for(const r of CROWS){g+=`<div class="hd">${lab[r]}</div>`;for(const c of CCOLS){const k=r+c,w=cWord(k),n=(ST.carte[k]||[]).length,a=cAvg(k),m=cMast(k);
    g+=`<button class="cell ${m?'m':n?'c':''} ${k===CK?'sel':''}" data-k="${k}" aria-label="Ton ${r} puis ${c==='0'?'neutre':'ton '+c}, ${w.h}, ${m?'maîtrisée':n?'moyenne '+Math.round(a):'pas essayée'}">${esc(w.h)}<span class="st">${m?'✓':n?Math.round(a):'○'}</span></button>`}}
  $('cgrid').innerHTML=g}
function cOpen(k){CK=k;CW=cWord(k);CT=0;const[r,c]=k;$('cpanel').hidden=false;$('ctitle').textContent=`Ton ${r} + ${c==='0'?'ton neutre':'ton '+c}`;
  const a=ST.carte[k]||[];$('cstate').textContent=cMast(k)?'Maîtrisée':a.length?`${a.length} essai${a.length>1?'s':''} · moyenne ${Math.round(cAvg(k))}`:'Pas essayée';
  $('ch').textContent=CW.h;$('cpy').textContent=CW.py;$('cgl').textContent=CW.gl;$('cres').innerHTML='';$('cstat').textContent='';$('clive').hidden=true;$('crec').textContent='🎙 Parler';renderCarte();
  $('cpanel').scrollIntoView({behavior:'smooth',block:'nearest'})}
ON.carte=async()=>{await words();renderCarte();if(!CK)cOpen(cNextKey())};
$('cgrid').onclick=e=>{const b=e.target.closest('.cell');if(b&&!CBUSY)cOpen(b.dataset.k)};
$('cnext').onclick=()=>{if(!CBUSY)cOpen(cNextKey())};
$('cother').onclick=()=>{if(CBUSY||!CK)return;ST.cw[CK]=(ST.cw[CK]||0)+1;save();cOpen(CK)};
$('cplay').onclick=async()=>{if(CW)try{const ab=await wordAB(CW.h);if(ab)await playAB(ab)}catch(e){}};
$('crec').onclick=async()=>{if(CBUSY||!CW)return;if(!scale()){$('cstat').textContent=errMsg('cal');return}const w=CW,k=CK;
  CBUSY=true;$('crec').disabled=true;const cv=$('clive');cv.hidden=false;const L=Live(cv,2.5);L.reset();$('cstat').textContent='Parle…';
  let clip=null;try{clip=await capture({maxWait:5,maxDur:3,keep16:true,onPitch:(t,f)=>L.add(t,f)}).done}catch(e){$('cstat').textContent=errMsg('mic');CBUSY=false;$('crec').disabled=false;return}
  const r=clip?judgeWord(clip,w):{err:'vide'};if(r.err){$('cstat').textContent=errMsg(r.err);CBUSY=false;$('crec').disabled=false;return}
  $('cstat').textContent='J\'écoute tes sons…';const sy=ASR.parse(w.py),snd=await sounds(clip,sy);CBUSY=false;$('crec').disabled=false;$('cstat').textContent='';
  const row=r.row,sc=wordScore(row,snd,k),first=!CT;CT++;$('crec').textContent='🎙 Réessayer';
  if(first){(ST.carte[k]=ST.carte[k]||[]).push(sc);ST.carte[k]=ST.carte[k].slice(-10);rec('carte',k,sc>=80)}save();
  const was=cMast(k);renderCarte();
  $('cres').innerHTML=`<div class="verdict ${sc>=80?'ok':'ko'}">${sc} / 100${first?'':' · nouvel essai, il ne compte pas'}</div>
    <div class="small">1re syllabe : ${esc(row.j1.msg)}${k[1]!=='0'?` · 2e : ${esc(row.j2.msg)}`:' · 2e syllabe neutre : seuls ses sons sont jugés'}</div>${svg2(row,null)}${soundsHTML(snd,sy,[...w.h])}
    <p class="small">${cMast(k)?'Case maîtrisée.':`${(ST.carte[k]||[]).length<3?`Encore ${3-(ST.carte[k]||[]).length} essai(s) au minimum. `:''}Moyenne des derniers essais : ${Math.round(cAvg(k))} (il faut 80). Seul le premier essai de chaque mot compte.`}</p>${sigBtn('carte',w.h+' '+w.py,clip)}`;
  $('cstate').textContent=cMast(k)?'Maîtrisée':`${(ST.carte[k]||[]).length} essais · moyenne ${Math.round(cAvg(k))}`;
  const nat=await natCurve(w.h);if(CW===w&&nat){const sv=$('cres').querySelector('svg');if(sv)sv.outerHTML=svg2(row,nat)}};

/* ---------- Consonnes et voyelles ---------- */
const CON=[{id:'zh',n:'zh · z · j',ini:['zh','z','j']},{id:'ch',n:'ch · c · q',ini:['ch','c','q']},{id:'sh',n:'sh · s · x',ini:['sh','s','x']},
  {id:'asp',n:'b/p · d/t · g/k (souffle)',ini:['b','p','d','t','g','k']},{id:'rl',n:'r · l · n',ini:['r','l','n']},{id:'fh',n:'f · h',ini:['f','h']},
  {id:'u',n:'u · ü',u:true},{id:'ng',n:'-n · -ng',fin:['an','ang','en','eng','in','ing','ian','iang','uan','uang']}];
const isU=s=>{const[i,f]=ASR.split(s);return f.includes('ü')||(['j','q','x','y'].includes(i)&&f[0]==='u')};
function pairCons(a,b){const[i1,f1]=ASR.split(a),[i2,f2]=ASR.split(b),out=[];
  for(const c of CON){if(c.ini&&i1!==i2&&c.ini.includes(i1)&&c.ini.includes(i2)&&(c.id!=='asp'||[['b','p'],['d','t'],['g','k']].some(p=>p.includes(i1)&&p.includes(i2))))out.push(c.id);
    if(c.fin&&f1!==f2&&i1===i2&&c.fin.includes(f1)&&c.fin.includes(f2))out.push(c.id);if(c.u&&isU(a)!==isU(b))out.push(c.id)}return out}
let SP=null;/* pairs per contrast: native syllables (data.gov.tw), kept only when the recogniser hears them clearly */
async function sonAB(k){const[ix,b]=await Promise.all([pack('son.json'),pack('son.mp3')]);const o=ix.off[k];return o?decode('n'+k,b,o[0],o[1]):null}
async function sonsPairs(){if(SP)return SP;const ix=await pack('son.json');SP={};
  for(const c of CON){const P=(ix.pairs[c.id]||[]).map(([a,b])=>({a,b,t:[1,2,3,4].filter(t=>ix.off[a+t]&&ix.off[b+t])})).filter(p=>p.t.length);
    const syl=[];for(const p of P)for(const x of[p.a,p.b])for(const t of[1,2,3,4])if(ix.off[x+t])syl.push([x,t]);SP[c.id]={pairs:P,syl}}return SP}
function conHasWord(c,sy){return sy.some(([s])=>{const[i,f]=ASR.split(s);return(c.ini&&c.ini.includes(i))||(c.fin&&c.fin.includes(f))||(c.u&&isU(s))})}
let SQ=null,SBUSY=false;
const sStat=(id,m,ok)=>{const o=ST.sons[id]||(ST.sons[id]={e:[0,0],p:[0,0]});o[m][0]+=ok?1:0;o[m][1]++;save();rec('sons',id+m,ok)};
function sScore(){const id=$('scon').value,o=ST.sons[id];$('sscore').textContent=o?`Pour ${CON.find(c=>c.id===id).n} : écoute ${o.e[0]}/${o.e[1]}, prononciation ${o.p[0]}/${o.p[1]} (syllabes jugées justes).`:''}
async function sNext(){if(SBUSY)return;const id=$('scon').value,mode=$('smode').value,P=(await sonsPairs())[id];
  $('sres').innerHTML='';$('sstat').textContent='';$('slive').hidden=true;$('sopts').innerHTML='';sScore();
  if(mode==='e'){if(!P.pairs.length){$('sq').textContent='Pas de paire enregistrée pour ce son : passe en Prononciation.';SQ=null;return}
    const pr=P.pairs[Math.floor(Math.random()*P.pairs.length)],a=pr.a,b=pr.b,t=pr.t[Math.floor(Math.random()*pr.t.length)],ans=Math.random()<0.5?a:b,opts=Math.random()<0.5?[a,b]:[b,a];
    SQ={mode,ans,t,opts,done:false};$('sh').textContent='？';$('spy').textContent='';$('sq').textContent='Écoute : laquelle entends-tu ?';
    $('sopts').innerHTML=opts.map(o=>`<button class="btn" data-o="${o}">${esc(pyOf(o,t))}</button>`).join('');$('srec').hidden=true;$('splay').hidden=false;
    try{const ab=await sonAB(ans+t);if(ab)await playAB(ab)}catch(e){}}
  else{const ws=(await words()).filter(w=>{const sy=ASR.parse(w.py);return sy&&conHasWord(CON.find(c=>c.id===id),sy)});
    const useWord=ws.length&&(Math.random()<0.5||!P.syl.length);
    if(useWord){const w=ws[Math.floor(Math.random()*ws.length)];SQ={mode,h:w.h,py:w.py,sy:ASR.parse(w.py),word:w}}
    else{const[s,t]=P.syl[Math.floor(Math.random()*P.syl.length)];SQ={mode,h:'',py:pyOf(s,t),sy:[[s,t]],syl:[s,t]}}
    $('sh').textContent=SQ.h||SQ.py;$('spy').textContent=SQ.h?SQ.py:'';$('sq').textContent='Dis-le (écoute le modèle si tu veux), puis Parler.';$('srec').hidden=false;$('splay').hidden=false;$('srec').textContent='🎙 Parler'}}
$('sopts').onclick=async e=>{const b=e.target.closest('button');if(!b||!SQ||SQ.mode!=='e'||SQ.done)return;SQ.done=true;const ok=b.dataset.o===SQ.ans;sStat($('scon').value,'e',ok);
  $('sh').textContent=pyOf(SQ.ans,SQ.t);$('sopts').querySelectorAll('button').forEach(x=>{x.disabled=true;if(x.dataset.o===SQ.ans)x.style.borderColor='var(--ok)'});
  const tp=ASR.tip(SQ.ans,SQ.opts.find(o=>o!==SQ.ans));$('sres').innerHTML=`<div class="card"><div class="verdict ${ok?'ok':'ko'}">${ok?'✓ oui':'✗ non'} : c'était ${esc(pyOf(SQ.ans,SQ.t))}</div>${tp?`<p class="small">${esc(tp)}</p>`:''}<button class="btn" id="sboth">Écouter les deux</button></div>`;sScore();
  $('sboth').onclick=async()=>{for(const o of SQ.opts){try{const ab=await sonAB(o+SQ.t);if(ab)await playAB(ab)}catch(e){}await new Promise(r=>setTimeout(r,350))}}};
$('splay').onclick=async()=>{if(!SQ)return;try{const ab=SQ.mode==='e'?await sonAB(SQ.ans+SQ.t):SQ.word?await wordAB(SQ.h):await sonAB(SQ.syl[0]+SQ.syl[1]);if(ab)await playAB(ab)}catch(e){}};
$('srec').onclick=async()=>{if(SBUSY||!SQ||SQ.mode!=='p')return;const q=SQ;SBUSY=true;$('srec').disabled=true;const cv=$('slive');cv.hidden=false;const L=Live(cv,2.5);L.reset();$('sstat').textContent='Parle…';
  let clip=null;try{clip=await capture({maxWait:5,maxDur:3,keep16:true,onPitch:(t,f)=>L.add(t,f)}).done}catch(e){$('sstat').textContent=errMsg('mic');SBUSY=false;$('srec').disabled=false;return}
  if(!clip){$('sstat').textContent=errMsg('vide');SBUSY=false;$('srec').disabled=false;return}
  $('sstat').textContent='J\'écoute…';const r=await sounds(clip,q.sy);SBUSY=false;$('srec').disabled=false;$('sstat').textContent='';$('srec').textContent='🎙 Réessayer';
  if(r&&!q.counted){q.counted=true;const c=CON.find(c=>c.id===$('scon').value);r.forEach((x,i)=>{if(conHasWord(c,[q.sy[i]])&&x.verdict!=='doute')sStat(c.id,'p',x.verdict==='ok')})}
  $('sres').innerHTML=`<div class="card">${soundsHTML(r,q.sy,q.h?[...q.h]:null)}${sigBtn('sons',(q.h||'')+' '+q.py,clip)}</div>`;sScore()};
$('snext').onclick=()=>sNext();
$('scon').innerHTML=CON.map(c=>`<option value="${c.id}">${esc(c.n)}</option>`).join('');$('scon').onchange=$('smode').onchange=()=>sNext();
ON.sons=()=>{if(!SQ)sNext().catch(()=>{});sScore()};

/* ---------- Mes phrases ---------- */
let PP=null,PBUSY=false;
function loadPinyin(){return window.pinyinPro?Promise.resolve():new Promise((res,rej)=>{const s=document.createElement('script');s.src='pinyin-pro.js';s.onload=res;s.onerror=rej;document.head.appendChild(s)})}
async function phrPrep(h){await loadPinyin();const all=pinyinPro.pinyin(h,{type:'all'}),chars=[],sy=[];
  for(const a of all){if(!a.isZh)continue;const p=ASR.parse(a.pinyin);if(!p||p.length!==1)return{err:`Je ne sais pas lire « ${a.origin} ».`};chars.push(a.origin);sy.push(p[0])}
  if(!sy.length)return{err:'Écris la phrase en caractères chinois.'};if(sy.length>16)return{err:'Trop long : 16 syllabes au plus.'};return{h,chars,sy}}
function phrShow(p,res){const s2=ASR.sandhi(p.sy);$('pshow').innerHTML=p.chars.map((c,i)=>{const r=res&&res[i],cl=r?(r.verdict==='ok'?'ok':r.verdict==='ko'?'ko':'dt'):'';return`<span class="${cl}"><i>${esc(pyOf(s2[i][0],s2[i][1]))}</i><b>${esc(c)}</b></span>`}).join('')}
function phrList(){$('plist').innerHTML=ST.phr.length?ST.phr.map((p,i)=>`<div class="card row" style="justify-content:space-between"><button class="btn" data-pi="${i}" style="font-size:20px;flex:1;text-align:left">${esc(p.h)}</button><span class="small">${p.best!=null?'meilleur '+p.best:'pas essayée'}</span><button class="btn" data-pd="${i}" aria-label="Supprimer ${esc(p.h)}">✕</button></div>`).join(''):'<p class="small">Pas encore de phrase.</p>';
  $('tphr').textContent=ST.phr.length?ST.phr.length+' phrase'+(ST.phr.length>1?'s':''):'tes propres phrases'}
function phrOpen(p){PP=p;$('pcard').hidden=false;phrShow(p,null);$('pres').innerHTML='';$('pstat').textContent='';$('plive').hidden=true;$('prec').textContent='🎙 Parler'}
$('padd').onclick=async()=>{const h=$('pin').value.trim();if(!h)return;$('pmsg').textContent='';let p;try{p=await phrPrep(h)}catch(e){$('pmsg').textContent='Pinyin pas chargé : vérifie ta connexion.';return}
  if(p.err){$('pmsg').textContent=p.err;return}const old=ST.phr.find(x=>x.h===h);if(!old){ST.phr.unshift({h,chars:p.chars,sy:p.sy,best:null,d:today()});save()}$('pin').value='';phrList();phrOpen(old||ST.phr[0])};
$('plist').onclick=e=>{const b=e.target.closest('button');if(!b||PBUSY)return;if(b.dataset.pi)phrOpen(ST.phr[+b.dataset.pi]);if(b.dataset.pd){const p=ST.phr[+b.dataset.pd];if(confirm('Supprimer « '+p.h+' » ?')){ST.phr.splice(+b.dataset.pd,1);save();if(PP===p)$('pcard').hidden=true;phrList()}}};
function say(text,rate){const S=window.speechSynthesis;if(!S){$('pstat').textContent='Pas de voix de synthèse sur ce navigateur.';return}S.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='zh-CN';u.rate=rate;
  const v=S.getVoices().find(v=>/^zh[-_]CN/i.test(v.lang))||S.getVoices().find(v=>/^zh/i.test(v.lang));if(v)u.voice=v;else $('pstat').textContent='Aucune voix chinoise trouvée : installe-la dans les réglages Android (Synthèse vocale > Google > chinois).';S.speak(u)}
$('psay').onclick=()=>PP&&say(PP.h,0.9);$('pslow').onclick=()=>PP&&say(PP.h,0.6);
function phrSvg(curve,sy){const W=300,H=110,pad=22,X=t=>pad+t*(W-2*pad),Y=v=>H-12-(Math.max(0.5,Math.min(5.5,v))-1)*(H-24)/4,n=sy.length;let g='';
  for(let v=1;v<=5;v++)g+=`<line x1="${pad}" x2="${W-pad}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="4" y="${Y(v)+4}" font-size="10" fill="var(--mut)">${v}</text>`;
  const ex={1:[5,5],2:[3,5],3:[2,1],4:[5,1],5:[3,3]};ASR.sandhi(sy).forEach(([s,t],i)=>{const a=ex[t]||[3,3],x0=(i+0.15)/n,x1=(i+0.85)/n;g+=`<polyline points="${X(x0)},${Y(a[0])} ${X(x1)},${Y(a[a.length-1])}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="4 4" opacity=".6"/>`});
  let d='',prev=-1;for(const p of curve){d+=(prev<0||p[0]-prev>0.05?'M':'L')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)+' ';prev=p[0]}
  return`<svg viewBox="0 0 ${W} ${H}" class="vsvg" role="img" aria-label="Ta courbe sur la phrase">${g}<path d="${d}" fill="none" stroke="var(--t4)" stroke-width="3" stroke-linecap="round"/></svg>`}
function curveOf(clip){const T=vxTrack(clip,SR,rangeOf()),S=vxSegs(T,0.3);if(!S.length)return[];const z=[S[0][0],S[S.length-1][1]],sc=scale(),lv=st=>sc?1+4*(st-sc.lo)/((sc.hi-sc.lo)||1):1+4*(st-vSt(90))/(vSt(330)-vSt(90));
  return vVoiced(T,z[0],z[1]).map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),lv(o.s)])}
$('prec').onclick=async()=>{if(PBUSY||!PP)return;const p=PP;PBUSY=true;$('prec').disabled=true;window.speechSynthesis&&speechSynthesis.cancel();const cv=$('plive');cv.hidden=false;const L=Live(cv,4);L.reset();$('pstat').textContent='Parle…';
  let clip=null;try{clip=await capture({maxWait:5,maxDur:Math.min(9,1.5+0.45*p.sy.length),quiet:110,keep16:true,onPitch:(t,f)=>L.add(t,f)}).done}catch(e){$('pstat').textContent=errMsg('mic');PBUSY=false;$('prec').disabled=false;return}
  if(!clip){$('pstat').textContent=errMsg('vide');PBUSY=false;$('prec').disabled=false;return}
  $('pstat').textContent='J\'écoute tes sons…';let r=null;try{r=await ASR.check(clip.x16,p.sy,{margTone:false})}catch(e){}PBUSY=false;$('prec').disabled=false;$('pstat').textContent='';$('prec').textContent='🎙 Réessayer';
  if(PP!==p)return;phrShow(p,r);const sc=r?Math.round(100*r.reduce((a,x)=>a+(x.verdict==='ko'?0:1),0)/r.length):null;
  if(sc!==null){p.best=Math.max(p.best??0,sc);p.d=today();save();rec('phrases',p.h,sc>=80);phrList()}
  const tips=r?[...new Set(r.filter(x=>x.verdict!=='ok').map(x=>ASR.tip(x.s,x.heard)).filter(Boolean))]:[];
  $('pres').innerHTML=`<div class="verdict ${sc>=80?'ok':'ko'}">Sons : ${sc===null?'?':sc+' / 100'}</div>${r?`<div class="chips">${r.filter(x=>x.verdict!=='ok').map(x=>`<span class="chip ${x.verdict==='ko'?'ko':'dt'}">${esc(pyOf(x.s,ASR.sandhi(p.sy)[r.indexOf(x)][1]))} → ${esc(x.heard)}</span>`).join('')}</div>`:''}${tips.length?`<p class="small">${tips.map(esc).join('<br>')}</p>`:''}
    ${phrSvg(curveOf(clip),p.sy)}${sigBtn('phrases',p.h,clip)}<p class="small">Ta courbe (trait épais) et, en pointillés, la forme attendue de chaque syllabe, à intervalles réguliers : la comparaison n'est qu'approximative, car tes syllabes n'ont pas toutes la même durée.</p>`};
ON.phrases=()=>{phrList();window.speechSynthesis&&speechSynthesis.getVoices()};

/* ---------- Ta voix, avant et maintenant (stored in the phone) ---------- */
const VX=[{id:'syl',h:'麻',py:'má',sy:[['ma',2]],nat:()=>sylAB('ma',2,1)},{id:'mot',h:'便宜',py:'piányi',k:'20',nat:()=>wordAB('便宜')},{id:'phr',h:'我今天很忙',py:'wǒ jīntiān hěn máng',sy:[['wo',3],['jin',1],['tian',1],['hen',3],['mang',2]]}];
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open('mestons',1);r.onupgradeneeded=()=>r.result.createObjectStore('rec');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function idbGet(k){const db=await idb();return new Promise(res=>{const q=db.transaction('rec').objectStore('rec').get(k);q.onsuccess=()=>res(q.result||null);q.onerror=()=>res(null)})}
async function idbPut(k,v){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction('rec','readwrite');t.objectStore('rec').put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error)})}
function playPCM(i16){const a=ac(),b=a.createBuffer(1,i16.length,16000),c=b.getChannelData(0);for(let i=0;i<i16.length;i++)c[i]=i16[i]/32768;return playAB(b)}
function vSvg(a,b){const W=300,H=110,pad=22,X=t=>pad+t*(W-2*pad),Y=v=>H-12-(Math.max(0.5,Math.min(5.5,v))-1)*(H-24)/4;let g='';
  for(let v=1;v<=5;v++)g+=`<line x1="${pad}" x2="${W-pad}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="4" y="${Y(v)+4}" font-size="10" fill="var(--mut)">${v}</text>`;
  const path=c=>{let d='',prev=-1;for(const p of c||[]){d+=(prev<0||p[0]-prev>0.05?'M':'L')+X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1)+' ';prev=p[0]}return d};
  return`<svg viewBox="0 0 ${W} ${H}" class="vsvg" role="img" aria-label="Courbes jour 1 et maintenant">${g}${a?`<path d="${path(a.curve)}" fill="none" stroke="var(--t2)" stroke-width="2"/>`:''}${b?`<path d="${path(b.curve)}" fill="none" stroke="var(--t4)" stroke-width="3"/>`:''}</svg>`}
async function renderVoix(){let h='';for(const it of VX){const a=await idbGet(it.id+':first'),b=await idbGet(it.id+':last');
    const d=x=>new Date(x.d+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
    h+=`<div class="card" id="vx-${it.id}"><div class="row" style="justify-content:space-between"><div><span style="font-size:26px">${esc(it.h)}</span> <span class="small">${esc(it.py)}</span></div><button class="btn rec" data-vr="${it.id}">🎙 ${a?'Réenregistrer':'Enregistrer'}</button></div>
      <div class="row" style="margin-top:6px">${it.nat?`<button class="btn" data-vn="${it.id}">Modèle</button>`:''}${a?`<button class="btn" data-vp="${it.id}:first">Jour 1</button>`:''}${b?`<button class="btn" data-vp="${it.id}:last">Maintenant</button>`:''}</div>
      ${a?`<p class="small">Jour 1 : ${d(a)} · ${esc(a.note||'')}${b?`<br>Dernier : ${d(b)} · ${esc(b.note||'')}`:''}</p>${vSvg(a,b)}<p class="small">Orange : jour 1. Bleu : dernier enregistrement.</p>`:'<p class="small">Pas encore enregistré.</p>'}
      <canvas class="live" hidden></canvas><div class="status"></div></div>`}
  $('vlist').innerHTML=h}
let VBUSY=false;
$('vlist').onclick=async e=>{const b=e.target.closest('button');if(!b||VBUSY)return;
  if(b.dataset.vn){const it=VX.find(x=>x.id===b.dataset.vn);try{const ab=await it.nat();if(ab)await playAB(ab)}catch(err){}return}
  if(b.dataset.vp){const r=await idbGet(b.dataset.vp);if(r)playPCM(r.pcm);return}
  if(!b.dataset.vr)return;const it=VX.find(x=>x.id===b.dataset.vr),card=$('vx-'+it.id),cv=card.querySelector('canvas'),st=card.querySelector('.status');
  VBUSY=true;cv.hidden=false;const L=Live(cv,it.id==='phr'?4:2.5);L.reset();st.textContent='Parle…';
  let clip=null;try{clip=await capture({maxWait:5,maxDur:it.id==='phr'?5:3,quiet:it.id==='phr'?110:60,keep16:true,onPitch:(t,f)=>L.add(t,f)}).done}catch(err){st.textContent=errMsg('mic');VBUSY=false;return}
  if(!clip||!clip.x16){st.textContent=errMsg('vide');VBUSY=false;return}st.textContent='J\'analyse…';
  let note='';const sy=it.sy||ASR.parse(it.py),snd=await sounds(clip,sy);
  if(scale()){if(it.id==='syl'){const r=judgeSyl(clip,2);if(!r.err)note+=`ton ${r.j.ok?'juste':'à revoir'}`}else if(it.k){const r=judgeWord(clip,{h:it.h,py:it.py,k:it.k});if(!r.err)note+=`tons ${r.row.ok?'justes':'à revoir'}`}}
  if(snd)note+=(note?' · ':'')+`sons justes : ${snd.filter(x=>x.verdict==='ok').length}/${snd.length}`;
  const x=clip.x16,pcm=new Int16Array(x.length);for(let i=0;i<x.length;i++)pcm[i]=Math.max(-32768,Math.min(32767,Math.round(x[i]*32767)));
  const recd={d:today(),pcm,curve:curveOf(clip).filter((_,i,a)=>i%Math.max(1,Math.floor(a.length/80))===0),note};
  try{if(!(await idbGet(it.id+':first')))await idbPut(it.id+':first',recd);await idbPut(it.id+':last',recd)}catch(err){st.textContent='Impossible d\'enregistrer sur le téléphone.';VBUSY=false;return}
  rec('voix',it.id,true);VBUSY=false;await renderVoix()};
ON.voix=()=>renderVoix().catch(()=>{$('vlist').innerHTML='<p class="small">Stockage indisponible sur ce navigateur.</p>'});

/* ---------- Bilan rapide ---------- */
let BL=null;
const TL={1:'1 ‾',2:'2 ˊ',3:'3 ˇ',4:'4 ˋ'};
async function bStart(){const ix=await pack('syl.json'),W=(await words()).filter(w=>w.k[1]!=='0'&&w.k!=='33'),pick=a=>a[Math.floor(Math.random()*a.length)];
  const Q=[];for(let i=0;i<2;i++){const x=pick(ix.syl),t=1+Math.floor(Math.random()*4);Q.push({kind:'es',x,t,v:Math.random()<0.5?1:2})}
  for(let i=0;i<2;i++){const w=pick(W),ks=[...new Set(W.map(z=>z.k))].filter(k=>k!==w.k).sort(()=>Math.random()-0.5).slice(0,3);Q.push({kind:'ew',w,opts:[w.k,...ks].sort()})}
  for(let i=0;i<2;i++){const x=pick(ix.syl),t=1+Math.floor(Math.random()*4);Q.push({kind:'os',x,t})}
  for(let i=0;i<2;i++){Q.push({kind:'ow',w:pick(W)})}
  BL={Q,i:0,e:0,o:[],busy:false};$('bgo').hidden=true;$('bres').innerHTML='';bShow()}
async function bShow(){const q=BL.Q[BL.i];$('bstep').textContent=`${BL.i+1} / 8 · ${q.kind[0]==='e'?'écoute':'oral'}`;$('bopts').innerHTML='';$('bstat').textContent='';$('blive').hidden=true;$('bnext').hidden=true;
  $('bplay').hidden=q.kind[0]!=='e';$('brec').hidden=q.kind[0]!=='o';$('brec').disabled=false;
  if(q.kind==='es'){$('bh').textContent='？';$('bpy').textContent='';$('bq').textContent='Quel ton entends-tu ?';$('bopts').innerHTML=[1,2,3,4].map(t=>`<button class="btn" data-b="${t}">${TL[t]}</button>`).join('');bPlay()}
  else if(q.kind==='ew'){$('bh').textContent='？';$('bpy').textContent='';$('bq').textContent='Quels tons entends-tu ?';$('bopts').innerHTML=q.opts.map(k=>`<button class="btn" data-b="${k}">${k[0]}-${k[1]}</button>`).join('');bPlay()}
  else if(q.kind==='os'){$('bh').textContent=q.x.h[q.t-1];$('bpy').textContent=q.x.p[q.t-1];$('bq').textContent='Lis à voix haute, sans modèle.'}
  else{$('bh').textContent=q.w.h;$('bpy').textContent=q.w.py;$('bq').textContent='Lis à voix haute, sans modèle.'}}
async function bPlay(){const q=BL&&BL.Q[BL.i];if(!q)return;try{const ab=q.kind==='es'?await sylAB(q.x.s,q.t,q.v):await wordAB(q.w.h);if(ab)await playAB(ab)}catch(e){}}
$('bplay').onclick=()=>bPlay();$('bgo').onclick=()=>bStart().catch(()=>{$('bstat').textContent='Sons pas chargés : vérifie ta connexion.'});
$('bopts').onclick=e=>{const b=e.target.closest('button');if(!b||!BL)return;const q=BL.Q[BL.i];if(q.ans!=null)return;q.ans=b.dataset.b;const right=q.kind==='es'?String(q.t):q.w.k,ok=q.ans===right;if(ok)BL.e++;
  $('bopts').querySelectorAll('button').forEach(x=>{x.disabled=true;if(x.dataset.b===right)x.style.borderColor='var(--ok)'});
  $('bh').textContent=q.kind==='es'?q.x.h[q.t-1]:q.w.h;$('bpy').textContent=q.kind==='es'?q.x.p[q.t-1]:q.w.py;$('bstat').textContent=ok?'✓':'✗';$('bnext').hidden=false};
$('brec').onclick=async()=>{if(!BL||BL.busy)return;if(!scale()){$('bstat').textContent=errMsg('cal');return}const q=BL.Q[BL.i];BL.busy=true;$('brec').disabled=true;const cv=$('blive');cv.hidden=false;const L=Live(cv,2.5);L.reset();$('bstat').textContent='Parle…';
  let clip=null;try{clip=await capture({maxWait:5,maxDur:3,keep16:true,onPitch:(t,f)=>L.add(t,f)}).done}catch(e){$('bstat').textContent=errMsg('mic');BL.busy=false;$('brec').disabled=false;return}
  let sc=null,msg='';if(q.kind==='os'){const r=clip?judgeSyl(clip,q.t):{err:'vide'};if(r.err){$('bstat').textContent=errMsg(r.err);BL.busy=false;$('brec').disabled=false;return}
    $('bstat').textContent='J\'écoute tes sons…';const snd=await sounds(clip,[[q.x.s,q.t]]),p=sndPts(snd);sc=(r.j.ok?70:0)+(p===null?(r.j.ok?30:0):2*p);msg=`ton : ${r.j.msg}${snd?` · sons ${snd[0].verdict==='ok'?'justes':'on entend '+snd[0].heard}`:''}`}
  else{const r=clip?judgeWord(clip,q.w):{err:'vide'};if(r.err){$('bstat').textContent=errMsg(r.err);BL.busy=false;$('brec').disabled=false;return}
    $('bstat').textContent='J\'écoute tes sons…';const sy=ASR.parse(q.w.py),snd=await sounds(clip,sy);sc=wordScore(r.row,snd,q.w.k);msg=`1re : ${r.row.j1.msg} · 2e : ${r.row.j2.msg}${snd&&snd.some(x=>x.verdict!=='ok')?' · sons : '+snd.filter(x=>x.verdict!=='ok').map(x=>x.s+' → '+x.heard).join(', '):''}`}
  BL.o.push({h:q.kind==='os'?q.x.h[q.t-1]:q.w.h,sc,msg});BL.busy=false;$('brec').hidden=true;$('bstat').textContent=`${sc} / 100`;$('bnext').hidden=false};
$('bnext').onclick=()=>{if(!BL)return;BL.i++;if(BL.i<BL.Q.length){bShow();return}
  const oral=BL.o.length?Math.round(BL.o.reduce((a,x)=>a+x.sc,0)/BL.o.length):0;ST.bilans.push({d:today(),e:BL.e,o:oral});ST.bilans=ST.bilans.slice(-60);rec('bilan','b',oral>=80);save();
  const prev=ST.bilans.length>1?ST.bilans[ST.bilans.length-2]:null;
  $('bres').innerHTML=`<div class="card"><div class="verdict">Écoute : ${BL.e} / 4 · Oral : ${oral} / 100</div>${prev?`<p class="small">Bilan précédent (${prev.d}) : écoute ${prev.e}/4, oral ${prev.o}/100.</p>`:''}
    <table>${BL.o.map(o=>`<tr><td style="font-size:20px">${esc(o.h)}</td><td>${o.sc}</td><td class="small">${esc(o.msg)}</td></tr>`).join('')}</table></div>`;
  BL=null;['bplay','brec','bnext'].forEach(i=>$(i).hidden=true);$('bgo').hidden=false;$('bgo').textContent='Refaire un bilan';$('bstep').textContent='Terminé';$('bh').textContent='';$('bpy').textContent='';$('bq').textContent='';$('bopts').innerHTML=''};

/* ---------- home ---------- */
function renderHome(){const d=new Date(),dow=(d.getDay()+6)%7,mon=new Date(d);mon.setDate(d.getDate()-dow);const L=['L','M','M','J','V','S','D'];
  $('dots').innerHTML=L.map((l,i)=>{const x=new Date(mon);x.setDate(mon.getDate()+i);const id=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
    const P=(ptGet(PTK)||{days:{}}).days||{},act=(ST.days[id]&&Object.keys(ST.days[id]).length)||(P[id]&&['perc','prod','pchk','t1'].some(m=>P[id][m]&&Object.keys(P[id][m]).length));
    return`<span>${l}<i class="${act?'on':''} ${i===dow?'today':''}"></i></span>`}).join('');
  $('tcarte').textContent=`${cCount()} / 20 maîtrisées`;$('tseuls').textContent=`validés : ${[1,2,3,4].filter(valid).length} / 4`;
  const b=ST.bilans[ST.bilans.length-1];$('tbilan').textContent=b?`dernier : écoute ${b.e}/4, oral ${b.o}/100 (${b.d.slice(8)}/${b.d.slice(5,7)})`:'4 écoutes, 4 à l\'oral, 3 minutes';
  const cc=curCal();$('tcal').textContent=cc?'étalonné le '+cc.date.slice(8)+'/'+cc.date.slice(5,7):'à faire en premier';phrList();renderToday()}

function cartesStats(){const sons=CON.filter(c=>ST.sons[c.id]).map(c=>{const o=ST.sons[c.id],p=a=>a[1]?`${a[0]}/${a[1]}`:'–';return`<tr><td>${esc(c.n)}</td><td>${p(o.e)}</td><td>${p(o.p)}</td></tr>`}).join('');
  const bl=ST.bilans.slice(-8).reverse().map(b=>`<tr><td>${b.d.slice(5)}</td><td>${b.e}/4</td><td>${b.o}/100</td></tr>`).join('');
  return`<p>Carte des tons : <b>${cCount()} / 20</b> cases maîtrisées${cCount()?' ('+CKEYS.filter(cMast).map(k=>k[0]+'-'+(k[1]==='0'?'N':k[1])).join(', ')+')':''}.</p>`+
    (sons?`<p><b>Consonnes et voyelles</b></p><table><tr><th>Son</th><th>Écoute</th><th>Prononciation</th></tr>${sons}</table>`:'')+
    (bl?`<p><b>Bilans</b></p><table><tr><th>Jour</th><th>Écoute</th><th>Oral</th></tr>${bl}</table>`:'')+'<p><b>Tons seuls et mots</b></p>'}

/* ---------- today: the daily routine, read from the shared journal ---------- */
function weekId(d=new Date()){const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const n=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-n);const y=new Date(Date.UTC(t.getUTCFullYear(),0,1));return t.getUTCFullYear()+'-W'+String(Math.ceil(((t-y)/864e5+1)/7)).padStart(2,'0')}
function renderToday(){const S=ptGet(PTK)||{days:{}},d=(S.days||{})[today()]||{},n=o=>{let a=0;for(const k in o||{})a+=o[k][1];return a};
  const ear=n(d.perc),prod=n(d.prod)+n(d.pchk),c=curCal(),age=c?Math.round((Date.now()-new Date((c.date||today())+'T12:00'))/864e5):null;
  const GR=ptGet('tons-gramrev'),due=GR&&GR.rev?Object.values(GR.rev).filter(r=>(r.due||'')<=today()).length:0,tv=[1,2,3,4].filter(valid).length;
  const sun=new Date().getDay()===0,rev=S.checkins&&S.checkins[weekId()];
  const it=[];if(!c||age>7)it.push(['cal',!c?'Étalonnage (à faire en premier)':`Étalonnage (le dernier date de ${age} jours)`,false]);
  it.push(['pt:ecoute',`Oreille : une série de 40`,ear>=40,ear?ear+' réponses':'']);
  if(tv<4){const sd=((ST.days[today()]||{}).seuls)||{},nt=[1,2,3,4].filter(t=>sd[t]&&sd[t][1]).length;it.push(['seuls',`Tons seuls, avant la Production : ${nt} / 4 tons essayés aujourd'hui`,nt>=4,`validés : ${tv} / 4`])}
  it.push(['pt:prod','Production : 20 mots',prod>=20,prod?prod+' mots':'']);
  if(due)it.push(['pt:ecoute',`Grammaire : ${due} rappel${due>1?'s':''} à revoir (sous la série Oreille)`,false]);
  if(sun){it.push(['pt:suivi','Revue de la semaine',!!rev]);const le=ST.lastExport||'';it.push(['suivi','Sauvegarde de tes données',le>=today(),le?'dernière : '+le.slice(8)+'/'+le.slice(5,7):'jamais faite'])}
  $('todo').innerHTML=it.map(([g,t,ok,x])=>`<button data-go="${g}" class="${ok?'done':''}"><b>${ok?'✓ ':''}${esc(t)}</b><span class="small">${esc(x||'')}</span></button>`).join('');
  $('todo').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go))}
document.querySelectorAll('#bnav [data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));

/* ---------- backup, import (including the data of « Paires de tons ») ---------- */
const DKEYS=['mestons-v1','tons-v1','tons-level','tons-gram','tons-gramrev','tons-imm','tons-jalons','tons-notes','tons-voix','tons-l1m','tons-nwseen','tons-mlog','tons-rem-day','tons-tp-on'];
/* Android shares only some file types: the JSON goes out as a .txt (text/plain); if sharing fails, it is downloaded instead, and a message always says what happened */
async function shareFile(name,text,msgEl){name=name.replace(/\.json$/,'.txt');const f=new File([text],name,{type:'text/plain'}),say=t=>{if(msgEl)msgEl.textContent=t};
  try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:name});say('Envoyé : '+name);return}}
  catch(e){if(e&&e.name==='AbortError'){say('Partage annulé.');return}}
  try{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;document.body.appendChild(a);a.click();a.remove();say(`Le partage n'a pas marché : fichier enregistré dans Téléchargements (${name}). Joins-le dans la conversation avec Claude avec le +.`)}
  catch(e){say('Impossible de créer le fichier sur ce téléphone.')}}
$('dexp').onclick=()=>{const o={app:'mestons',v:1,date:new Date().toISOString(),storage:{}};for(const k of DKEYS){const v=localStorage.getItem(k);if(v!==null)o.storage[k]=JSON.parse(v)}
  ST.lastExport=today();save();shareFile('mes-tons-'+today()+'.json',JSON.stringify(o),$('dmsg'))};
$('dimp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;importText(await f.text())};
$('dpgo').onclick=()=>{const t=$('dpaste').value.trim();if(t)importText(t).then(()=>{$('dpaste').value=''})};
async function importText(txt){let o;try{o=JSON.parse(txt)}catch(err){$('dmsg').textContent='Texte ou fichier illisible : vérifie que tout a été copié.';return}
  if(!o||!o.storage){$('dmsg').textContent='Ce fichier ne vient pas de Mes tons.';return}
  if(!confirm('Importer ce fichier ? Il remplace les données de ce téléphone pour : '+Object.keys(o.storage).join(', ')))return;
  for(const k in o.storage)if(DKEYS.includes(k))localStorage.setItem(k,JSON.stringify(o.storage[k]));
  try{Object.assign(ST,JSON.parse(localStorage.getItem(SK)||'{}'))}catch(err){}
  const V=ptGet(PVK);if(V&&V.cur&&!ST.cal){ST.cal=V.cur;save()}
  if(V&&V.best)for(const t in V.best)if(!ST.best[t]){ST.best[t]=V.best[t];save()}
  const S=ptGet(PTK);$('dmsg').textContent=`Importé : ${S&&S.days?Object.keys(S.days).length:0} jours de résultats${S&&S.checkins?', '+Object.keys(S.checkins).length+' revues':''}.`;calWarn();renderStats()}

/* ---------- the 6 Tone Perfect voices, kept in the phone only (IndexedDB), merged with the 2 data.gov.tw voices ---------- */
async function vxStatus(){const L=await idbGet('voice:idx').catch(()=>null);$('vxst').textContent=L?`Installées : ${L.spk.length} voix (${L.label}).`:'Pas encore installées : l\'Oreille utilise les 2 voix de Taïwan.';$('vxdel').hidden=!L}
$('vximp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;$('vxst').textContent='Import…';
  try{const ab=await f.arrayBuffer(),u=new Uint8Array(ab);if(String.fromCharCode(...u.subarray(0,4))!=='MTV1')throw new Error('format');
    const hl=new DataView(ab).getUint32(4,true),H=JSON.parse(new TextDecoder().decode(u.subarray(8,8+hl))),base=8+hl,T=H.idx,G=await pack('tp_index.json');
    const keep=new Set(G.syl.map(x=>x.s)),syl=T.syl.filter(x=>keep.has(x.s)),off={},file={};
    for(const sp of T.spk){await idbPut('voice:'+sp,ab.slice(base+H.files[sp][0],base+H.files[sp][0]+H.files[sp][1]));off[sp]=T.off[sp];file[sp]='idb:'+sp}
    for(const sp of G.spk){off[sp]=G.off[sp];file[sp]=G.file[sp]}
    await idbPut('voice:idx',{spk:[...T.spk,...G.spk],syl,off,file,label:'6 voix Tone Perfect (Michigan State University, dans ton téléphone) + 2 voix data.gov.tw'});vxStatus()}
  catch(err){$('vxst').textContent='Ce fichier n\'est pas le paquet de voix de Mes tons.'}};
$('vxdel').onclick=async()=>{if(!confirm('Retirer les 6 voix de ce téléphone ?'))return;const db=await idb();await new Promise(r=>{const t=db.transaction('rec','readwrite'),o=t.objectStore('rec');for(const k of['voice:idx','voice:FV1','voice:FV2','voice:FV3','voice:MV1','voice:MV2','voice:MV3'])o.delete(k);t.oncomplete=r;t.onerror=r});vxStatus()};

/* ---------- reports of verdicts that look wrong ---------- */
const SIGS=new Map();let sigN=0;
function sigBtn(where,target,clip){if(!clip||!clip.x16)return'';const id='s'+(++sigN);SIGS.set(id,{where,target,clip});if(SIGS.size>20)SIGS.delete(SIGS.keys().next().value);return`<button class="btn sig" data-sig="${id}">Ce verdict me semble faux</button>`}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-sig]');if(!b)return;const s=SIGS.get(b.dataset.sig);if(!s)return;const box=b.parentElement,x=s.clip.x16,pcm=new Int16Array(x.length);
  for(let i=0;i<x.length;i++)pcm[i]=Math.max(-32768,Math.min(32767,Math.round(x[i]*32767)));
  try{await idbPut('sig:'+Date.now(),{d:new Date().toISOString(),where:s.where,target:s.target,verdict:(box.innerText||'').replace(/Ce verdict me semble faux/,'').trim().slice(0,600),pcm});b.textContent='Signalé, merci';b.disabled=true}catch(err){b.textContent='Pas pu le garder'}});
async function sigAll(){const db=await idb();return new Promise(res=>{const out=[],q=db.transaction('rec').objectStore('rec').openCursor();q.onsuccess=()=>{const c=q.result;if(!c){res(out);return}if(String(c.key).startsWith('sig:'))out.push([c.key,c.value]);c.continue()};q.onerror=()=>res(out)})}
async function sigCount(){try{const a=await sigAll();$('sigmsg').textContent=a.length?a.length+' signalement'+(a.length>1?'s':'')+' en attente.':'Aucun signalement.'}catch(e){}}
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s)};
$('sigexp').onclick=async()=>{const a=await sigAll();if(!a.length){$('sigmsg').textContent='Aucun signalement.';return}
  shareFile('signalements-'+today()+'.json',JSON.stringify({app:'mestons-sig',sr:16000,cal:curCal(),items:a.map(([k,v])=>({d:v.d,where:v.where,target:v.target,verdict:v.verdict,pcm16:b64(new Uint8Array(v.pcm.buffer))}))}),$('sigmsg'))};
$('sigclr').onclick=async()=>{if(!confirm('Supprimer tous les signalements de ce téléphone ?'))return;const db=await idb(),a=await sigAll();await new Promise(r=>{const t=db.transaction('rec','readwrite');for(const[k]of a)t.objectStore('rec').delete(k);t.oncomplete=r;t.onerror=r});sigCount()};

/* ---------- start ---------- */
calWarn();renderHome();history.replaceState({id:'home'},'');sylPick().catch(()=>{$('tones').innerHTML='<p class="small">Sons pas encore chargés : vérifie ta connexion pour la première ouverture.</p>'});wNext().catch(()=>{});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
