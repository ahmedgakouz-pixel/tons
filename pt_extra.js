/* Mes tons · séries : the live microphone replaces the phone's recorder app, the consonants and vowels are checked
   with the same recording, and the Suivi shows the results of the other Mes tons exercises. */
(()=>{
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* ---- live microphone, recorded to a WAV file and handed to the existing file inputs ---- */
let REC=null;
function wav(x,sr){const b=new ArrayBuffer(44+x.length*2),v=new DataView(b),w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
  w(0,'RIFF');v.setUint32(4,36+x.length*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,x.length*2,true);
  for(let i=0;i<x.length;i++)v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(x[i]*32767))),true);return new File([b],'micro.wav',{type:'audio/wav'})}
async function record(auto,maxDur,onLevel){const st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
  const ac=new (window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')await ac.resume();const src=ac.createMediaStreamSource(st),sp=ac.createScriptProcessor(2048,1,1),ch=[];
  let floor=null,fr=0,started=false,quiet=0,done=false,res;const p=new Promise(r=>res=r);const fpb=2048/ac.sampleRate;
  const stop=()=>{if(done)return;done=true;sp.disconnect();src.disconnect();st.getTracks().forEach(t=>t.stop());let n=0;for(const c of ch)n+=c.length;const x=new Float32Array(n);let o=0;for(const c of ch){x.set(c,o);o+=c.length}const sr=ac.sampleRate;ac.close();res(wav(x,sr))};
  sp.onaudioprocess=e=>{if(done)return;const d=e.inputBuffer.getChannelData(0);ch.push(new Float32Array(d));let s=0;for(const v of d)s+=v*v;const db=10*Math.log10(s/d.length+1e-12);fr++;
    if(onLevel)onLevel(db);if(fr<=8){floor=floor===null?db:Math.min(floor,db);return}
    if(auto){if(!started&&db>Math.max(floor+14,-58))started=true;else if(started){quiet=db<floor+8?quiet+1:0;if(quiet*fpb>0.7)stop()}}
    if(fr*fpb>maxDur)stop()};
  src.connect(sp);sp.connect(ac.destination);REC={stop};return p}
document.addEventListener('click',async e=>{const lab=e.target.closest('label[for]');if(!lab)return;const inp=$(lab.htmlFor);if(!inp||inp.type!=='file'||!/audio/.test(inp.accept||''))return;
  e.preventDefault();if(REC){REC.stop();return}
  const long=inp.id==='vcalf'||inp.id==='vchkf',old=lab.innerHTML;lab.classList.add('recording');lab.textContent=long?'■ Arrêter l\'enregistrement':'● Parle… (touche pour arrêter)';
  try{const f=await record(!long,long?300:5);const dt=new DataTransfer();dt.items.add(f);inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}))}
  catch(err){alert('Micro refusé : autorise le micro pour cette appli dans les réglages de Chrome.')}
  finally{REC=null;lab.classList.remove('recording');if(lab.textContent.startsWith('■')||lab.textContent.startsWith('●'))lab.innerHTML=old}},true);

/* ---- consonants and vowels, from the same recording ---- */
async function to16k(file){const ab=await file.arrayBuffer(),ac=new (window.AudioContext||window.webkitAudioContext)(),b=await ac.decodeAudioData(ab);ac.close();
  const n=Math.max(1,Math.round(b.duration*16000)),oc=new OfflineAudioContext(1,n,16000),s=oc.createBufferSource();s.buffer=b;s.connect(oc.destination);s.start();return(await oc.startRendering()).getChannelData(0).slice(0)}
/* report button, same store as Mes tons (Mes données › Verdicts signalés) */
function ptIdbPut(k,v){return new Promise((res,rej)=>{const r=indexedDB.open('mestons',1);r.onupgradeneeded=()=>r.result.createObjectStore('rec');r.onsuccess=()=>{const t=r.result.transaction('rec','readwrite');t.objectStore('rec').put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error)};r.onerror=()=>rej(r.error)})}
function ptSig(box,file,w){const b=document.createElement('button');b.className='btn';b.type='button';b.style.marginTop='8px';b.textContent='Ce verdict me semble faux';box.appendChild(b);
  b.onclick=async()=>{try{const x=await to16k(file),pcm=new Int16Array(x.length);for(let i=0;i<x.length;i++)pcm[i]=Math.max(-32768,Math.min(32767,Math.round(x[i]*32767)));
    await ptIdbPut('sig:'+Date.now(),{d:new Date().toISOString(),where:'production',target:(w.h||'')+' '+(w.py||'')+' '+(w.k||''),verdict:(box.innerText||'').replace(/Ce verdict me semble faux/,'').trim().slice(0,600),pcm});b.textContent='Signalé, merci';b.disabled=true}catch(e){b.textContent='Pas pu le garder'}}}
window.ptSounds=async(file,w,box)=>{if(box)ptSig(box,file,w);if(typeof ASR==='undefined'||!box)return;const sy=ASR.parse(w.py||'');if(!sy)return;const el=document.createElement('div');el.className='snd small';el.textContent='Sons : j\'écoute tes consonnes et voyelles…';box.appendChild(el);
  try{const r=await ASR.check(await to16k(file),sy),s2=ASR.sandhi(sy),hz=[...(w.h||'')];
    if(r.length&&r[0].unrec){el.innerHTML=`<b>Sons</b> : je n'entends pas clairement ce mot. Soit un autre mot, soit des sons assez éloignés du modèle (un h qui disparaît, par exemple) : réécoute le modèle et recommence. Je ne note pas les sons cette fois, plutôt que de risquer un faux verdict.`;return}
    el.innerHTML='<b>Sons</b> '+r.map((x,i)=>{const lab=(hz[i]?esc(hz[i])+' ':'')+esc(ASR.toks(x.s,s2[i][1]).join(''));return x.verdict==='ok'?`<span class="chip ok">${lab} ✓</span>`:x.verdict==='ko'?`<span class="chip ko">${lab} ✗ on entend ${esc(x.heard)}</span>`:`<span class="chip dt">${lab} pas net</span>`}).join('')+
      [...new Set(r.filter(x=>x.verdict==='ko').map(x=>ASR.tip(x.s,x.heard)).filter(Boolean))].map(t=>'<br>'+esc(t)).join('')}
  catch(err){el.textContent='Sons : pas pu les vérifier sur cet enregistrement.'}};

/* ---- Suivi: the other Mes tons exercises ---- */
function mtStats(){const sec=$('suivi');if(!sec)return;let box=$('mtstats');if(!box){box=document.createElement('div');box.id='mtstats';box.className='note';box.style.marginTop='12px';sec.insertBefore(box,sec.children[1]||null)}
  let M={};try{M=JSON.parse(localStorage.getItem('mestons-v1'))||{}}catch(e){}
  const C=M.carte||{},avg=a=>a.slice(-5).reduce((x,y)=>x+y,0)/Math.max(1,a.slice(-5).length),mast=Object.keys(C).filter(k=>C[k].length>=3&&avg(C[k])>=80);
  const SN={zh:'zh · z · j',ch:'ch · c · q',sh:'sh · s · x',asp:'b/p d/t g/k',rl:'r · l · n',fh:'f · h',u:'u · ü',ng:'-n · -ng'},so=M.sons||{};
  const sons=Object.keys(so).map(k=>`${SN[k]||k} : écoute ${so[k].e[0]}/${so[k].e[1]}, prononciation ${so[k].p[0]}/${so[k].p[1]}`).join(' · ');
  const bl=(M.bilans||[]).slice(-4).map(b=>`${b.d.slice(8)}/${b.d.slice(5,7)} : écoute ${b.e}/4, oral ${b.o}`).join(' · ');
  box.innerHTML=`<b>Exercices de Mes tons</b><br>Carte des tons : ${mast.length} / 20 maîtrisées${Object.keys(C).length?` (${Object.keys(C).length} cases essayées)`:''}.`+
    (sons?`<br>Consonnes et voyelles : ${esc(sons)}.`:'')+(bl?`<br>Bilans rapides : ${esc(bl)}.`:'')}
document.addEventListener('click',e=>{const b=e.target.closest('nav button[data-t="suivi"]');if(b)setTimeout(mtStats,50)});
window.addEventListener('hashchange',()=>{if(location.hash==='#suivi')setTimeout(mtStats,50)});setTimeout(()=>{if(location.hash==='#suivi')mtStats()},300);
})();
/* ---- ergonomics when embedded: the drill first, settings and explanations folded ---- */
(()=>{if(!document.documentElement.classList.contains('embed'))return;const fold=(el,label,open)=>{if(!el||el.closest('details.fold'))return;const d=document.createElement('details');d.className='fold note';d.open=!!open;
    d.innerHTML=`<summary class="small"><b>${label}</b></summary>`;el.parentNode.insertBefore(d,el);d.appendChild(el)};
  const ec=document.getElementById('ecoute');if(ec){const row=ec.querySelector(':scope > .row.small');fold(row,'Réglages de la série');fold(document.getElementById('lvinfo'),'Le niveau, expliqué')}
  const pr=document.getElementById('prod');if(pr){const row=pr.querySelector(':scope > .row');fold(row,'Réglages de la série')}
  const st=document.createElement('style');st.textContent='details.fold{margin:0 0 10px;padding:8px 12px}details.fold>summary{cursor:pointer;min-height:32px;display:flex;align-items:center}#ecoute,#prod,#suivi,#plan{padding-top:10px}';document.head.appendChild(st)})();
