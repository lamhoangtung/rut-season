import { rig, seed } from './rig.mjs';
for (const v of [2,4.6,7,10]) for (const sd of [1,2,3,4,5]) { seed(sd*31); const r=rig(); const hz=240, inp={dir:0,speed:v}; let ls=null, worst=0, wl='', wa=0, wal='', pv=null, seq=[], up=false; const pq=r.Q.map(q=>q.clone()); const w0=new Map();
 for(let i=0;i<hz*5;i++){ const t=i/hz; if(i===hz*3-(sd*9)) r.jump(); r.update(1/hz,inp); const ev=r.events.splice(0); if (t>3.2 && t<4.6) { for(const e of ev) if(/step|land/.test(e.type||e[0]||'')) seq.push((e.type||e[0])+(e.leg??'')+'@'+t.toFixed(2));
  r.legs.forEach((L,k)=>{ const toe=L.T; const key=k; const p=w0.get(key); if(!L.swing&&!r.air){ if(p){ const d=Math.hypot(toe.x-p[0],toe.z-p[1])*100; if(d>worst){worst=d;wl='LH LF RH RF'.split(' ')[k]+'@'+t.toFixed(2);} } else w0.set(key,[toe.x,toe.z]); } else w0.delete(key); }); 
  r.Q.forEach((q,b)=>{ const an=q.angleTo(pq[b])*hz; if(an>wa){wa=an;wal=r.names[b]+'@'+t.toFixed(2);} }); } r.Q.forEach((q,b)=>pq[b].copy(q)); }
 console.log(v,sd,'slip',worst.toFixed(1),wl,'max joint speed rad/s',wa.toFixed(0),wal, seq.slice(0,6).join(' ')); }
