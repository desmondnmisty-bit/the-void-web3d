// Dark Logic Studios — Misty's Nov 24 Tripo batch + the Ice Sprite, wired in additively (mirrors Godot VariantDef, final Nov 25 state).
// Restores the TVtripo layer the bundle already calls (waves / crate / enable / tick / realm) that v9.12-v9.15 shipped without.
// Her creatures, crates, totems and waves are unchanged; these only add to them. Gods are the four confirmed bodies (Ymir, Ullr, Pele,
// Sekhmet), so the provisional Ice Queen / Lioness / Fire Demon are NOT spawned (Godot keeps their rows but spawns none): they are not preloaded.
// Static models get procedural motion.
(function(){
// Godot VariantDef.WAVE_EXTRAS: creatures appended to the end of a wave: realm -> [arena index (0 = Arena I), wave index, enemy key]
const WAVE_EXTRAS={frost:[[0,1,'ice_warrior'],[1,0,'ice_warrior']],inferno:[]};
// Godot RunDirector: Frostreach mixes Ice Sprites (ranged kiters) in place of a spirit. realm -> arena -> [wave, slot]
const SPRITE_SLOTS={frost:[[[1,1]],[[0,2],[1,1],[2,0]]]};
const CRATES={frost:['frostcrate','ice_chest'],inferno:['lavacrate'],void:['void_chest']};
const RARE='gold_chest',RARE_CHANCE=.12;
const CRATE_SCALE={frostcrate:1.6,lavacrate:1.6,ice_chest:1.45,void_chest:1.45,gold_chest:1.6};
// realm -> [model, height, radius, angle, pushOut, blocker radius]
const PROPS={void:[['treehouse',17,36,4.25,true,0],['void_chest',1.5,17.6,4.712,false,.95]]};
const ENEMIES={
 ice_warrior:{model:'ice_warrior',scale:2.3,hp:110,speed:3,dmg:12,range:2.4,windup:.6,color:0x9fd8ff,radius:.75,sfx:'frostHit',proc:1},
 // Godot EnemyDef "sprite": hovering ranged kiter (cast 3-14 m, 12.5 m/s, 8 dmg; keeps 6.5-11 m away, retreats at 4.2 m/s)
 sprite:{model:'ice_sprite',scale:1.9,hp:45,speed:3.4,dmg:6,range:1.6,windup:.55,color:0xb8e8ff,radius:.55,ranged:!0,sfx:'frostHit',
  castDmg:8,castSpeed:12.5,castWind:.7,castMin:3,castMax:14,castCd:[1.8,2.6],keepAway:6.5,keepMax:11,retreat:4.2,hover:.55,offY:.95}};
const MODELS=['ice_warrior','ice_sprite','treehouse','void_chest','ice_chest','gold_chest'];
const PROC=['Idle','Walk','Run','Move','Attack','ChillTouch','Hit','HitReact','Death','Spawn','Open'];
let counts={},forced=null;try{forced=new URLSearchParams(location.search).get('crate')}catch(e){}
function waves(realm,arena,w){const o=w.map(x=>x.slice());for(const [wi,si] of ((SPRITE_SLOTS[realm]||[])[arena]||[]))if(o[wi]&&si<o[wi].length)o[wi][si]='sprite';for(const [a,i,k] of (WAVE_EXTRAS[realm]||[]))if(a===arena&&i<o.length)o[i].push(k);return o}
function crate(realm,L){if(!L.crateN)counts={};const i=counts[realm]||0;counts[realm]=i+1;if(forced&&CRATE_SCALE[forced])return forced;
 if(L.crateN>0&&Math.random()<RARE_CHANCE)return RARE;const l=CRATES[realm]||CRATES.frost;return l[Math.min(i,l.length-1)]}
function enable(o,kind,windup,tint){if(!o||!o.root||!o.root.children[0])return;if(o.anims&&Object.keys(o.anims).length)return;
 if(tint&&tint!==1)for(const q of o.mats||[])q.color&&q.color.multiplyScalar(tint); // keeps white ice / gold from blowing out under the crate light
 const m=o.root.children[0];o.__tp={kind,m,base:m.scale.x,clip:'Idle',t:0,len:0,once:!1,clock:Math.random()*6.28,wind:windup||.6};
 o.has=n=>PROC.includes(n);
 o.play=function(n,{once=!1}={}){const p=this.__tp;if(p.clip===n&&!once&&!p.once)return p.len;p.clip=n;p.t=0;p.once=once;if(once)p.last=n;
  p.len=n==='Attack'||n==='ChillTouch'?p.wind+.45:n==='Hit'||n==='HitReact'?.25:n==='Death'?.8:n==='Spawn'?.6:n==='Open'?.9:0;return p.len}}
const ease=(x,c)=>c<1?1-Math.pow(1-x,1/c):Math.pow(x,c);
function tick(o,dt){const p=o.__tp,m=p.m;p.clock+=dt;p.t+=dt;if(p.once&&p.t>=p.len&&p.clip!=='Death')o.play('Idle');
 let y=0,rx=0,rz=0,s=1,sy=1,snap=!1;const k=Math.min(1,p.t/Math.max(p.len,.001));
 if(p.kind==='prop'){if(p.clip==='Open'){const sh=Math.max(0,1-p.t/.4);rz=Math.sin(p.t*55)*.07*sh;const pop=Math.sin(Math.min(1,Math.max(0,(p.t-.3)/.5))*Math.PI);y=pop*.25;s=1+pop*.08;snap=!0}}
 else switch(p.clip){
  case'Walk':case'Run':case'Move':y=Math.abs(Math.sin(p.clock*6.5))*.07;rz=Math.sin(p.clock*6.5)*.07;rx=.09;break;
  case'Attack':case'ChillTouch':if(p.t<p.wind){const w=p.t/p.wind;rx=-.22*ease(w,.5);y=w*.06}else{const f=Math.min(1,(p.t-p.wind)/.45);rx=f>.25?.32*(1-(f-.25)/.75):-.22+(.54*f/.25)}snap=!0;break;
  case'Hit':case'HitReact':rx=-.25*(1-k);snap=!0;break;
  case'Death':rx=-1.35*ease(k,.4);y=-.1*k;snap=!0;break;
  case'Spawn':y=-.6*(1-ease(k,.3));s=.6+.4*ease(k,.3);snap=!0;break;
  default:sy=1+Math.sin(p.clock*2.2)*.018;rz=Math.sin(p.clock*1.1)*.025}
 // Models face +Z (as in Godot): +rx leans forward, -rx leans back.
 const w=snap?1:1-Math.exp(-dt*12);m.position.y+=(y-m.position.y)*w;m.rotation.x+=(rx-m.rotation.x)*w;m.rotation.z+=(rz-m.rotation.z)*w;
 const b=p.base;m.scale.x+=(b*s-m.scale.x)*w;m.scale.z+=(b*s-m.scale.z)*w;m.scale.y+=(b*s*sy-m.scale.y)*w}
function realm(e,c){for(const [k,h,r0,ang,push,br] of (PROPS[e]||[])){const g=c.re[k];if(!g)continue;const m=c.clone(g.scene),bx=new c.Box3().setFromObject(m),
  sz=bx.max.y-bx.min.y||1,sc=h/sz;let r=r0;if(push)r=Math.max(r0,30+Math.max(bx.max.x-bx.min.x,bx.max.z-bx.min.z)*sc/2);
  m.traverse(x=>{x.isMesh&&(x.castShadow=!push,x.receiveShadow=!0)});m.scale.setScalar(sc);m.position.set(Math.cos(ang)*r,-bx.min.y*sc,Math.sin(ang)*r);
  m.rotation.y=-ang-Math.PI/2;c.P.add(m);if(br>0)c.F.push({x:Math.cos(ang)*r,z:Math.sin(ang)*r,r:br})}}
// Godot Enemy._kite_move: keeps the hero between keepAway and keepMax (backs off, closes in, strafes in the band; slides sideways near the ring edge)
function kite(r,o,a,l,c,dt){if(r.__ss==null)r.__ss=Math.random()<.5?1:-1;
 const sx=-l.z*r.__ss,sz=l.x*r.__ss,ring=!(window.TVw&&TVw.active&&TVw.active()),rad=ring?Math.hypot(a.x,a.z):0,edge=ring&&rad>18;let vx=0,vz=0;
 if(c<o.keepAway){if(edge){const ix=-a.x/rad*.3,iz=-a.z/rad*.3,mx=sx+ix,mz=sz+iz,ml=Math.hypot(mx,mz)||1;vx=mx/ml*o.retreat;vz=mz/ml*o.retreat}else{vx=-l.x*o.retreat;vz=-l.z*o.retreat}}
 else if(c>o.keepMax){vx=l.x*o.speed;vz=l.z*o.speed}
 else{if(edge&&Math.random()<.02)r.__ss=-r.__ss;vx=sx*o.speed*.45;vz=sz*o.speed*.45}
 const k=r.chillT>0?.5:1;a.x+=vx*k*dt;a.z+=vz*k*dt;const mv=vx*vx+vz*vz>.1;
 const w=r.anims&&r.anims.Walk;if(w)w.timeScale=mv?1:.6;r.play(r.has('Walk')?'Walk':'Idle')}
// Godot Enemy._process hover: rig.position.y = offset + hover + sin(t*2.2)*0.12
let hv=0;function hoverLoop(t){requestAnimationFrame(hoverLoop);const L=window.TVfx&&TVfx.L;if(!L||!L.enemies)return;
 for(const e of L.enemies){const d=e.def;if(!d||!d.hover||!e.root||!e.root.children[0])continue;e.__bt=(e.__bt==null?Math.random()*6.28:e.__bt)+(hv?(t-hv)/1000*2.2:0);
  e.root.children[0].position.y=(d.offY||0)+d.hover+Math.sin(e.__bt)*.12}hv=t}
requestAnimationFrame(hoverLoop);
window.TVvar={kite};
window.TVtripo={WAVE_EXTRAS,CRATES,RARE,CRATE_SCALE,PROPS,ENEMIES,MODELS,waves,crate,crateScale:k=>CRATE_SCALE[k]||1.6,enable,tick,realm};
})();
