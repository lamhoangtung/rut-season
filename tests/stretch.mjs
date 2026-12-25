// Edges of the skin that a walk pulls apart by more than 5 cm, with the joints that hold their ends: LANE=<lane> node --no-warnings --import ./three-hook.mjs stretch.mjs [speed]
import { rig, run, seed, Skin, META } from './rig.mjs'; seed(3);
const names = META.joints.map(j => j[0]);
for (const part of META.parts.map(p=>p.name)) {
const r = rig(), s = new Skin(part); run(r, 2, { dir: 0, speed: 0 }); 
const rest = s.v, hits = new Map(); let mx=0;
const L=(a,b,v)=>Math.hypot(v[a*3]-v[b*3],v[a*3+1]-v[b*3+1],v[a*3+2]-v[b*3+2]);
let n=0;
for (let f=0;f<24;f++){ run(r,.05,{dir:0,speed:+(process.argv[2]||1.7)}); const w=s.world(r); for(let t=0;t<s.tri.length;t+=3) for(let e=0;e<3;e++){ const a=s.tri[t+e],b=s.tri[t+(e+1)%3]; const d=L(a,b,w)-L(a,b,rest); if(d>.05){ n++; const key=[a,b].map(i=>[0,1,2,3].filter(k=>s.w[i*4+k]>.05).map(k=>names[s.k[i*4+k]]+':'+s.w[i*4+k].toFixed(2)).join('+')).join(' | '); const h=hits.get(key)||{n:0,m:0,p:[...rest.slice(a*3,a*3+3)].map(x=>x.toFixed(3)).join()}; h.n++; h.m=Math.max(h.m,d); hits.set(key,h);} } }
console.log(part, 'stretched', n); [...hits].sort((a,b)=>b[1].m-a[1].m).slice(0,10).forEach(([k,h])=>console.log('  ',h.m.toFixed(3),h.n,h.p,k)); }
