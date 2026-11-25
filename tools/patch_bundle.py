#!/usr/bin/env python3
"""Patch the v9.11.4 minified bundle into v9.12.0. Every anchor must match exactly once."""
import sys, hashlib
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
P = [
 # 1 expose internals for the add-on (rim light, bloom, post pass, snow, run state, helpers, three classes)
 ("(async function(){ge(),",
  "(async function(){window.TVfx={rim:v,bloom:m,post:h,snowGeo:k,snowMat:j,snowN:O,L:L,save:o,hero:()=>V,hit:Xe,banner:z,live:Ye,burst:E,shake:ve,maxHp:Ae,sfx:i,arrow:Ie,scene:d,realm:b,model:ae,dlg:ft,fuse:tt,bosses:$e,cam:B,T:{Mesh:X,Ring:to,Circle:Ja,Basic:Ii,Color:J,V3:W,Cyl:Ya}},ge(),"),
 # 2 post shader: frost contrast / saturation uniforms (default 1 = unchanged)
 ("vig:{value:1},tint:", "vig:{value:1},con:{value:1},sat:{value:1},tint:"),
 ("uniform float vig;uniform vec3 tint;", "uniform float vig;uniform float con;uniform float sat;uniform vec3 tint;"),
 ("c.rgb*=tint;float d=distance(vUv,vec2(.5));",
  "c.rgb*=tint;c.rgb=pow(max(c.rgb,vec3(0.))/.18,vec3(con))*.18;float lu=dot(c.rgb,vec3(.2126,.7152,.0722));c.rgb=max(mix(vec3(lu),c.rgb,sat),vec3(0.));float d=distance(vUv,vec2(.5));"),
 # 3 player hit on an enemy: crits + impact flash
 ("function Xe(e,t,n,r){if(!e.alive)return;",
  "function Xe(e,t,n,r){if(!e.alive)return;if(window.TVx){let _h=TVx.onHit(e,t,r);t=_h[0];r=_h[1]}"),
 # 4 weapon ignite (Ember Shortbow) without touching Pele's burn flag
 ("L.mods.burn&&(e.burn=3)", "(L.mods.burn||L.mods.shopBurn)&&(e.burn=3)"),
 # 5 kills / bosses pay Void Shards
 ("function Ze(e){if(e.alive=!1,e.flash(null,0),e.isBoss)return L.onBossDeath(e);",
  "function Ze(e){if(e.alive=!1,e.flash(null,0),window.TVx&&TVx.onKill(e),e.isBoss)return L.onBossDeath(e);"),
 # 6 dodge flash 0.08
 ("t=28*L.mods.dodgeCost;if(e.dodgeT>0||e.stam<t||!e.alive)return;",
  "t=28*L.mods.dodgeCost;if(e.dodgeT>0||e.stam<t||!e.alive)return;window.TVx&&TVx.flash(.08);"),
 # 7 weapon fire rate / reach
 ("t.atkCD=.22", "t.atkCD=.22*(L.mods.rateMul||1)"),
 ("e.atkCD=(t?.55:.3)/", "e.atkCD=(t?.55:.3)*(L.mods.rateMul||1)/"),
 ("let r=t?3.2:2.6", "let r=(t?3.2:2.6)*(L.mods.reachMul||1)"),
 # 8 frost shield from Throne of Rime absorbs damage after armour
 ("(e*=L.mods.takenMul,", "(e*=L.mods.takenMul,e=window.TVx?TVx.absorb(e):e,"),
 # 9 run start: market bundle + forever signatures
 ("ke(t),Ut(),L.state=`play`", "ke(t),Ut(),window.TVx&&TVx.runStart(),L.state=`play`"),
 # 10 crate reveal: {GODNAME} IS FREE banner before the four canon beats (Godot holds 1.2 + 0.5 s)
 # 10 reliquary emergence (Godot 34ba500): the god is rolled when the crate appears so the prompt can name its
 #    reliquary; opening pries the lid, the full god rises 3.2 m over 1.1 s dormant, awakens, then the
 #    "{GODNAME} IS FREE" banner plays before the four canon beats (Godot holds 1.2 + 0.5 s).
 ("L.crate=t,await new Promise(n=>Ct(t.root,new W(0,0,0),2.6,`Open the strongbox`,",
  "L.crate=t,L.__gp=window.TVx?TVx.preRoll(e,ot,L):null,window.TVx&&TVx.crateTheme(t,n,L.__gp),await new Promise(n=>Ct(t.root,new W(0,0,0),2.6,window.TVx&&L.__gp?TVx.pryLabel(L.__gp):`Open the strongbox`,"),
 ("g=_o[Math.floor(Math.random()*_o.length)];",
  "g=L.__gp&&_p.includes(L.__gp)?L.__gp:_o[Math.floor(Math.random()*_o.length)];L.__gp=null;"),
 ("window.TVart&&TVart.reveal(t,e,g.id);await Te(1.2);await ft(`crate_`+g.id);",
  "window.TVx?await TVx.emerge(t,e,g.id):window.TVart&&TVart.reveal(t,e,g.id);window.TVx&&TVx.godFree(g.id);await Te(window.TVx?1.7:1.2);await ft(`crate_`+g.id);"),
 ("document.body.classList.contains(`touch`)?`USE · `:`[E] `)+n.label",
  "document.body.classList.contains(`touch`)?`USE · `:/^Pry Open /.test(n.label)?`[E / Y] `:`[E] `)+n.label"),
 # 11 gift card: signature line + Coming teaser list, crate shards on claim
 ("await lt(pm?`PERMANENT GIFT`:`THIS RUN`,pm?`${g.name}'s gift is yours for good. It returns every run and can be merged in the shop.`:`${g.name}'s gift lasts only this run.`,[{name:r.name,img:r.img,desc:r.desc+(pm?` · PERMANENT`:` · THIS RUN`)}]);",
  "window.TVx&&TVx.showComing(!0);await lt(pm?`PERMANENT GIFT`:`THIS RUN`,(pm?`${g.name}'s gift is yours for good. It returns every run and can be merged in the shop.`:`${g.name}'s gift lasts only this run.`)+(window.TVx?TVx.sigLine(g.id):``),[{name:r.name,img:r.img,desc:r.desc+(pm?` · PERMANENT`:` · THIS RUN`)+(window.TVx?TVx.sigDesc(g.id):``)}]);window.TVx&&(TVx.showComing(!1),TVx.crateClaimed(g.id));"),
 # 12 frame tick (real delta e, scaled delta t)
 ("h.uniforms.flash.value=be*.5,It(),OCU(e),p.render()",
  "h.uniforms.flash.value=be*.5,It(),OCU(e),window.TVx&&TVx.tick(e,t),p.render()"),
 # ---- v9.12.0 EGC-11 port: The Druid, run variability, first-clear unlock, close action camera, phone controls ----
 # 13 The Druid: placeholder body = Misty's orc.glb (frost tint, hammer and rune bands added by the add-on), 160 HP
 ("let t=ae(e,e===`orc`?2.015:e===`archer`?1.02:1,8956518)", "let t=ae(e===`druid`?`orc`:e,e===`orc`||e===`druid`?2.015:e===`archer`?1.02:1,8956518)"),
 ("maxHp:e===`orc`?160:120", "maxHp:e===`orc`||e===`druid`?160:120"),
 # 14 Druid per-frame (charge glow, busy timer, dash cooldown)
 ("t.hero===`orc`&&__vgTick(t,e);", "t.hero===`orc`&&__vgTick(t,e);t.hero===`druid`&&window.TVx&&TVx.druidTick(t,e);"),
 # 15 camera-relative movement and dodge (close camera yaw / orbit)
 ("let o=(R.mv?new W(R.mv.x,0,R.mv.z):new W(+!!de.KeyD-!!de.KeyA,0,+!!de.KeyS-!!de.KeyW));if(", "let o=(R.mv?new W(R.mv.x,0,R.mv.z):new W(+!!de.KeyD-!!de.KeyA,0,+!!de.KeyS-!!de.KeyW));window.TVx&&TVx.camRel(o);if("),
 ("let n=(R.mv?new W(R.mv.x,0,R.mv.z):new W(+!!de.KeyD-!!de.KeyA,0,+!!de.KeyS-!!de.KeyW));e.dodgeDir", "let n=(R.mv?new W(R.mv.x,0,R.mv.z):new W(+!!de.KeyD-!!de.KeyA,0,+!!de.KeyS-!!de.KeyW));window.TVx&&TVx.camRel(n);e.dodgeDir"),
 # 16 Druid move speed 6.8, x0.55 while charging or busy (not the generic x0.35 attack lock), 0.9 s charge
 ("let r=(t.hero===`orc`?6.6:6.1)*", "let r=(t.hero===`orc`?6.6:t.hero===`druid`?6.8:6.1)*"),
 ("t.charging&&(r*=.55),t.lockT>0&&(r*=.35)", "(t.charging||t.druidBusy>0)&&(r*=.55),t.lockT>0&&!(t.druidBusy>0)&&(r*=.35)"),
 ("t.hero===`orc`&&t.charging?t.play(`CrossRendCharge`)", "(t.hero===`orc`||t.hero===`druid`)&&t.charging?t.play(`CrossRendCharge`)"),
 ("(t.hero===`orc`?1.2:.8)*L.mods.chargeMul", "(t.hero===`orc`?1.2:t.hero===`druid`?.9:.8)*L.mods.chargeMul"),
 # 17 Druid dash: 18 m/s for 0.16 s, 0.8 s cooldown
 ("n.addScaledVector(t.dodgeDir,15*e)", "n.addScaledVector(t.dodgeDir,(t.dashV||15)*e)"),
 ("if(e.dodgeT>0||e.stam<t||!e.alive)return;window.TVx&&TVx.flash(.08);", "if(e.dodgeT>0||e.stam<t||!e.alive||e.dashCD>0)return;window.TVx&&TVx.flash(.08);"),
 ("e.play(`Dodge`,{once:!0,speed:1.4}),e.lockT=.3,i.play(`dodge`)", "e.play(`Dodge`,{once:!0,speed:1.4}),e.lockT=.3,i.play(`dodge`),e.hero===`druid`&&window.TVx&&TVx.druidDash(e)"),
 # 18 Druid attack: hold = charge the ice hammer, release = slam
 ("}else V.holdT=0,Le()}}function Ne(){V&&V.charging&&(V.charging=!1,V.hero===`orc`?__vgCR(V.charge):Fe(V.charge),V.charge=0)}",
  "}else if(V.hero===`druid`){if(V.atkCD>0||V.druidBusy>0||V.dodgeT>0)return;V.charging=!0,V.charge=0,V.fullFx=!1,window.TVx&&TVx.druidBegin(V)}else V.holdT=0,Le()}}function Ne(){V&&V.charging&&(V.charging=!1,V.hero===`orc`?__vgCR(V.charge):V.hero===`druid`?window.TVx&&TVx.druidSlam(V,V.charge):Fe(V.charge),V.charge=0)}"),
 # 19 chill (Druid hammer / magic): enemies x0.5, bosses x0.65 move speed
 ("let t=o.speed*+(c>o.range*.8)", "let t=o.speed*(r.chillT>0?.5:1)*+(c>o.range*.8)"),
 ("a.speed*t.speedMul*", "a.speed*t.speedMul*(t.chillT>0?.65:1)*"),
 # 20 close action camera (Misty's auto-follow arm); falls back to the classic web camera when off
 ("function De(e){if(L.cine&&L.cine.camFn)L.cine.camFn(e);else if(V){", "function De(e){if(L.cine&&L.cine.camFn)L.cine.camFn(e);else if(V&&window.TVx&&TVx.camFollow&&TVx.camFollow(e,B,V,L));else if(V){"),
 # 21 Frozen Encore fallback: Misty's 1500 HP, body x1.10
 ("return Object.assign({},e,{name:`FROZEN ENCORE`,hp:e.hp*1.25,", "return Object.assign({},e,{name:`FROZEN ENCORE`,hp:1500,scale:e.scale*1.1,"),
 # 22 run variability: 50/50 per realm with a no-repeat window of 2 lineups (forced ?boss= still wins)
 ("a=t&&n.includes(t)?t:n[Math.floor(Math.random()*2)]", "a=t&&n.includes(t)?t:window.TVx&&TVx.lineupBoss?TVx.lineupBoss(e,n):n[Math.floor(Math.random()*2)]"),
 # 23 realm cleared -> first Frostreach-then-Inferno clear unlocks The Druid (line plays once)
 ("L.beaten.push(a),o.bossesDefeated.includes(a)||o.bossesDefeated.push(a),s()}async function jt",
  "L.beaten.push(a),o.bossesDefeated.includes(a)||o.bossesDefeated.push(a),s();window.TVx&&TVx.realmCleared&&await TVx.realmCleared(e,a,ft)}async function jt"),
 # 24 The Druid speaker + Misty's own first-clear line (verbatim, Unity VoidFirstClearDruidUnlock / Godot dialogue.json)
 ("ymir:{name:`Ymir`,img:`ymir`,color:`#e0f0ff`}},Pf={", "ymir:{name:`Ymir`,img:`ymir`,color:`#e0f0ff`},druid:{name:`The Druid`,img:null,color:`#40e6ff`}},Pf={druid_unlock:{cam:`hero`,lines:[[`druid`,`Frostreach and Inferno fall before you. Take my ice hammer and rune-bound magic—the wilds are yours to command.`]]},"),
 # 25 hero name / portrait / win + menu text for The Druid (no portrait of his own yet)
 ("V?V.hero===`orc`?`Orc`:`Archer`:`hero`", "V?V.hero===`orc`?`Orc`:V.hero===`druid`?`Druid`:`Archer`:`hero`"),
 ("replace(/\\{heroimg\\}/g,V?V.hero:`archer`)", "replace(/\\{heroimg\\}/g,V?V.hero===`druid`?``:V.hero:`archer`)"),
 ("`${V.hero===`orc`?`Varga`:`Lyriel`} broke ${a.name}.", "`${V.hero===`orc`?`Varga`:V.hero===`druid`?`The Druid`:`Lyriel`} broke ${a.name}."),
 ("Last hero: ${o.lastHero===`orc`?`Orc`:`Archer`}", "Last hero: ${o.lastHero===`orc`?`Orc`:o.lastHero===`druid`?`Druid`:`Archer`}"),
 # 26 v9.12 deploy: tripo-p4.js wiring removed; preload only the four god bodies the reliquary emergence uses (Godot god_def full_model_path)
 ("...(window.TVtripo?TVtripo.MODELS:[])]", "`ice_monster`,`ice_queen`,`fire_demon`,`lioness`,...(window.TVtripo?TVtripo.MODELS:[])]"),
]
for a, b in P:
    n = s.count(a)
    if n != 1:
        sys.exit(f"anchor matched {n}x: {a[:80]}")
    s = s.replace(a, b)
open(dst, 'w', encoding='utf-8').write(s)
print("patched", len(P), "anchors;", hashlib.sha256(s.encode()).hexdigest()[:16])
