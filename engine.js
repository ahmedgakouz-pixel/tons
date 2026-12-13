/* Pitch engine, taken unchanged from « Paires de tons » (tested on native voices and on Ahmed's recordings). */
const vMed=a=>{const b=[...a].sort((u,v)=>u-v);return b.length?b[b.length>>1]:NaN};
const vPc=(a,p)=>{const b=[...a].sort((u,v)=>u-v);return b[Math.min(b.length-1,Math.max(0,Math.round(p*(b.length-1))))]};
const vSt=f=>12*Math.log2(f/100),vHz=s=>Math.round(100*Math.pow(2,s/12)),f1=n=>(Math.round(n*10)/10).toFixed(1).replace('.',',');
/* R = {lo,hi} in Hz: the speaker's own range from the calibration, so that a harmonic (e.g. 300 Hz for a voice at 100 Hz) cannot be taken for the pitch */
function vxTrack(x,sr,R,gate=10){const W=Math.round(sr*0.04),H=Math.round(sr*0.01),tmin=Math.floor(sr/(R&&R.hi||500)),tmax=Math.ceil(sr/(R&&R.lo||70)),d=new Float32Array(tmax+2),E=[],F=[],C=[],Z=[];
  for(let i=0;i+W+tmax<x.length;i+=H){let e=0,zc=0;for(let j=0;j<W;j++){e+=x[i+j]*x[i+j];if(j&&(x[i+j]>=0)!==(x[i+j-1]>=0))zc++}Z.push(zc/W);E.push(10*Math.log10(e/W+1e-10));F.push(0);C.push(0)}
  const Es=[...E].sort((a,b)=>a-b),floor=Es[Math.floor(Es.length*0.1)]??-100,peak=Es[Math.floor(Es.length*0.995)]??0,thr=Math.max(floor+8,peak-35);
  for(let f=0;f<E.length;f++){if(E[f]<thr+gate)continue;const i=f*H;let cum=0;d[0]=1;
    for(let t=1;t<=tmax+1;t++){let s=0;for(let j=0;j<W;j++){const v=x[i+j]-(x[i+j+t]||0);s+=v*v}cum+=s;d[t]=cum?s*t/cum:1}
    let tau=-1;for(let t=tmin;t<=tmax;t++){if(d[t]<0.15){while(t+1<=tmax&&d[t+1]<d[t])t++;tau=t;break}}
    if(tau<0){let b=1,bt=-1;for(let t=tmin;t<=tmax;t++)if(d[t]<b){b=d[t];bt=t}if(b<0.3)tau=bt;else if(b<0.5&&bt>0)C[f]=sr/bt}
    /* octave check: in a low, creaky voice the wave often repeats only every 2 periods; the lag where it truly repeats has a much
       deeper dip. Then the pitch is half (e.g. 105 Hz, not 210 Hz). In a normal voice both dips are about as deep, nothing changes. */
    if(tau>0&&2*tau<=tmax&&d[tau]>(globalThis.OCT_A??0.15)){let t2=2*tau;for(let t=2*tau-2;t<=2*tau+2;t++)if(t>=tmin&&t<=tmax&&d[t]<d[t2])t2=t;if(d[t2]<(globalThis.OCT_B??0.25)*d[tau])tau=t2}
    if(tau>0){const a=d[tau-1],b=d[tau],c=d[tau+1],den=a-2*b+c,p=den?0.5*(a-c)/den:0;F[f]=sr/(tau+(Math.abs(p)<1?p:0))}}
  /* clean octave slips: drop points far from the local median */
  const S=F.map(f=>f?vSt(f):NaN);for(let f=0;f<S.length;f++){if(isNaN(S[f]))continue;const w=[];for(let k=f-4;k<=f+4;k++)if(k>=0&&k<S.length&&!isNaN(S[k]))w.push(S[k]);if(w.length>=3&&Math.abs(S[f]-vMed(w))>5)F[f]=0}
  /* breathy or creaky stretches (a falling 4th or a low 3rd often end like that): take the weaker guesses that carry on
     smoothly from a sure point, in both directions */
  for(let pass=0;pass<2;pass++){const st=pass?-1:1;for(let f=pass?S.length-1:0;f>=0&&f<S.length;f+=st){const q=f-st;if(F[f]||!C[f]||q<0||q>=S.length||!F[q])continue;if(Math.abs(vSt(C[f])-vSt(F[q]))<=1.5)F[f]=C[f]}}
  return{E,F,Z,thr,hop:H/sr}}
function vxClean(T,S,cl=28){T.cl=cl;for(const z of S){let m=-200;for(let f=z[0];f<=z[1];f++)m=Math.max(m,T.E[f]);for(let f=z[0];f<=z[1];f++)if(T.E[f]<m-cl)T.F[f]=0;z.m=m}return S}
function vxSegs(T,gap){const seg=[];let s=-1;for(let f=0;f<=T.E.length;f++){if(f<T.E.length&&T.E[f]>=T.thr){if(s<0)s=f}else if(s>=0){seg.push([s,f-1]);s=-1}}
  const g=Math.round(gap/T.hop),m=[];for(const z of seg){if(m.length&&z[0]-m[m.length-1][1]<=g)m[m.length-1][1]=z[1];else m.push([...z])}
  return m.filter(z=>{let v=0;for(let f=z[0];f<=z[1];f++)if(T.F[f])v++;return(z[1]-z[0]+1)*T.hop>=0.15&&v>=4})}
const vVoiced=(T,a,b)=>{const o=[];for(let f=a;f<=b;f++)if(T.F[f])o.push({f,s:vSt(T.F[f])});return o};
function vxScale(c){if(!c)return null;if(c.t1!=null&&c.t3!=null&&c.t1-c.t3>=4){const lo=c.lo!=null&&c.lo<c.t3?(c.lo+c.t3)/2:c.t3;return{lo,hi:c.t1}}const sp=c.hi-c.lo;let lo=c.lo+0.15*sp,hi=c.hi-0.15*sp;if(c.slo!=null)lo=Math.min(lo,c.slo);if(c.shi!=null)hi=Math.max(hi,c.shi);return hi-lo>=3?{lo,hi}:{lo:c.lo,hi:c.hi}}
function vxCut(T,z){let a=z[0],b=z[1];while(a<b&&!T.F[a])a++;while(b>a&&!T.F[b])b--;const m=z.m??Math.max(...T.E.slice(z[0],z[1]+1));let eb=z[1];while(eb>b&&T.E[eb]<m-(T.cl??28))eb--;b=eb;const n=b-a,lo=a+Math.round(0.2*n),hi=a+Math.round(0.75*n),mid=a+n/2;
  const loud=(u,v)=>{let m=-200;for(let f=Math.max(a,u);f<=Math.min(b,v);f++)if(T.F[f]&&T.E[f]>m)m=T.E[f];return m};
  const dip=(u,v)=>{let m=200;for(let f=u;f<=v;f++)m=Math.min(m,T.E[f]);return Math.min(loud(u-12,u-1),loud(v+1,v+12))-m};
  let best=null,run=-1;
  for(let f=lo;f<=hi+1;f++){if(f<=hi&&!T.F[f]){if(run<0)run=f}else if(run>=0){const len=f-run,m=run+(len>>1);let zc=0;for(let k=run;k<f;k++)zc+=T.Z[k];if(len>=3&&(dip(run,f-1)>=10||zc/len>=0.18)){const sc=len-Math.abs(m-mid)/(n||1)*4;if(!best||sc>best.sc)best={m,sc}}run=-1}}
  T.gap=!!best;if(best)return best.m;
  /* no consonant between them (m-, n-, l-, w-, y-, r-): the voice glides from one tone into the next. Find the steepest
     pitch move and cut where it begins (a 1 sliding down into a 3); if that lands too early, the move belongs to the first
     syllable (a falling 4) and the cut goes where it ends */
  const st=f=>T.F[f]?vSt(T.F[f]):NaN,sl=f=>{const x=st(f-2),y=st(f+2);return isNaN(x)||isNaN(y)?0:(y-x)/4};
  let g=-1,gm=0;for(let f=a+Math.round(0.15*n);f<=b-Math.round(0.15*n);f++){const v=Math.abs(sl(f));if(v>gm){gm=v;g=f}}
  if(g<0||gm<0.25)return Math.round(mid);
  const sg=Math.sign(sl(g)),on=f=>sl(f)*sg>=0.3*gm;let o=g;while(o>a&&on(o-1))o--;
  if(o>=a+0.3*n)return Math.min(hi,o);let e=g;while(e<b&&on(e+1))e++;return Math.max(lo,Math.min(hi,e))}
function vxFeat(pts,lv){if(pts.length<3)return null;const L0=pts.map(o=>lv(o.s)),c=Math.floor(L0.length*0.1),L=L0.length-2*c>=3?L0.slice(c,L0.length-c):L0,n=L.length,q=Math.max(1,Math.round(n*0.3)),avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
  return{s:avg(L.slice(0,q)),e:avg(L.slice(-q)),mn:Math.min(...L),mx:Math.max(...L),m:avg(L)}}
function vxJudge(exp,t,M,last){if(!M)return{ok:null,msg:'pas assez de voix mesurée'};const a=exp[0],b=exp[exp.length-1],s=M.s,e=M.e;
  /* a full 3 at the end: judged on how low it sits (its start blends with the syllable before) */
  if(exp.length===3)return M.m<=2.8&&M.mn<=2.3?{ok:true,msg:`part de ${f1(s)}, descend à ${f1(M.mn)}`}:{ok:false,msg:M.m>2.8?`reste trop haut (${f1(M.m)} en moyenne) : le ton 3 doit aller tout en bas`:`ne descend qu'à ${f1(M.mn)} : le ton 3 doit aller tout en bas`};
  /* a half 3 before another syllable: low all along */
  if(a<=2&&M.m>2.6)return{ok:false,msg:`reste à ${f1(M.m)} en moyenne : trop haut, le ton ${t} reste en bas`};
  if(a>=4&&s<3.3)return{ok:false,msg:`démarre à ${f1(s)} : trop bas, le ton ${t} démarre tout en haut`};
  if(a===3&&(s<1.8||s>4.1))return{ok:false,msg:`démarre à ${f1(s)} : ${s>4.1?'trop haut':'trop bas'}, le ton ${t} part du milieu`};
  const dx=b-a,dm=e-s;
  if(dx>=2&&dm<0.5)return{ok:false,msg:`monte de ${f1(Math.max(0,dm))} seulement : il doit monter nettement`};
  if(dx<=-2&&-dm<(b>=3||!last?0.5:0.8))return{ok:false,msg:`descend de ${f1(Math.max(0,-dm))} seulement : il doit chuter nettement`};
  if(dx===0&&a>=4&&(Math.abs(dm)>1.3||e<3.2))return{ok:false,msg:dm<0?`retombe à ${f1(e)} : il doit rester plat, en haut`:`bouge de ${f1(dm)} : il doit rester plat`};
  if(a<=2&&dx<0&&dm>0.6)return{ok:false,msg:`remonte à ${f1(e)} : devant une autre syllabe, il reste en bas`};
  return{ok:true,msg:`${f1(s)} → ${f1(e)}`}}

/* Verdicts that do not depend on a small measurement or calibration error: the features are judged again after shifting the
   whole curve by ±0.3 level and stretching it by ±12 % around 3. If one of these variants gives another verdict, the answer is
   « à la limite » (ok:null, edge:true) instead of a ✓ or ✗ that could be false. */
const VXV=[[0.3,1],[-0.3,1],[0,0.88],[0,1.12],[0.3,0.88],[-0.3,1.12],[0.3,1.12],[-0.3,0.88]];
function vxWarp(M,a,b){if(!M)return M;const o={...M},f=v=>3+a+b*(v-3);for(const k of['s0','s','h','e','m','mn','mx'])if(typeof o[k]==='number')o[k]=f(o[k]);if(M.L)o.low=M.L.filter(v=>f(v)<=2.3).length/M.L.length;return o}
function vxRobust(fn,M){const base=fn(M);if(base.ok===null||(typeof VX_ROBUST!=='undefined'&&!VX_ROBUST))return base;
  for(const[a,b]of VXV){const r=fn(vxWarp(M,a,b));if(r.ok!==null&&r.ok!==base.ok)return{ok:null,edge:true,msg:`à la limite, je ne tranche pas : ${base.ok?r.msg:base.msg}`}}return base}
const vxLv=sc=>st=>Math.max(0.5,Math.min(5.5,1+4*(st-sc.lo)/((sc.hi-sc.lo)||1)));

/* a 3rd tone measured above the speaker's own 1st tone (level 5) is almost always an octave error on a low, creaky voice
   (the tracker reads 210 Hz for 105 Hz): no ✗ then, a « measure doubtful » instead. */
function vxOct(j,t,M){if(String(t)==='3'&&M&&M.m>5&&j.ok!==true)return{ok:null,edge:true,msg:`mesure douteuse : ta voix y est mesurée vers ${f1(Math.min(M.m,7))}, au-dessus de ton 1er ton, ce qui arrive quand une voix grave et grinçante est lue une octave trop haut. Je ne tranche pas.`};return j}
/* a low creaky 3rd tone often breaks into bits; a bit that sits about one octave (9 to 15 semitones) above the low bit and is
   cut off from it (a gap, or a jump of more than 6 semitones between neighbours) is the same low voice read twice too high */
function vxO3(p){if(p.length<4)return p;const runs=[];let r=[p[0]];for(let i=1;i<p.length;i++){if(p[i].f-p[i-1].f<=2&&Math.abs(p[i].s-p[i-1].s)<=6)r.push(p[i]);else{runs.push(r);r=[p[i]]}}runs.push(r);
  if(runs.length<2)return p;const md=a=>vMed(a.map(o=>o.s)),big=runs.filter(r=>r.length>=3);if(!big.length)return p;const base=Math.min(...big.map(md));
  return runs.flatMap(r=>{const d=md(r)-base;return d>=9&&d<=15?r.map(o=>({...o,s:o.s-12,oct:1})):r})}
function vxRow(T,z,w,lv){const c=vxCut(T,z),[[fa,ta],[fb,tb]]=shape(w.k);let p1=vVoiced(T,z[0],c-1),p2=vVoiced(T,c+1,z[1]);if(String(ta)==='3')p1=vxO3(p1);if(String(tb)==='3')p2=vxO3(p2);const M1=vxFeat(p1,lv),M2=vxFeat(p2,lv);
  const j1=vxOct(vxRobust(M=>vxJudge(fa,ta,M),M1),ta,M1),j2=w.k[1]==='0'?{ok:null,msg:'neutre : pas jugé'}:vxOct(vxRobust(M=>vxJudge(fb,tb,M,true),M2),tb,M2);
  const ok=j1.ok===false||j2.ok===false?false:j1.ok===null||(j2.ok===null&&w.k[1]!=='0')?null:true;
  const fix=new Map([...p1,...p2].map(o=>[o.f,o.s]));return{...w,j1,j2,ok,curve:vVoiced(T,z[0],z[1]).map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),lv(fix.get(o.f)??o.s)]),cut:(c-z[0])/Math.max(1,z[1]-z[0])}}
/* a pair, from the raw recording. Pass 1 is the usual, strict measurement. If the 2nd syllable starts with a consonant
   (t, b, sh…) but pass 1 found no consonant gap and under 0.35 s of voice (one syllable's worth; natives: 0.6 to 0.8 s), the 2nd
   syllable was too faint to be seen: the cut then fell inside the 1st syllable and its tail was judged as the 2nd (a 1-3
   "too high" that was really the end of the 1). Pass 2 looks again
   down to 40 dB below the loudest point; if it still finds no gap, the 2nd syllable is not judged at all. */
function vxPick(T,cl){let S=vxSegs(T,0.35);if(!S.length)S=vxSegs(T,0.2);if(!S.length)return null;vxClean(T,S,cl);
  const nv=z=>{let v=0;for(let f=z[0];f<=z[1];f++)if(T.F[f])v++;return v};return S.reduce((a,b)=>nv(b)>nv(a)?b:a)}
const VX_OBS=/^(b|p|d|t|g|k|j|q|x|zh|ch|sh|z|c|s|f|h)$/;
function vxIni2(w){try{const sy=typeof ASR!=='undefined'&&w.py?ASR.parse(w.py):null;return sy&&sy[1]?ASR.split(sy[1][0])[0]:null}catch(e){return null}}
function vxPair(x,sr,R,w,lv){const T=vxTrack(x,sr,R),z=vxPick(T);if(!z)return null;let row=vxRow(T,z,w,lv),Tu=T,zu=z;
  const i2=vxIni2(w);
  let va=z[0],vb=z[1];while(va<vb&&!T.F[va])va++;while(vb>va&&!T.F[vb])vb--;
  if(w.k[1]!=='0'&&i2&&VX_OBS.test(i2)&&!T.gap&&(vb-va+1)*T.hop<0.35){const T2=vxTrack(x,sr,R,0),z2=vxPick(T2,40);let ok2=false;
    if(z2){const r2=vxRow(T2,z2,w,lv);if(T2.gap&&r2.j2&&!/pas assez de voix/.test(r2.j2.msg||'')){row=r2;Tu=T2;zu=z2;ok2=true}}
    if(!ok2){const p=vVoiced(T,z[0],z[1]),[[fa,ta]]=shape(w.k),M1=vxFeat(p,lv),j1=vxOct(vxRobust(M=>vxJudge(fa,ta,M),M1),ta,M1);
      return{...w,j1,j2:{ok:null,miss:true,msg:'je n\'entends presque pas ta 2e syllabe : elle est trop faible ou trop courte pour être mesurée. Prononce-la pleinement, aussi fort que la 1re.'},ok:j1.ok===false?false:null,
        curve:p.map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),lv(o.s)]),cut:1}}}
  /* how much weaker the 2nd syllable is (natives, 3,109 words: 99% under 6 dB, never 20 dB) */
  const c=Math.round(zu[0]+row.cut*Math.max(1,zu[1]-zu[0]));let m1=-200,m2=-200;for(let f=zu[0];f<=zu[1];f++){if(f<c)m1=Math.max(m1,Tu.E[f]);else m2=Math.max(m2,Tu.E[f])}
  const dd=m1-m2;row.weak=dd;if(dd>=20&&row.j2&&w.k[1]!=='0')row.j2={...row.j2,msg:row.j2.msg+` · ta 2e syllabe est ${Math.round(dd)} dB plus faible que la 1re (chez les natifs, presque toujours moins de 6 dB) : ne l'avale pas, garde ta voix jusqu'au bout`};
  return row}
function vxFeat1(pts,lv){if(pts.length<5)return null;const R=pts.map(o=>lv(o.s)),L0=R.map((_,i)=>{const w=R.slice(Math.max(0,i-2),i+3).sort((x,y)=>x-y);return w[w.length>>1]}),c=Math.floor(L0.length*0.08),L=L0.slice(c,L0.length-c),n=L.length,avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const s0=avg(L.slice(0,Math.max(1,Math.round(n*0.12)))),s=avg(L.slice(0,Math.max(1,Math.round(n*0.25)))),e=avg(L.slice(-Math.max(1,Math.round(n*0.2))));let mn=0,mx=0;L.forEach((v,i)=>{if(v<L[mn])mn=i;if(v>L[mx])mx=i});
  const h=avg(L.slice(Math.round(n*0.4),Math.max(Math.round(n*0.4)+1,Math.round(n*0.55))));return{s0,s,h,e,m:avg(L),mn:L[mn],mx:L[mx],imn:mn/(n-1||1),imx:mx/(n-1||1),low:L.filter(v=>v<=2.3).length/n,L}}
function vxJudge1(t,M){if(!M)return{ok:null,msg:'pas assez de voix mesurée'};const{s,e,m,mn,mx}=M,c=v=>f1(Math.min(v,7));
  if(t===1){if(m<3.7)return{ok:false,msg:`se tient à ${c(m)} : trop bas, le ton 1 se tient à la hauteur de ton 妈 (5)`};if(mx-mn>1.6)return{ok:false,msg:`bouge de ${c(mx-mn)} : il doit rester plat`};return{ok:true,msg:`plat, à ${c(m)}`}}
  if(t===2){if((mn<s-0.8&&M.imn<0.6)||(M.s0-mn>=1&&M.imn>=0.3&&M.imn<0.75))return{ok:false,msg:`descend d'abord jusqu'à ${c(Math.max(mn,0.5))} : le ton 2 monte dès le début, sinon il ressemble à un ton 3`};
    if(s>4.1)return{ok:false,msg:`démarre à ${c(s)} : trop haut, il part du milieu (3)`};if(s<1)return{ok:false,msg:`démarre à ${c(s)} : trop bas, il part du milieu (3)`};
    if(e-s<1.2)return{ok:false,msg:`monte de ${c(Math.max(0,e-s))} seulement : il doit monter nettement`};
    if(e>7)return{ok:false,msg:`finit à ${c(e)} : trop haut, il s'arrête vers la hauteur de ton 1 (5)`};return{ok:true,msg:`${c(s)} → ${c(e)}`}}
  if(t===3){if(mn>2.1)return{ok:false,msg:`ne descend qu'à ${c(mn)} : le ton 3 va tout en bas`};
    if(e>5)return{ok:false,msg:`remonte jusqu'à ${c(e)} : trop haut, le ton 3 remonte à peine (vers 4), sinon il ressemble à un ton 2`};
    if(M.low<0.3)return{ok:false,msg:`reste trop peu de temps en bas : le ton 3 s'attarde en bas`};return{ok:true,msg:`descend à ${c(mn)}`}}
  if(mx-s>1&&M.imx<0.6)return{ok:false,msg:`monte d'abord jusqu'à ${c(mx)} : le ton 4 attaque directement en haut`};
  if(s<4)return{ok:false,msg:`démarre à ${c(s)} : trop bas, il attaque en haut`};if(s-e<0.8)return{ok:false,msg:`chute de ${c(Math.max(0,s-e))} seulement : il tombe jusqu'en bas`};return{ok:true,msg:`${c(s)} → ${c(e)}`}}
function shape(k){const a=+k[0],b=+k[1];
  const f={1:[5,5],2:[3,5],3:b===3?[3,5]:[2,1],4:b===4?[5,3]:[5,1]}[a];
  const s=b===0?[[0,0,0,2,3,4,1][a+2]||2]:{1:[5,5],2:[3,5],3:[2,1,4],4:[5,1]}[b];
  return[[f,a===3&&b===3?2:a],[s,b]]}
const lab=k=>k[0]+'-'+(k[1]==='0'?'N':k[1]);
const TD={1:'plat, haut →',2:'monte ↗',3:'bas, au fond ↘',4:'chute ↘'};
const TDX=t=>t==='3'?'<span style="display:block;font-weight:400;font-size:12px;opacity:.8;margin-top:2px">remonte parfois</span>':'';