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
/* Thresholds measured on native voices (tests/valider.mjs, which writes the two tables below from ALL the native voices).
   For each feature checked: [beyond this, « à la limite »: 2.5 % of natives go there; beyond this, ✗: past the most extreme
   native (0.5 %) plus a margin]. Pairs: VXT[position][tone][neighbour], the neighbour grouped (VXG) or « * » (all) when a
   cell had under 100 examples. Single syllables: VXT1[tone]. `var` so the test harness can swap them. */
var VXT={"1":{"1":{"1":{"m<":[3.95,3.57],"d<":[-0.53,-1.08],"d>":[0.17,0.85],"g":{"s":[5.27,0.61],"e":[5.09,0.69],"mn":[4.87,0.76],"mx":[5.39,0.53]}},"2":{"m<":[4.18,3.36],"d<":[-1.63,-4.6],"d>":[0.24,0.82],"g":{"s":[5.5,0.52],"e":[5.5,0.52],"mn":[5.5,0.52],"mx":[5.5,0.52]}},"3":{"m<":[4.4,2.15],"d<":[-1.88,-2.49],"d>":[0.31,0.98],"g":{"s":[5.5,0.52],"e":[5.5,0.52],"mn":[5.5,0.52],"mx":[5.5,0.52]}},"4":{"m<":[4.69,4.37],"d<":[-0.61,-1.57],"d>":[0.19,0.83],"g":{"s":[5.5,0.52],"e":[5.5,0.52],"mn":[5.5,0.52],"mx":[5.5,0.52]}},"*":{"m<":[4.03,3.17],"d<":[-0.99,-2.46],"d>":[0.23,0.92],"g":{"s":[5.5,0.52],"e":[5.5,0.52],"mn":[5.5,0.52],"mx":[5.5,0.52]}}},"2":{"1":{"s>":[3.66,4.4],"s<":[0.9,0.25],"d<":[0.81,-0.14],"g":{"s":[2.29,0.69],"e":[4.1,0.78],"mn":[2.11,0.71],"mx":[4.34,0.77]}},"2":{"s>":[3.96,5.11],"s<":[0.99,0.66],"d<":[0.09,-1.93],"g":{"s":[2.48,0.73],"e":[4.63,0.81],"mn":[2.23,0.74],"mx":[5.16,0.71]}},"3":{"s>":[4.45,4.91],"s<":[1.18,0.29],"d<":[0.17,-1.6],"g":{"s":[2.68,0.7],"e":[5.01,0.82],"mn":[2.34,0.75],"mx":[5.5,0.52]}},"4":{"s>":[3.81,4.48],"s<":[0.87,0.48],"d<":[0.96,-0.45],"g":{"s":[2.3,0.76],"e":[4.71,1],"mn":[2.12,0.76],"mx":[5.25,0.62]}},"*":{"s>":[4.05,4.76],"s<":[0.94,0.4],"d<":[0.32,-1.47],"g":{"s":[2.42,0.75],"e":[4.63,0.95],"mn":[2.21,0.75],"mx":[5.17,0.7]}}},"3":{"1":{"m>":[3.09,3.58],"d>":[-0.09,0.7],"g":{"s":[2.49,0.74],"e":[1.4,0.69],"mn":[1.26,0.68],"mx":[2.84,0.78]}},"2":{"m>":[3.13,3.58],"d>":[0.11,0.72],"g":{"s":[2.41,0.85],"e":[1.33,0.68],"mn":[1.2,0.66],"mx":[2.95,0.78]}},"4":{"m>":[3.82,5.04],"d>":[2.77,3.62],"g":{"s":[2.49,0.8],"e":[1.63,0.97],"mn":[1.26,0.68],"mx":[3.3,1.18]}},"*":{"m>":[3.5,4.15],"d>":[2.35,3.39],"g":{"s":[2.47,0.79],"e":[1.46,0.75],"mn":[1.24,0.68],"mx":[3.01,0.86]}}},"4":{"1":{"s<":[2.46,0.64],"d>":[-0.12,0.73],"g":{"s":[5.14,0.7],"e":[1.86,0.77],"mn":[1.63,0.74],"mx":[5.5,0.52]}},"2":{"s<":[1.44,0.21],"d>":[0,0.61],"g":{"s":[5.49,0.52],"e":[1.87,0.88],"mn":[1.51,0.78],"mx":[5.5,0.52]}},"3":{"s<":[1.81,0.43],"d>":[-0.14,0.5],"g":{"s":[5.5,0.52],"e":[1.85,1.01],"mn":[1.48,0.85],"mx":[5.5,0.52]}},"4":{"s<":[1.64,0.74],"d>":[0.52,3.09],"g":{"s":[5.38,0.53],"e":[2.49,1.18],"mn":[1.99,0.77],"mx":[5.5,0.52]}},"*":{"s<":[1.63,0.37],"d>":[0,1.96],"g":{"s":[5.44,0.52],"e":[1.99,0.96],"mn":[1.64,0.83],"mx":[5.5,0.52]}}}},"2":{"1":{"1":{"m<":[3.59,1.48],"d<":[-0.39,-1.08],"d>":[0.17,1.52],"g":{"s":[4.94,0.68],"e":[4.81,0.72],"mn":[4.71,0.73],"mx":[5.09,0.72]}},"2":{"m<":[3.43,2.91],"d<":[-0.35,-0.97],"d>":[0.3,0.88],"g":{"s":[4.93,0.73],"e":[4.86,0.76],"mn":[4.74,0.76],"mx":[5.04,0.76]}},"3":{"m<":[3.01,1.65],"d<":[-0.31,-0.89],"d>":[0.39,1.38],"g":{"s":[4.63,0.72],"e":[4.65,0.8],"mn":[4.51,0.77],"mx":[4.83,0.8]}},"4":{"m<":[1.79,0.41],"d<":[-0.32,-0.97],"d>":[0.75,2.69],"g":{"s":[4.14,0.82],"e":[4.19,0.77],"mn":[4,0.8],"mx":[4.32,0.81]}},"*":{"m<":[2.75,1.07],"d<":[-0.34,-1.04],"d>":[0.33,1.7],"g":{"s":[4.68,0.8],"e":[4.63,0.81],"mn":[4.5,0.82],"mx":[4.87,0.82]}}},"2":{"1":{"s>":[3.22,5.85],"s<":[0.02,-0.25],"d<":[0.61,-3.05],"g":{"s":[1.41,0.75],"e":[3.27,0.72],"mn":[1.21,0.67],"mx":[3.64,0.68]}},"2":{"s>":[3.92,5.51],"s<":[0.03,-0.25],"d<":[0.17,-1.78],"g":{"s":[1.55,0.75],"e":[3.49,0.72],"mn":[1.4,0.71],"mx":[3.87,0.77]}},"3":{"s>":[3.81,4.24],"s<":[0.17,-0.17],"d<":[0.74,-0.02],"g":{"s":[1.68,0.8],"e":[3.86,0.71],"mn":[1.5,0.71],"mx":[4.28,0.76]}},"4":{"s>":[2.69,3.67],"s<":[0,-0.25],"d<":[0.52,-0.86],"g":{"s":[1.28,0.71],"e":[3.27,0.68],"mn":[1.13,0.72],"mx":[3.7,0.63]}},"*":{"s>":[3.52,5.05],"s<":[0.02,-0.25],"d<":[0.49,-1.7],"g":{"s":[1.45,0.75],"e":[3.45,0.75],"mn":[1.28,0.71],"mx":[3.8,0.75]}}},"3":{"1":{"m>":[4.45,4.87],"mn>":[4.04,4.46],"g":{"s":[1.94,1.29],"e":[2.36,1.35],"mn":[1.4,0.99],"mx":[3.03,1.17]}},"2":{"m>":[4.22,5.07],"mn>":[4,4.76],"g":{"s":[1.92,1.35],"e":[2.7,1.2],"mn":[1.39,1.04],"mx":[3.19,1.07]}},"4":{"m>":[4.08,4.74],"mn>":[3.86,4.29],"g":{"s":[1.23,0.87],"e":[2.12,1.39],"mn":[0.95,0.83],"mx":[2.88,1.15]}},"*":{"m>":[4.23,4.9],"mn>":[3.97,4.54],"g":{"s":[1.56,1.11],"e":[2.38,1.39],"mn":[1.14,0.99],"mx":[2.95,1.13]}}},"4":{"1":{"s<":[0.54,-0.05],"d>":[0.6,1.57],"g":{"s":[4.6,1.29],"e":[2.28,0.9],"mn":[1.92,0.82],"mx":[5.14,0.73]}},"2":{"s<":[0.99,0.07],"d>":[0.53,1.38],"g":{"s":[4.99,0.91],"e":[2.47,1.14],"mn":[2.05,1.01],"mx":[5.5,0.52]}},"3":{"s<":[0.66,-0.25],"d>":[0.72,1.4],"g":{"s":[4.29,1.26],"e":[2.16,0.8],"mn":[1.81,0.81],"mx":[4.69,1.27]}},"4":{"s<":[0.81,0.28],"d>":[1.3,2.57],"g":{"s":[3.71,1.13],"e":[2.19,0.89],"mn":[1.73,0.75],"mx":[4.14,1.05]}},"*":{"s<":[0.71,-0.21],"d>":[0.78,1.97],"g":{"s":[4.33,1.45],"e":[2.26,0.9],"mn":[1.88,0.84],"mx":[4.87,1.06]}}}}};
var VXT1={"1":{"m<":[3.48,2.95],"r>":[1.63,2.87],"g":{"s":[5.04,0.75],"e":[5.16,0.75],"mn":[4.83,0.75],"mx":[5.35,0.8],"imn":[0.19,0.29]}},"2":{"dip>":[1.35,2.48],"s>":[4.14,4.72],"s<":[0.75,0.11],"d<":[1.12,-0.34],"e>":[6.88,7.56],"g":{"s":[2.46,0.76],"e":[4.95,0.84],"mn":[2.24,0.83],"mx":[5.37,0.83],"imn":[0.17,0.17]}},"3":{"mn>":[2.83,4.57],"s>":[4.58,5.18],"e>":[6.04,7.13],"low<":[0,-0.5],"g":{"s":[2.12,0.95],"e":[2.51,1],"mn":[0.82,0.81],"mx":[3.34,0.96],"imn":[0.43,0.17]}},"4":{"pre>":[1.35,2.61],"s<":[3.34,1.33],"d>":[1.23,3.22],"g":{"s":[5.98,1.08],"e":[3.72,2.75],"mn":[3.12,2.76],"mx":[6.23,0.99],"imn":[0.94,0.15]}}};
var VXL=null;
/* typical value and spread of a few features per tone (VXT…g): a curve already « à la limite » for the asked tone that is far
   likelier under another tone's natives (log-likelihood ratio above VXL) is a ✗: it is heard as that other tone. A curve
   inside every native bound is never turned into a ✗ this way. */
function vxLL(G,M){let l=0;for(const k in G){const[m,sd]=G[k],z=Math.min(4,Math.abs(vxF(M,k)-m)/sd);l-=0.5*z*z+Math.log(sd)}return l}
/* features derived from the measured ones: d = rise (end − start), r = spread, dip = fall before the lowest point of a 2,
   pre = rise before the highest point of a 4 */
function vxF(M,k){return k==='d'?M.e-M.s:k==='r'?M.mx-M.mn:k==='dip'?(M.imn<0.75?Math.max(M.s0,M.s)-M.mn:0):k==='pre'?(M.imx<0.6?M.mx-M.s:0):M[k]}
const vxA=v=>f1(Math.max(0,Math.abs(v)));
/* what each tone is checked on: [feature, wrong direction, advice] */
const VXC={1:{1:[['m','<',v=>`se tient à ${f1(v)} : trop bas, le ton 1 reste en haut`],['d','<',v=>`retombe de ${vxA(v)} : il doit rester plat, en haut`],['d','>',v=>`monte de ${vxA(v)} : il doit rester plat`]],
  2:[['s','>',v=>`démarre à ${f1(v)} : trop haut, le ton 2 part du milieu`],['s','<',v=>`démarre à ${f1(v)} : trop bas, le ton 2 part du milieu`],['d','<',v=>`monte de ${f1(Math.max(0,v))} seulement : il doit monter nettement`]],
  3:[['m','>',v=>`reste à ${f1(v)} en moyenne : trop haut, devant une autre syllabe le ton 3 reste en bas`],['d','>',v=>`remonte de ${vxA(v)} : devant une autre syllabe, le ton 3 reste en bas`]],
  4:[['s','<',v=>`démarre à ${f1(v)} : trop bas, le ton 4 démarre tout en haut`],['d','>',v=>`descend de ${f1(Math.max(0,-v))} seulement : il doit chuter nettement`]]},
 2:{1:[['m','<',v=>`se tient à ${f1(v)} : trop bas, le ton 1 reste en haut`],['d','<',v=>`retombe de ${vxA(v)} : il doit rester plat, en haut`],['d','>',v=>`monte de ${vxA(v)} : il doit rester plat`]],
  2:[['s','>',v=>`démarre à ${f1(v)} : trop haut, le ton 2 part du milieu`],['s','<',v=>`démarre à ${f1(v)} : trop bas, le ton 2 part du milieu`],['d','<',v=>`monte de ${f1(Math.max(0,v))} seulement : il doit monter nettement`]],
  3:[['m','>',v=>`reste trop haut (${f1(v)} en moyenne) : le ton 3 doit aller tout en bas`],['mn','>',v=>`ne descend qu'à ${f1(v)} : le ton 3 doit aller tout en bas`]],
  4:[['s','<',v=>`démarre à ${f1(v)} : trop bas, le ton 4 démarre tout en haut`],['d','>',v=>`descend de ${f1(Math.max(0,-v))} seulement : il doit chuter nettement`]]}};
/* neighbour families: before a syllable that starts high (1, 4) or low (2, 3); after one that ends high (1, 2) or low (3, 4) */
const VXG={1:{1:'H',4:'H',2:'B',3:'B',0:'N'},2:{1:'H',2:'H',3:'B',4:'B'}};
/* checks M against the native bounds C: ✗ past a ✗ bound, « à la limite » past a limit bound, else ✓ */
function vxRule(spec,C,M,ok,t0,alt){const f={s:M.s,e:M.e,m:M.m,mn:M.mn,mx:M.mx};let lim=null;for(const[k]of spec)f[k]=vxF(M,k);if(!C)return{ok:null,msg:'pas de référence native pour ce cas : je ne tranche pas',f};
  for(const[k,dir,msg]of spec){const v=f[k],b=C[k+dir];if(!b)continue;
    if(dir==='<'?v<b[1]:v>b[1])return{ok:false,msg:msg(v)+' (au-delà de ce que font les voix natives)',f};
    if(!lim&&(dir==='<'?v<b[0]:v>b[0]))lim=msg(v)}
  if(lim&&VXL!=null&&C.g&&alt){const l0=vxLL(C.g,M);let bt=null,bl=-Infinity;for(const[t2,G]of alt)if(G){const l=vxLL(G,M);if(l>bl){bl=l;bt=t2}}
    if(bt&&bl-l0>VXL)return{ok:false,msg:`${f1(M.s)} → ${f1(M.e)} : ta courbe ressemble nettement plus à un ton ${bt} qu'à un ton ${t0} (comparée aux voix natives) · ${lim}`,f}}
  return lim?{ok:null,edge:true,msg:`à la limite, je ne tranche pas : ${lim} (quelques natifs le font aussi)`,f}:{...ok,f}}
const vxCell=(pos,t,nb)=>{const T=(VXT[pos]||{})[t]||{};return T[nb]||T[VXG[pos][nb]]||T['*']};
function vxJudge(exp,t,M,last,nb){if(!M)return{ok:null,msg:'pas assez de voix mesurée'};const pos=last?2:1,C=vxCell(pos,t,nb);
  /* the other tones it could be heard as, in the same place (a 3 before a 3 is said as a 2) */
  const alt=[1,2,3,4].filter(u=>u!=t&&!(pos===1&&u===3&&nb==3)).map(u=>[u,(vxCell(pos,u,nb)||{}).g]);
  return vxRule(VXC[pos][t]||[],C,M,{ok:true,msg:pos===2&&String(t)==='3'?`part de ${f1(M.s)}, descend à ${f1(M.mn)}`:`${f1(M.s)} → ${f1(M.e)}`},t,alt)}

/* Verdicts that do not depend on a small measurement or calibration error: the features are judged again after shifting the
   whole curve by ±0.3 level and stretching it by ±12 % around 3. If one of these variants gives another verdict, the answer is
   « à la limite » (ok:null, edge:true) instead of a ✓ or ✗ that could be false. A ✗ must stay a ✗ under every variant (a small
   calibration error must never make one); a ✓ only gives way to a variant that would be ✗. */
const VXV=[[0.3,1],[-0.3,1],[0,0.88],[0,1.12],[0.3,0.88],[-0.3,1.12],[0.3,1.12],[-0.3,0.88]];
function vxWarp(M,a,b){if(!M)return M;const o={...M},f=v=>3+a+b*(v-3);for(const k of['s0','s','h','e','m','mn','mx'])if(typeof o[k]==='number')o[k]=f(o[k]);if(M.L)o.low=M.L.filter(v=>f(v)<=2.3).length/M.L.length;return o}
function vxRobust(fn,M){const base=fn(M);if(base.ok===null||(typeof VX_ROBUST!=='undefined'&&!VX_ROBUST))return base;
  for(const[a,b]of VXV){const r=fn(vxWarp(M,a,b));if(r.ok!==base.ok&&(r.ok!==null||base.ok===false))return{...base,ok:null,edge:true,msg:`à la limite, je ne tranche pas : ${(base.ok?r.msg:base.msg).replace(/ \(au-delà[^)]*\)/,'')}`}}return base}
const vxLv=sc=>st=>Math.max(0.5,Math.min(5.5,1+4*(st-sc.lo)/((sc.hi-sc.lo)||1)));

/* a 3rd tone measured above the speaker's own 1st tone (level 5) is almost always an octave error on a low, creaky voice
   (the tracker reads 210 Hz for 105 Hz): no ✗ then, a « measure doubtful » instead. */
function vxOct(j,t,M){if(String(t)==='3'&&M&&M.m>5&&j.ok!==true)return{ok:null,edge:true,msg:`mesure douteuse : ta voix y est mesurée vers ${f1(Math.min(M.m,7))}, au-dessus de ton 1er ton, ce qui arrive quand une voix grave et grinçante est lue une octave trop haut. Je ne tranche pas.`};return j}
/* a low creaky 3rd tone often breaks into bits; a bit that sits about one octave (9 to 15 semitones) above the low bit and is
   cut off from it (a gap, or a jump of more than 6 semitones between neighbours) is the same low voice read twice too high */
function vxO3(p){if(p.length<4)return p;const runs=[];let r=[p[0]];for(let i=1;i<p.length;i++){if(p[i].f-p[i-1].f<=2&&Math.abs(p[i].s-p[i-1].s)<=6)r.push(p[i]);else{runs.push(r);r=[p[i]]}}runs.push(r);
  if(runs.length<2)return p;const md=a=>vMed(a.map(o=>o.s)),big=runs.filter(r=>r.length>=3);if(!big.length)return p;const base=Math.min(...big.map(md));
  return runs.flatMap(r=>{const d=md(r)-base;return d>=9&&d<=15?r.map(o=>({...o,s:o.s-12,oct:1})):r})}
/* the reverse slip: a stretch read one octave too LOW (at the onset or where the voice turns creaky, the wave repeats every
   2 periods and the octave check halves the pitch). A voice cannot jump 9 to 15 semitones in a few hundredths of a second:
   at such a jump between two stretches, the lower one is lifted back by an octave. Not for a 3rd tone, whose creaky bottom is
   real (vxO3 handles it). Natives (8 single-syllable voices): 4th tones that seemed to « monter d'abord » went from 48 to 21. */
function vxO2(p){if(p.length<4)return p;const runs=[];let r=[p[0]];for(let i=1;i<p.length;i++){if(p[i].f-p[i-1].f<=2&&Math.abs(p[i].s-p[i-1].s)<=6)r.push(p[i]);else{runs.push(r);r=[p[i]]}}runs.push(r);
  if(runs.length<2)return p;const md=a=>vMed(a.map(o=>o.s)),up=r=>r.map(o=>({...o,s:o.s+12,oct:1}));
  for(let k=0;k<runs.length;k++)for(let i=0;i+1<runs.length;i++){const a=runs[i],b=runs[i+1];if(b[0].f-a[a.length-1].f>10)continue;const d=md(b.slice(0,3))-md(a.slice(-3));
    if(d>=9&&d<=15)runs[i]=up(a);else if(-d>=9&&-d<=15)runs[i+1]=up(b)}
  return runs.flat()}
const vxOx=(p,t)=>String(t)==='3'?vxO3(p):vxO2(p);
function vxRow(T,z,w,lv){const c=vxCut(T,z),[[fa,ta],[fb,tb]]=shape(w.k);let p1=vVoiced(T,z[0],c-1),p2=vVoiced(T,c+1,z[1]);p1=vxOx(p1,ta);p2=vxOx(p2,tb);const M1=vxFeat(p1,lv),M2=vxFeat(p2,lv);
  const j1=vxOct(vxRobust(M=>vxJudge(fa,ta,M,false,w.k[1]),M1),ta,M1),j2=w.k[1]==='0'?{ok:null,msg:'neutre : pas jugé'}:vxOct(vxRobust(M=>vxJudge(fb,tb,M,true,ta),M2),tb,M2);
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
    if(!ok2){const[[fa,ta]]=shape(w.k),p=vxOx(vVoiced(T,z[0],z[1]),ta),M1=vxFeat(p,lv),j1=vxOct(vxRobust(M=>vxJudge(fa,ta,M,false,w.k[1]),M1),ta,M1);
      return{...w,j1,j2:{ok:null,miss:true,msg:'je n\'entends presque pas ta 2e syllabe : elle est trop faible ou trop courte pour être mesurée. Prononce-la pleinement, aussi fort que la 1re.'},ok:j1.ok===false?false:null,
        curve:p.map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),lv(o.s)]),cut:1}}}
  /* how much weaker the 2nd syllable is (natives, 3,109 words: 99% under 6 dB, never 20 dB) */
  const c=Math.round(zu[0]+row.cut*Math.max(1,zu[1]-zu[0]));let m1=-200,m2=-200;for(let f=zu[0];f<=zu[1];f++){if(f<c)m1=Math.max(m1,Tu.E[f]);else m2=Math.max(m2,Tu.E[f])}
  const dd=m1-m2;row.weak=dd;if(dd>=20&&row.j2&&w.k[1]!=='0')row.j2={...row.j2,msg:row.j2.msg+` · ta 2e syllabe est ${Math.round(dd)} dB plus faible que la 1re (chez les natifs, presque toujours moins de 6 dB) : ne l'avale pas, garde ta voix jusqu'au bout`};
  return row}
function vxFeat1(pts,lv){if(pts.length<5)return null;const R=pts.map(o=>lv(o.s)),L0=R.map((_,i)=>{const w=R.slice(Math.max(0,i-2),i+3).sort((x,y)=>x-y);return w[w.length>>1]}),c=Math.floor(L0.length*0.08),L=L0.slice(c,L0.length-c),n=L.length,avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const s0=avg(L.slice(0,Math.max(1,Math.round(n*0.12)))),s=avg(L.slice(0,Math.max(1,Math.round(n*0.25)))),e=avg(L.slice(-Math.max(1,Math.round(n*0.2))));let mn=0,mx=0;L.forEach((v,i)=>{if(v<L[mn])mn=i;if(v>L[mx])mx=i});
  const h=avg(L.slice(Math.round(n*0.4),Math.max(Math.round(n*0.4)+1,Math.round(n*0.55))));return{s0,s,h,e,m:avg(L),mn:L[mn],mx:L[mx],imn:mn/(n-1||1),imx:mx/(n-1||1),low:L.filter(v=>v<=2.3).length/n,L}}
const VXC1={1:[['m','<',v=>`se tient à ${f1(v)} : trop bas, le ton 1 se tient à la hauteur de ton 妈 (5)`],['r','>',v=>`bouge de ${f1(v)} : il doit rester plat`]],
  2:[['dip','>',v=>`descend d'abord de ${f1(v)} : le ton 2 monte dès le début, sinon il ressemble à un ton 3`],['s','>',v=>`démarre à ${f1(v)} : trop haut, il part du milieu (3)`],['s','<',v=>`démarre à ${f1(v)} : trop bas, il part du milieu (3)`],['d','<',v=>`monte de ${f1(Math.max(0,v))} seulement : il doit monter nettement`],['e','>',v=>`finit à ${f1(Math.min(v,7))} : trop haut, il s'arrête vers la hauteur de ton 1 (5)`]],
  3:[['mn','>',v=>`ne descend qu'à ${f1(Math.min(v,7))} : le ton 3 va tout en bas`],['s','>',v=>`démarre à ${f1(Math.min(v,7))} : trop haut, le ton 3 part du milieu (2 à 3) avant de descendre`],['e','>',v=>`remonte jusqu'à ${f1(Math.min(v,7))} : trop haut, le ton 3 remonte à peine, sinon il ressemble à un ton 2`],['low','<',v=>`reste trop peu de temps en bas : le ton 3 s'attarde en bas`]],
  4:[['pre','>',v=>`monte d'abord de ${f1(v)} : le ton 4 attaque directement en haut`],['s','<',v=>`démarre à ${f1(v)} : trop bas, il attaque en haut`],['d','>',v=>`chute de ${f1(Math.max(0,-v))} seulement : il tombe jusqu'en bas`]]};
function vxJudge1(t,M){if(!M)return{ok:null,msg:'pas assez de voix mesurée'};const c=v=>f1(Math.min(v,7));
  return vxRule(VXC1[t],VXT1[t],M,{ok:true,msg:t===1?`plat, à ${c(M.m)}`:t===3?`descend à ${c(M.mn)}`:`${c(M.s)} → ${c(M.e)}`},t,[1,2,3,4].filter(u=>u!=t).map(u=>[u,(VXT1[u]||{}).g]))}
/* the speaker's pitch range for the tracker, from the calibration: from 1.5 times below the bottom of the glides to 2 semitones
   above their top, so that a harmonic cannot be taken for the pitch. Shared by Mes tons and the series page. */
function vxRange(c){if(!c||c.lo==null||c.hi==null)return null;const hz=s=>100*Math.pow(2,s/12);return{lo:Math.max(55,hz(Math.min(c.lo,c.slo??c.lo))/1.5),hi:Math.min(500,hz(Math.max(c.hi,c.shi??c.hi)+2))}}
/* one syllable alone (Tons seuls), from the raw recording at sr, with the speaker's range R and scale sc: the same judge for
   Mes tons and the series page */
function vxSyl(x,sr,R,sc,t){const T=vxTrack(x,sr,R),z=vxPick(T);if(!z)return{err:'vide'};
  const lv=st=>Math.max(-1,Math.min(8,1+4*(st-sc.lo)/((sc.hi-sc.lo)||1))),P=vxOx(vVoiced(T,z[0],z[1]),t),M=vxFeat1(P,lv);let j=vxRobust(M=>vxJudge1(t,M),M);
  j=vxOct(j,t,M);
  /* a low 3rd often turns creaky in its trough (the advice given to learners, and what natives do): the voice goes on but its pitch
     cannot be measured there. Then the 3rd is judged on what can be measured: where it starts and how high it comes back. */
  if(P.length>1&&t===3&&M){let hole=0;for(let f=P[0].f;f<=P[P.length-1].f;f++)if(!T.F[f]&&T.E[f]>=z.m-28)hole++;
    if(hole>0.25*(P[P.length-1].f-P[0].f+1)){const c=v=>f1(Math.min(v,7));
      j=vxOct(vxRobust(M=>vxRule(VXC1[3].filter(([k])=>k==='e'||k==='s'),VXT1[3],M,{ok:true,msg:`part de ${c(M.s)} et descend jusque dans la voix grinçante (le bas grince : c'est normal, il n'est juste pas mesurable)`}),M),t,M)}}
  if(P.length&&(t===3||t===4)){let eb=z[1];while(eb>z[0]&&T.E[eb]<z.m-28)eb--;const a=P[0].f,b=P[P.length-1].f;if(eb-b>0.25*(eb-a)){
    if(t===4&&j.ok===false&&/^chute de/.test(j.msg))j={ok:true,msg:`part de ${f1(Math.min(M.s,7))}, puis ta voix devient grinçante en tombant : la chute continue là où elle n'est plus mesurable`};
    else j.msg+=' · la fin, en voix grinçante, n\'est pas mesurable : c\'est normal en bas de la voix'}}
  return{j,curve:P.map(o=>[(o.f-z[0])/Math.max(1,z[1]-z[0]),lv(o.s)])}}
function shape(k){const a=+k[0],b=+k[1];
  const f={1:[5,5],2:[3,5],3:b===3?[3,5]:[2,1],4:b===4?[5,3]:[5,1]}[a];
  const s=b===0?[[0,0,0,2,3,4,1][a+2]||2]:{1:[5,5],2:[3,5],3:[2,1,4],4:[5,1]}[b];
  return[[f,a===3&&b===3?2:a],[s,b]]}
const lab=k=>k[0]+'-'+(k[1]==='0'?'N':k[1]);
const TD={1:'plat, haut →',2:'monte ↗',3:'bas, au fond ↘',4:'chute ↘'};
const TDX=t=>t==='3'?'<span style="display:block;font-weight:400;font-size:12px;opacity:.8;margin-top:2px">remonte parfois</span>':'';