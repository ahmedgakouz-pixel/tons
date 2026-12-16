'use strict';
/* « Point rapide »: the recent results as plain text, to paste to Claude. Loaded by index.html (Accueil) and pt.html (Suivi).
   Everything that counts answers lives here once (mtStats, mtConf, mtReg, mtValid): the Suivi page and its
   « Copier le résumé pour Claude » call the same functions, so both texts always give the same figures.
   S = the series journal (tons-v1), M = Mes tons' own state (mestons-v1). Nothing here writes to localStorage.

   Fields of S.days[day] added in version 18 (additive: older days simply do not have them, older versions ignore them):
     ser   [{t,e,l,m,g,n,o,v}]  one entry per Ear series and level: start and end (ms), level id, m = 'duel' or '', g = answers right,
                                n = answers, o = 1 once finished, v = {voice: answers}
     percn {key:[right,total]}  like perc, only the answers heard in a native voice
     pos   {a1..a4,b1..b4:[right,total]}  Production, measured first tries, syllable by syllable (tone as pronounced: 3-3 counts as 2-3)
     posw  words behind pos     lim  first tries « à la limite »
   and of M.days[day]: snd {word:[right,total]} (Consonnes et voyelles), last {'snd:word' or 'phrases:word':[time,1 or 0]} */
const mtDay=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const mtAdd=(id,n)=>{const[y,m,d]=id.split('-').map(Number);return mtDay(new Date(y,m-1,d+n))};
const MT_NAT=['tp','tpw','nw','nwm'];
const mtSum=(o,i)=>{let n=0;for(const k in o||{})n+=o[k][i];return n};

/* ---------- counting, shared with the Suivi page ---------- */
/* answers per key over the last `days` days, today included */
function mtStats(S,mode,days,td=mtDay()){const out={},ls=mtAdd(td,1-days);
  for(const id in S.days){if(id<ls)continue;const m=S.days[id][mode]||{};for(const k in m){const o=out[k]||(out[k]=[0,0]);o[0]+=m[k][0];o[1]+=m[k][1]}}return out}
function mtConf(S,days,td=mtDay()){const out={},ls=mtAdd(td,1-days);
  for(const id in S.days){if(id<ls)continue;const c=S.days[id].conf||{};for(const k in c)out[k]=(out[k]||0)+c[k]}return out}
/* regularity: a day counts as soon as it holds an answer of that kind (any level or mode, imported days too), not only a finished series;
   today counts once it has one, otherwise the 7 days end yesterday (a day not started yet is not a missed one) */
function mtReg(S,ms,td=mtDay()){const has=id=>ms.some(m=>mtSum((S.days[id]||{})[m],1)>0),o=has(td)?0:1;let n=0;for(let i=o;i<o+7;i++)if(has(mtAdd(td,-i)))n++;return n}
/* a single tone is validated when its last 3 first tries are right */
const mtValid=a=>{a=a||[];return a.length>=3&&a.slice(-3).every(Boolean)};
const mtRun=a=>{a=a||[];let r=0;for(let i=a.length-1;i>=0&&a[i];i--)r++;return r};

/* ---------- recording (changes the day object it is given; the caller saves) ---------- */
/* one Ear answer. A new entry starts at another level or mode, after a finished series, or after a 20-minute break */
function mtSerie(d,{l,m,ok,v,key,now}){const L=d.ser||(d.ser=[]);let s=L[L.length-1];
  if(!s||s.o||s.l!==l||s.m!==m||now-s.e>20*6e4)L.push(s={t:now,e:now,l,m,g:0,n:0,v:{}});
  s.e=now;s.n++;if(ok)s.g++;if(v)s.v[v]=(s.v[v]||0)+1;
  if(MT_NAT.includes(v)){const p=d.percn||(d.percn={}),c=p[key]||(p[key]=[0,0]);c[0]+=ok?1:0;c[1]++}}
function mtSerieEnd(d){const s=d&&d.ser&&d.ser[d.ser.length-1];if(s)s.o=1}
const mtTone=(k,i)=>k==='33'&&!i?'2':k[i];
/* first try of a measured word: row = the judge's result, k = tone pair; counted = it also went to pchk */
function mtPos(d,k,row,counted){const p=d.pos||(d.pos={}),two=k[1]!=='0',edge=!!(row.j1.edge||(two&&row.j2&&row.j2.edge));
  const add=(key,j)=>{if(!j||(j.ok!==true&&j.ok!==false))return;const c=p[key]||(p[key]=[0,0]);c[0]+=j.ok?1:0;c[1]++};
  add('a'+mtTone(k,0),row.j1);if(two)add('b'+k[1],row.j2);
  d.lim=(d.lim||0)+(edge?1:0);d.posw=(d.posw||0)+(counted?1:0)}

/* ---------- the text ---------- */
const MT_LV=[['0','Niveau 0, duels de syllabes',/^d\d\d$/],['4','Niveau 0+, syllabe isolée',/^s\d$/],['1d','Niveau 1, 1re syllabe, duel',/^e\d$/],['1','Niveau 1, 1re syllabe, 4 choix',/^a\d$/],['2','Niveau 2, 2e syllabe',/^b\d$/],['3','Niveau 3, paire complète',/^\d\d$/]];
const mtR=c=>`${c[0]}/${c[1]} (${Math.round(100*c[0]/c[1])} %)`;
const mtSub=(st,re)=>{const o={};for(const k in st)if(re.test(k)&&st[k][1])o[k]=st[k];return o};
const mtTot=o=>[mtSum(o,0),mtSum(o,1)];
const mtN=t=>t==='0'?'neutre':t;
/* totals by tone, from keys → tone */
function mtBy(o,f,ts){const r={};for(const k in o){const t=f(k),c=r[t]||(r[t]=[0,0]);c[0]+=o[k][0];c[1]+=o[k][1]}
  return ts.filter(t=>r[t]).map(t=>`${t==='0'?'neutre':'ton '+t} ${mtR(r[t])}`).join(' · ')}
const T4=['1','2','3','4'],T5=[...T4,'0'];
function mtTones(id,o){if(id==='0')return'par paire : '+Object.keys(o).sort().map(k=>`${k[1]}↔${k[2]} ${mtR(o[k])}`).join(' · ');
  if(id==='3')return`selon le ton de la 1re syllabe : ${mtBy(o,k=>k[0],T4)}\n    selon le ton de la 2e : ${mtBy(o,k=>k[1],T5)}`;
  return'par ton : '+mtBy(o,k=>k[1],T5)}
/* « 1 entendu 4 : 12 fois »: the tone played, then the tone answered */
function mtConfTxt(cf,re,n=4){const L=Object.entries(cf).filter(([c])=>re.test(c.split('>')[0])).sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)).slice(0,n);
  const nm=k=>/^\d\d$/.test(k)?k[0]+'-'+(k[1]==='0'?'N':k[1]):mtN(k.slice(-1));
  return L.map(([c,x])=>{const[a,b]=c.split('>');return`${nm(a)} entendu ${nm(b)} : ${x} fois`}).join(' ; ')}
/* duels are kept by tone pair in perc (d14) but by tone in conf (d1>d4) */
const mtConfRe=(id,re)=>id==='0'?/^d\d$/:re;
/* a day's answers in a native voice. Before version 18 they were not kept by tone: the day counts when all its answers were native */
function mtNatDay(d){const v=d.voice||{},nat=MT_NAT.reduce((a,x)=>a+(v[x]?v[x][1]:0),0),all=mtSum(v,1),n=mtSum(d.perc,1);
  return n&&nat===all&&all>=n?d.perc:d.percn||{}}
const mtDur=id=>id.slice(8)+'/'+id.slice(5,7);
const mtHr=t=>{const d=new Date(t);return d.getHours()+' h '+String(d.getMinutes()).padStart(2,'0')};
function mtVoices(v){let a=0,b=0;for(const x in v||{})if(MT_NAT.includes(x))a+=v[x];else b+=v[x];return a&&b?`voix natives ${a}, synthèse ${b}`:a?'voix natives':b?'voix de synthèse':'voix non notée'}
/* the series of one day, then what was answered outside them (days before version 18) */
function mtSeries(id,d){const L=[],left={};for(const[l,,re]of MT_LV)left[l]=mtTot(mtSub(d.perc||{},re));
  const nm=Object.fromEntries(MT_LV.map(([l,n])=>[l,n]));
  for(const s of d.ser||[]){const l=s.l===1&&s.m==='duel'?'1d':String(s.l);if(!s.n||!left[l])continue;left[l][0]-=s.g;left[l][1]-=s.n;
    L.push(`- ${mtDur(id)} ${mtHr(s.t)}, ${nm[l]}, ${mtVoices(s.v)} : ${mtR([s.g,s.n])}${s.o?'':', pas terminée'}`)}
  const r=MT_LV.filter(([l])=>left[l][1]>0&&left[l][0]>=0).map(([l,n])=>`${n} ${mtR(left[l])}`);
  if(r.length)L.push(`- ${mtDur(id)}, sans l'heure : ${r.join(' ; ')}`);return L}

function mtBlock(S,M,days,td,none){const ids=[];for(let i=0;i<days;i++)ids.push(mtAdd(td,-i));
  const D=ids.map(id=>[id,S.days[id]||{}]),L=[],st=mtStats(S,'perc',days,td),cf=mtConf(S,days,td);
  /* Ear */
  if(!mtSum(st,1))L.push('Oreille : '+none);
  else{L.push('Oreille : '+mtR(mtTot(st)));const sh=days>1?D.slice(1):D,ser=sh.flatMap(([id,d])=>mtSeries(id,d));
    if(ser.length)L.push(days>1?'Séries des jours précédents :':'Séries :',...ser);
    const lv=(l,n,re)=>{const o=mtSub(st,re);if(!mtSum(o,1))return;L.push(`${n} : ${mtR(mtTot(o))}`,'    '+mtTones(l,o));
      const c=mtConfTxt(cf,mtConfRe(l,re));if(c)L.push('    confusions : '+c)};
    for(const[l,n,re]of MT_LV)if(l!=='4')lv(l,n,re);
    /* 0+ on its own: the single syllables, then the thermometer = the same ones in a native voice */
    const s4=MT_LV.find(x=>x[0]==='4'),all=mtSub(st,s4[2]),tot=mtTot(all),nat={};
    for(const[,d]of D){const o=mtSub(mtNatDay(d),s4[2]);for(const k in o){const c=nat[k]||(nat[k]=[0,0]);c[0]+=o[k][0];c[1]+=o[k][1]}}
    const nt=mtTot(nat),mx=D.filter(([,d])=>!d.ser&&mtNatDay(d)!==d.perc&&mtSum(mtSub(d.perc||{},s4[2]),1)).length,
      ex=mx?`, sans ${mx} jour${mx>1?'s':''} où les voix étaient mélangées (séparées depuis la version 18)`:'';
    if(tot[1]){if(nt[1]===tot[1])lv('4','Syllabes isolées = thermomètre 0+ (toutes en voix natives)',s4[2]);
      else{lv('4','Syllabes isolées (0+, toutes voix)',s4[2]);L.push(nt[1]?`Thermomètre 0+, voix natives : ${mtR(nt)}${ex}\n    ${mtTones('4',nat)}`:`Thermomètre 0+, voix natives : ${none}${ex}`)}}}
  /* Production */
  const pr=mtTot(mtStats(S,'prod',days,td)),pc=mtStats(S,'pchk',days,td),pt=mtTot(pc),trk=D.filter(([,d])=>d.lim!=null),lim=trk.reduce((a,[,d])=>a+d.lim,0);
  if(!pr[1]&&!pt[1]&&!lim)L.push('Production : '+none);
  else{L.push('Production :');if(pr[1])L.push('- noté par moi : '+mtR(pr));
    if(pt[1]){L.push('- mesuré à la voix, mots justes au premier essai : '+mtR(pt));
      /* syllable by syllable once every measured word of the period has it, otherwise whole words */
      const full=D.every(([,d])=>(d.posw||0)>=mtSum(d.pchk,1)),ps=mtStats(S,'pos',days,td),a=full?mtSub(ps,/^a/):pc,b=full?mtSub(ps,/^b/):mtSub(pc,/^\d[1-4]$/),h=full?'':' (mot entier juste)';
      const x=mtBy(a,k=>full?k[1]:mtTone(k,0),T4),y=mtBy(b,k=>k[1],T4);if(x)L.push(`    1re syllabe${h} : ${x}`);if(y)L.push(`    2e syllabe${h} : ${y}`)}
    L.push('- à la limite (non tranché) : '+(trk.length?lim+(D.some(([,d])=>d.lim==null&&mtSum(d.pchk,1))?', compté depuis la version 18 seulement':''):'pas compté avant la version 18'))}
  /* consonants and vowels: words of « Consonnes et voyelles » and « Mes phrases » */
  const W={},C={},LT={};for(const id of ids){const d=(M.days||{})[id]||{};
    for(const m of['snd','phrases'])for(const k in d[m]||{}){const key=m==='phrases'?k+mtPy(M,k):k,c=W[key]||(W[key]=[0,0]);if(!d[m][k][1])continue;(LT[key]=LT[key]||[]).push([id,m,k]);c[0]+=d[m][k][0];c[1]+=d[m][k][1]}
    for(const k in d.sons||{}){const c=C[k]||(C[k]=[0,0]);c[0]+=d.sons[k][0];c[1]+=d.sons[k][1]}}
  const SN={zh:'zh/z/j',ch:'ch/c/q',sh:'sh/s/x',asp:'b/p d/t g/k',rl:'r/l/n',fh:'f/h',u:'u/ü',ng:'-n/-ng'},ck=Object.keys(C).filter(k=>C[k][1]).sort(),ws=Object.keys(W).filter(k=>W[k][1]);
  if(!ws.length&&!ck.length)L.push('Consonnes et voyelles : '+none);
  else{L.push('Consonnes et voyelles :');
    if(ws.length)L.push(...ws.sort((a,b)=>W[b][1]-W[a][1]).slice(0,15).map(k=>`- ${k} : ${mtPl(W[k][1],'essai')}, ${mtPl(W[k][0],'juste')} (${Math.round(100*W[k][0]/W[k][1])} %), dernier essai : ${mtLast(M,LT[k])}`),...(ws.length>15?[`- et ${mtPl(ws.length-15,'autre')} mot${ws.length>16?'s':''}`]:[]));
    if(ck.length)L.push('- par son : '+ck.map(k=>`${SN[k.slice(0,-1)]||k.slice(0,-1)} ${k.slice(-1)==='e'?'écoute':'prononciation'} ${mtR(C[k])}`).join(' · '))}
  return L}
/* last try of a word: days = its [day, mode, key], newest first. Before version 18 only the day's total was kept:
   the last try is known when every try of that day had the same result */
function mtLast(M,L){const id=L[0][0];let r=null,old=false;for(const[d,m,k]of L){if(d!==id)break;const x=((M.days[d].last)||{})[m+':'+k];if(x){if(!r||x[0]>r[0])r=x}else old=[m,k]}
  if(r)return r[1]?'juste':'faux';const c=M.days[id][old[0]][old[1]];return c[0]===c[1]?'juste':c[0]?'non noté avant la version 18':'faux'}
const mtPl=(n,w)=>`${n} ${w}${n>1?'s':''}`;
/* pinyin of a word typed in « Mes phrases » */
function mtPy(M,h){try{const p=(M.phr||[]).find(x=>x.h===h);return p&&typeof ASR!=='undefined'?' '+ASR.sandhi(p.sy).map(([s,t])=>ASR.toks(s,t).join('')).join(' '):''}catch(e){return''}}

function mtPoint(S,M,o={}){S=Object.assign({days:{}},S);S.days=S.days||{};M=M||{};const now=o.now||new Date(),td=mtDay(now),h=M.hist||{};
  const v=T4.filter(t=>mtValid(h[t])),nv=T4.filter(t=>!v.includes(t));
  return[`Mes tons, point rapide du ${now.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}, ${mtHr(now)} (version ${o.ver||'inconnue'})`,
    'Chiffres : justes/total (pourcentage)','',
    '== Aujourd\'hui ==',...mtBlock(S,M,1,td,'rien aujourd\'hui'),'',
    '== 7 derniers jours, aujourd\'hui compris ==',...mtBlock(S,M,7,td,'rien cette semaine'),'',
    '== État ==',`Tons seuls validés : ${v.length?v.join(', '):'aucun'}${nv.length?` (${nv.map(t=>`ton ${t} : ${mtRun(h[t])}/3 de suite`).join(', ')})`:' (tous)'}`,
    `Régularité : Oreille faite ${(n=>n+' jour'+(n>1?'s':''))(mtReg(S,['perc'],td))} sur 7`].join('\n')}

/* ---------- the button (Accueil and Suivi) ---------- */
/* msg and box: where to say what happened, and the hidden textarea shown when the clipboard is refused */
async function mtCopy(msg,box,ver){let t;box.hidden=true;
  try{const g=k=>JSON.parse(localStorage.getItem(k)||'null');t=mtPoint(g('tons-v1')||{},g('mestons-v1')||{},{ver})}catch(e){msg.textContent='Point impossible : '+(e&&e.message||e);return}
  try{await navigator.clipboard.writeText(t);msg.textContent='Point copié : colle-le dans la conversation avec Claude.'}
  catch(e){box.hidden=false;box.value=t;box.focus();box.select();msg.textContent='Copie automatique refusée : sélectionne tout le texte ci-dessous et copie-le.'}}
