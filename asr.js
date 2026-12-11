/* Mes tons — reconnaissance des sons (initiales et finales du pinyin).
   Petit modèle zipformer (k2-fsa, wenetspeech, Apache 2.0) exécuté dans le téléphone avec onnxruntime-web.
   Méthode : choix forcé. Pour chaque syllabe attendue, on compare la vraisemblance de la cible
   à celle de ses voisines confusables (zh/z/j, -n/-ng, u/ü...). Rien n'est envoyé sur internet. */
const ASR=(()=>{
const STATES=[["cached_key_0", [64, 1, 128], "float32"], ["cached_nonlin_attn_0", [1, 1, 64, 96], "float32"], ["cached_val1_0", [64, 1, 48], "float32"], ["cached_val2_0", [64, 1, 48], "float32"], ["cached_conv1_0", [1, 128, 15], "float32"], ["cached_conv2_0", [1, 128, 15], "float32"], ["cached_key_1", [32, 1, 128], "float32"], ["cached_nonlin_attn_1", [1, 1, 32, 96], "float32"], ["cached_val1_1", [32, 1, 48], "float32"], ["cached_val2_1", [32, 1, 48], "float32"], ["cached_conv1_1", [1, 128, 15], "float32"], ["cached_conv2_1", [1, 128, 15], "float32"], ["cached_key_2", [16, 1, 128], "float32"], ["cached_nonlin_attn_2", [1, 1, 16, 96], "float32"], ["cached_val1_2", [16, 1, 48], "float32"], ["cached_val2_2", [16, 1, 48], "float32"], ["cached_conv1_2", [1, 128, 7], "float32"], ["cached_conv2_2", [1, 128, 7], "float32"], ["cached_key_3", [8, 1, 256], "float32"], ["cached_nonlin_attn_3", [1, 1, 8, 96], "float32"], ["cached_val1_3", [8, 1, 96], "float32"], ["cached_val2_3", [8, 1, 96], "float32"], ["cached_conv1_3", [1, 128, 7], "float32"], ["cached_conv2_3", [1, 128, 7], "float32"], ["cached_key_4", [16, 1, 128], "float32"], ["cached_nonlin_attn_4", [1, 1, 16, 96], "float32"], ["cached_val1_4", [16, 1, 48], "float32"], ["cached_val2_4", [16, 1, 48], "float32"], ["cached_conv1_4", [1, 128, 7], "float32"], ["cached_conv2_4", [1, 128, 7], "float32"], ["cached_key_5", [32, 1, 128], "float32"], ["cached_nonlin_attn_5", [1, 1, 32, 96], "float32"], ["cached_val1_5", [32, 1, 48], "float32"], ["cached_val2_5", [32, 1, 48], "float32"], ["cached_conv1_5", [1, 128, 15], "float32"], ["cached_conv2_5", [1, 128, 15], "float32"], ["embed_states", [1, 128, 3, 19], "float32"], ["processed_lens", [1], "int64"]];
const VALID=new Set("a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu long lou lu luan lun luo lü lüe ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nuo nü nüe o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo".split(' '));
const INI=["zh","ch","sh","b","p","m","f","d","t","n","l","g","k","h","j","q","x","r","z","c","s","y","w"];
const MARK={a:'āáǎà',e:'ēéěè',i:'īíǐì',o:'ōóǒò',u:'ūúǔù','ü':'ǖǘǚǜ'};
const IG=[["zh","z","j"],["ch","c","q"],["sh","s","x"],["b","p"],["d","t"],["g","k"],["r","l"],["n","l"],["f","h"],["h","x"]];
const FG=[["an","ang"],["en","eng"],["in","ing"],["ian","iang"],["uan","uang"],["u","ü"],["un","ong"],["ou","uo"],["ie","ei"],["e","o"],["uan","üan"],["ue","üe"]];
function split(s){for(const i of INI)if(s.startsWith(i)&&s.length>i.length)return[i,s.slice(i.length)];return['',s]}
function mark(f,t){if(!(t>=1&&t<=4))return f;let v;if(f.includes('a'))v='a';else if(f.includes('e'))v='e';else if(f.includes('ou'))v='o';else{const c=[...f].filter(x=>MARK[x]);v=c[c.length-1]}
  const i=f.lastIndexOf(v)===f.indexOf(v)?f.indexOf(v):f.lastIndexOf(v);return f.slice(0,i)+MARK[v][t-1]+f.slice(i+1)}
function toks(s,t){const[i,f]=split(s);return(i?[i]:[]).concat([mark(f,t)])}
function competitors(s){const[i,f]=split(s),out=new Set();
  for(const g of IG)if(g.includes(i))for(const j of g){if(j===i)continue;const fs=new Set([f,f.replace('ü','u'),(j==='l'||j==='n')?f.replace('u','ü'):f]);for(const ff of fs)if(VALID.has(j+ff))out.add(j+ff)}
  for(const g of FG)if(g.includes(f))for(const h of g)if(h!==f&&VALID.has(i+h))out.add(i+h);
  out.delete(s);return[...out].sort()}
/* French ears and mouths: « an » said as the nasal vowel of « maman » (the n disappears, the vowel goes back), etc.
   Checked on 352 native syllables: 3 false alarms at a margin of 6 (0.85 %). */
const NAS={an:['a','o'],ang:['a','o'],uan:['uo','ua'],uang:['uo','ua'],ian:['ie','ia'],iang:['ia','ie'],en:['e','ou'],eng:['e','ou'],in:['i'],ing:['i'],un:['u','uo'],ong:['ou','u']};
function nasal(s){const[i,f]=split(s);return(NAS[f]||[]).map(g=>i+g).filter(c=>VALID.has(c)&&c!==s)}
function sandhi(sy){sy=sy.map(a=>a.slice());for(let i=0;i<sy.length-1;i++)if(sy[i][1]===3&&sy[i+1][1]===3)sy[i][1]=2;return sy}
/* 'zhuōzi' -> [['zhuo',1],['zi',5]] */
const TONEC={'̄':1,'́':2,'̌':3,'̀':4};
function parse(py){let out=[];for(const part of py.toLowerCase().replace(/’/g,"'").split(/['\s]+/).filter(Boolean)){const r=parse1(part);if(!r)return null;out=out.concat(r)}return out}
function parse1(py){let base='',tones=[];for(const ch of py.normalize('NFD')){if(TONEC[ch]){tones[tones.length-1]=TONEC[ch]}else if(ch==='̈'){base=base.slice(0,-1)+'ü'}else if(/[a-zü]/.test(ch)){base+=ch;tones.push(0)}}
  const n=base.length,best={0:[]};for(let i=0;i<n;i++){if(!best[i])continue;for(let j=i+1;j<=Math.min(n,i+6);j++)if(VALID.has(base.slice(i,j))){const c=best[i].concat([[i,j]]);if(!best[j]||c.length<best[j].length)best[j]=c}}
  if(!best[n])return null;return best[n].map(([i,j])=>[base.slice(i,j),Math.max(...tones.slice(i,j))||5])}

/* ---------- features: 80 log-mel, 25 ms / 10 ms, like kaldi (snip_edges=false) ---------- */
const NB=80,NF=512;let MB=null,WIN=null;
function initFb(){const mel=f=>1127*Math.log(1+f/700),ml=mel(20),mh=mel(7600);MB=[];
  for(let i=0;i<NB;i++){const l=ml+(mh-ml)*i/(NB+1),c=ml+(mh-ml)*(i+1)/(NB+1),r=ml+(mh-ml)*(i+2)/(NB+1);const row=new Float64Array(NF/2+1);
    for(let k=0;k<=NF/2;k++){const m=mel(k*16000/NF);row[k]=Math.max(0,Math.min((m-l)/(c-l),(r-m)/(r-c)))}MB.push(row)}
  WIN=new Float64Array(400);for(let i=0;i<400;i++)WIN[i]=Math.pow(0.5-0.5*Math.cos(2*Math.PI*i/399),0.85)}
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
  for(let len=2;len<=n;len<<=1){const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<len/2;j++){const ur=re[i+j],ui=im[i+j],k=i+j+len/2,vr=re[k]*cr-im[k]*ci,vi=re[k]*ci+im[k]*cr;re[i+j]=ur+vr;im[i+j]=ui+vi;re[k]=ur-vr;im[k]=ui-vi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}}
function fbank(x){if(!MB)initFb();const N=x.length,n=Math.floor((N+80)/160),out=new Float32Array(n*NB),re=new Float64Array(NF),im=new Float64Array(NF),f=new Float64Array(400);
  for(let i=0;i<n;i++){const st=i*160+80-200;let mean=0;for(let k=0;k<400;k++){let id=st+k;if(id<0)id=-id-1;if(id>=N)id=2*N-id-1;f[k]=x[Math.max(0,Math.min(N-1,id))];mean+=f[k]}mean/=400;
    for(let k=0;k<400;k++)f[k]-=mean;re.fill(0);im.fill(0);re[0]=(f[0]-0.97*f[0])*WIN[0];for(let k=1;k<400;k++)re[k]=(f[k]-0.97*f[k-1])*WIN[k];fft(re,im);
    const p=new Float64Array(NF/2+1);for(let k=0;k<=NF/2;k++)p[k]=re[k]*re[k]+im[k]*im[k];
    for(let b=0;b<NB;b++){let s=0;const r=MB[b];for(let k=0;k<=NF/2;k++)s+=r[k]*p[k];out[i*NB+b]=Math.log(Math.max(s,2.220446049250313e-16))}}
  return{F:out,n}}

/* ---------- model ---------- */
let S=null,TOK=null,ID=null,loading=null;
function loadScript(src){return new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(new Error(src));document.head.appendChild(s)})}
async function load(base){base=base||'';if(S)return S;if(loading)return loading;
  loading=(async()=>{if(!window.ort)await loadScript(base+'ort/ort.wasm.min.js');ort.env.wasm.wasmPaths=new URL(base+'ort/',location.href).href;ort.env.wasm.numThreads=1;
    const o={executionProviders:['wasm']};const[e,d,j,t]=await Promise.all([ort.InferenceSession.create(base+'asr/enc.onnx',o),ort.InferenceSession.create(base+'asr/dec.onnx',o),ort.InferenceSession.create(base+'asr/joi.onnx',o),fetch(base+'asr/tokens.txt').then(r=>r.text())]);
    TOK={};ID={};for(const l of t.split('\n')){const p=l.trim().split(/\s+/);if(p.length===2){TOK[+p[1]]=p[0];ID[p[0]]=+p[1]}}S={e,d,j};return S})();
  try{return await loading}catch(err){loading=null;throw err}}
const size=a=>a.reduce((x,y)=>x*y,1);
async function encode(x16){const{F,n}=fbank(x16),T=45,SH=32,pad=T+SH,tot=n+pad,FF=new Float32Array(tot*NB);FF.set(F);FF.fill(Math.log(1e-10),n*NB);
  let st={};for(const[nm,sh,ty]of STATES)st[nm]=ty==='int64'?new ort.Tensor('int64',new BigInt64Array(size(sh)),sh):new ort.Tensor('float32',new Float32Array(size(sh)),sh);
  const outs=[];for(let p=0;p+T<=tot;p+=SH){const feed={x:new ort.Tensor('float32',FF.slice(p*NB,(p+T)*NB),[1,T,NB]),...st};const r=await S.e.run(feed);
    outs.push(r.encoder_out.data);const ns={};for(const[nm]of STATES)ns[nm]=r['new_'+nm];st=ns}
  const D=320,Tn=outs.reduce((a,o)=>a+o.length/D,0),E=new Float32Array(Tn*D);let o=0;for(const a of outs){E.set(a,o);o+=a.length}return{E,T:Tn}}
const DC=new Map();
async function decOut(ctxs){const need=ctxs.filter(c=>!DC.has(c[0]+','+c[1]));const uniq=[...new Map(need.map(c=>[c.join(','),c])).values()];
  if(uniq.length){const y=new BigInt64Array(uniq.length*2);uniq.forEach((c,i)=>{y[2*i]=BigInt(c[0]);y[2*i+1]=BigInt(c[1])});const r=await S.d.run({y:new ort.Tensor('int64',y,[uniq.length,2])});
    const d=r.decoder_out.data;uniq.forEach((c,i)=>DC.set(c.join(','),d.slice(i*320,(i+1)*320)))}
  return ctxs.map(c=>DC.get(c.join(',')))}
const lae=(a,b)=>a===-Infinity?b:b===-Infinity?a:Math.max(a,b)+Math.log1p(Math.exp(-Math.abs(a-b)));
/* log P(token sequence | audio), summed over all alignments */
async function seqLL(enc,ids){const{E,T}=enc,U=ids.length,hyp=[0,0].concat(ids),ctx=[];for(let u=0;u<=U;u++)ctx.push([hyp[u],hyp[u+1]]);
  const Dv=await decOut(ctx),N=T*(U+1),ea=new Float32Array(N*320),da=new Float32Array(N*320);
  for(let t=0;t<T;t++)for(let u=0;u<=U;u++){const r=t*(U+1)+u;ea.set(E.subarray(t*320,(t+1)*320),r*320);da.set(Dv[u],r*320)}
  const L=(await S.j.run({encoder_out:new ort.Tensor('float32',ea,[N,320]),decoder_out:new ort.Tensor('float32',da,[N,320])})).logit.data,V=L.length/N;
  const lb=new Float64Array(N),le=new Float64Array(N);
  for(let r=0;r<N;r++){let m=-Infinity;const o=r*V;for(let k=0;k<V;k++)if(L[o+k]>m)m=L[o+k];let s=0;for(let k=0;k<V;k++)s+=Math.exp(L[o+k]-m);const z=m+Math.log(s);lb[r]=L[o]-z;const u=r%(U+1);le[r]=u<U?L[o+ids[u]]-z:-Infinity}
  const a=new Float64Array(N).fill(-Infinity);a[0]=0;
  for(let t=0;t<T;t++)for(let u=0;u<=U;u++){if(!t&&!u)continue;let v=-Infinity;if(t>0)v=lae(v,a[(t-1)*(U+1)+u]+lb[(t-1)*(U+1)+u]);if(u>0)v=lae(v,a[t*(U+1)+u-1]+le[t*(U+1)+u-1]);a[t*(U+1)+u]=v}
  return a[N-1]+lb[N-1]}
/* score of the whole utterance when syllable i is replaced by alt (tone of alt marginalised) */
async function altLL(enc,sy,i,alt,margTone){let v=-Infinity,any=false;for(const t of(margTone?[1,2,3,4,5]:[sy[i][1]])){let tk=[];sy.forEach(([s,tt],k)=>{tk=tk.concat(k===i?toks(alt,t):toks(s,tt))});
    if(tk.every(x=>x in ID)){any=true;v=lae(v,await seqLL(enc,tk.map(x=>ID[x])))}}return any?v:null}
/* what the model hears with no target (greedy search), and the best target score over the tones of each syllable */
async function greedy(enc){const{E,T}=enc;let h=[0,0],out=[],d=(await decOut([h]))[0];
  for(let t=0;t<T;t++){const L=(await S.j.run({encoder_out:new ort.Tensor('float32',E.slice(t*320,(t+1)*320),[1,320]),decoder_out:new ort.Tensor('float32',d,[1,320])})).logit.data;
    let y=0;for(let k=1;k<L.length;k++)if(L[k]>L[y])y=k;if(y){out.push(y);h=[h[1],y];d=(await decOut([h]))[0]}}return out}
async function bestToneLL(enc,sy){sy=sy.map(a=>a.slice());const ll=async s=>{let tk=[];for(const[a,b]of s)tk=tk.concat(toks(a,b));return tk.every(x=>x in ID)?seqLL(enc,tk.map(x=>ID[x])):-1e9};
  let cur=await ll(sy);for(let i=0;i<sy.length;i++)for(const t of[1,2,3,4,5]){const c=sy.map(a=>a.slice());c[i][1]=t;const v=await ll(c);if(v>cur){cur=v;sy=c}}return cur}
/* main check: x16 = Float32Array at 16 kHz, sy = [['zhuo',1],['zi',5]] */
async function check(x16,sy,o){o=Object.assign({margTone:true,ko:4},o||{});await load(o.base);sy=sandhi(sy);
  const z=new Float32Array(4800),x=new Float32Array(x16.length+9600);x.set(z);x.set(x16,4800);DC.size>4000&&DC.clear();
  const enc=await encode(x),res=[];
  /* not the expected word at all (e.g. another word said): no verdict, rather than a ✓ by elimination. Native words: 0/148 refused; other word: 0/148 accepted (gap > 8). */

  for(let i=0;i<sy.length;i++){const s=sy[i][0],comp=competitors(s);if(!comp.length&&!nasal(s).length){res.push({s,ok:true,verdict:'ok',margin:null,heard:s,none:true});continue}
    const nas=nasal(s).filter(c=>!comp.includes(c)),ll={};for(const c of[s,...comp,...nas]){const v=await altLL(enc,sy,i,c,o.margTone);if(v!==null)ll[c]=v}
    if(!(s in ll)){res.push({s,ok:true,verdict:'ok',margin:null,heard:s,none:true});continue}
    let bc=null,bv=-Infinity;for(const c in ll)if(c!==s&&ll[c]>bv){bv=ll[c];bc=c}
    const m=bc?ll[s]-bv:null,ko=nas.includes(bc)?Math.max(o.ko,6):o.ko,verdict=m===null||m>=0?'ok':m<-ko?'ko':'doute';/* ko only when the neighbour wins by a wide margin: about 1 false alarm per 100 native syllables, none on native words */res.push({s,ok:verdict==='ok',verdict,margin:m,heard:verdict==='ok'?s:bc,ll})}
  /* far from the expected word as a whole (another word, or sounds far off such as a dropped h): no ✓ by elimination.
     Native words: gap ≤ 4.3 (0/148 refused); another word: gap ≥ 11.1 (0/148 accepted). Threshold 8. */
  if(o.margTone&&!res.some(r=>r.verdict==='ko')){const g=await greedy(enc),free=await seqLL(enc,g),tgt=await bestToneLL(enc,sy);
    if(free-tgt>8){const said=[];let cur='';for(const id of g){const t=TOK[id];if(INI.includes(t)){if(cur)said.push(cur);cur=t}else{said.push(cur+t);cur=''}}if(cur)said.push(cur);
      return sy.map(([s])=>({s,ok:false,verdict:'doute',unrec:true,margin:null,heard:s,said:said.join(' ')}))}}
  return res}
/* plain words for what went wrong */
const TIP={'zh>z':'zh : bout de la langue recourbé vers le palais, pas contre les dents','z>zh':'z : langue à plat derrière les dents du bas, comme « ts »','zh>j':'zh : langue recourbée ; j se dit langue à plat, lèvres étirées','j>zh':'j : langue à plat contre le palais avant, comme un « tch » très doux',
 'j>z':'j : langue à plat contre le palais avant','z>j':'z : « ts », bout de la langue derrière les dents',
 'ch>c':'ch : langue recourbée vers le palais, avec un souffle','c>ch':'c : « ts » avec un souffle, langue derrière les dents','ch>q':'ch : langue recourbée ; q se dit langue à plat','q>ch':'q : langue à plat, lèvres étirées, avec un souffle','q>c':'q : langue à plat contre le palais avant','c>q':'c : « ts » soufflé',
 'sh>s':'sh : langue recourbée vers le palais','s>sh':'s : comme un s français, langue derrière les dents','sh>x':'sh : langue recourbée ; x se dit langue à plat, lèvres étirées','x>sh':'x : langue à plat, lèvres étirées, entre « s » et « ch »','x>s':'x : langue à plat contre le palais avant','s>x':'s : un s français',
 'p>b':'p : souffle fort après le p (une feuille de papier devant la bouche doit bouger)','b>p':'b : sans souffle, comme un p français','t>d':'t : souffle fort après le t','d>t':'d : sans souffle, comme un t français','k>g':'k : souffle fort après le k','g>k':'g : sans souffle, comme un k français',
 'r>l':'r : langue recourbée vers le palais, sans la toucher','l>r':'l : comme un l français','n>l':'n : par le nez','l>n':'l : la bouche, pas le nez','f>h':'f : dents du haut sur la lèvre','h>f':'h : raclement léger au fond de la gorge','h>x':'h : au fond de la gorge','x>h':'x : langue à plat devant',
 'ang>an':'-ng : finis au fond de la bouche, langue reculée, bouche ouverte','an>ang':'-n : finis avec le bout de la langue derrière les dents du haut','eng>en':'-ng : fond de la bouche','en>eng':'-n : bout de la langue en avant','ing>in':'-ng : fond de la bouche','in>ing':'-n : bout de la langue en avant',
 'iang>ian':'-ng : fond de la bouche','ian>iang':'-n : bout de la langue en avant','uang>uan':'-ng : fond de la bouche','uan>uang':'-n : bout de la langue en avant',
 'ü>u':'ü : dis « i » en arrondissant les lèvres (le « u » français)','u>ü':'u : le « ou » français','ong>un':'ong : « oung » au fond de la bouche','un>ong':'un : « ouen » court, fini avec la langue en avant',
 'an>o':'-an : un vrai « a » ouvert (comme dans « patte »), puis le bout de la langue se pose derrière les dents du haut pour le n. Pas le « an » français de « maman » : lui ferme la bouche en « o » et n\'a pas de n.',
 'an>a':'-an : n\'oublie pas le n à la fin : le bout de la langue touche les dents du haut.','ang>o':'-ang : un vrai « a » ouvert, puis le fond de la langue remonte (comme dans « parking » en anglais). Pas le « an » nasal français.','ang>a':'-ang : finis par le son « ng » au fond de la bouche.',
 'uan>uo':'-uan : « ou-a-n » : ouvre bien sur le a, puis langue sur les dents du haut. Pas « ouan » à la française, qui sonne « ouo ».','uan>ua':'-uan : n\'oublie pas le n final.','ian>ie':'-ian : « iè-n », avec un vrai n à la fin, langue sur les dents du haut.','ian>ia':'-ian : n\'oublie pas le n final.',
 'en>e':'-en : finis par un vrai n, langue sur les dents du haut ; pas le « en » nasal français.','en>ou':'-en : « eu-n », bouche peu arrondie, puis un vrai n.','eng>e':'-eng : finis par « ng » au fond de la bouche.','eng>ou':'-eng : bouche peu arrondie, puis « ng ».',
 'in>i':'-in : finis par un vrai n, langue sur les dents du haut ; pas le « in » nasal français de « vin ».','ing>i':'-ing : finis par « ng » au fond de la bouche.','un>u':'-un : « ouen », avec un vrai n à la fin.','un>uo':'-un : « ouen », pas « ouo » : un vrai n à la fin.','ong>ou':'-ong : « oung », le son « ng » au fond de la bouche.','ong>u':'-ong : finis par « ng » au fond de la bouche.'};
function tip(target,heard){const[a,f]=split(target),[b,g]=split(heard);return TIP[a!==b?a+'>'+b:f+'>'+g]||''}
return{load,check,parse,competitors,toks,sandhi,split,tip,VALID,_encode:encode,_seqLL:seqLL,_fbank:fbank}})();
