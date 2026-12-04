"""v9.19.0 camera parity hooks (run after patch_v919.py; every anchor must match exactly once).
 1 Godot CameraRig shake: FastNoiseLite jitter (0.55 x trauma^2 + timed), roll 0.035, decay 1.8, timed shake (TVshake).
 4 Hud._on_rush Blood Rush texts.
 3 Boss phase banners from BossDef.phase_titles (kits).
 2 Godot CameraRig._fade_occluders: blocked when 0<s<1 and within 1.8 m of the camera->hero segment, alpha 0.25, lerp 0.2/frame."""
import sys
path = sys.argv[1]
s = open(path, encoding='utf-8').read()
OLD_SHAKE = "let n=L.trauma*L.trauma;n>0&&(f.position.x+=t(-1,1)*n*.6,f.position.y+=t(-1,1)*n*.5,f.position.z+=t(-1,1)*n*.4),f.lookAt(B.look),n>0&&(f.rotation.z+=t(-1,1)*n*.03),Math.abs(f.fov-B.fov)>.01&&(f.fov=B.fov,f.updateProjectionMatrix()),L.trauma=Math.max(0,L.trauma-e*1.6)"
P = [
 ("f.position.copy(B.pos);" + OLD_SHAKE, "f.position.copy(B.pos);if(window.TVshake)TVshake.apply(f,B,L,e);else{" + OLD_SHAKE + "}"),
 ("if(s>-.15&&s<1){let qx=cx+dx*Math.max(0,s)-u.x,qz=cz+dz*Math.max(0,s)-u.z;hit=Math.hypot(qx,qz)<u.rad+1.2}let tg=hit?.3:1;", "if(s>0&&s<1){let qx=cx+dx*s-u.x,qz=cz+dz*s-u.z;hit=Math.hypot(qx,qz)<1.8}let tg=hit?.25:1;"),
 ("function OCU(dt){if(!V||!P||L.state!==`play`&&!L.cine)return;", "function OCU(dt){if(!V||!P||L.state!==`play`||L.cine)return;"),  # FOLLOW mode only
 ("u.a+=(tg-u.a)*k;if(Math.abs(u.a-tg)<.01)u.a=tg;", "u.a+=(tg-u.a)*.2;if(Math.abs(u.a-1)<.01)u.a=1;"),
 ("let fade=u.a<.995;for(let q of u.", "let fade=u.a<1;for(let q of u."),
 ('t.innerHTML=n?`🩸 BLOOD RUSH <b>${V.rushT.toFixed(1)}s</b><small>+30% move · +25% atk spd · 10% lifesteal</small>`:r>0?`🩸 Blood Rush <b>${Math.ceil(r)}s</b>`:`🩸 Blood Rush ready <b>${document.body.classList.contains(`touch`)?`[RUSH]`:`[Q]`}</b>`,', 't.textContent=n?`BLOOD RUSH  ${V.rushT.toFixed(1)}s   +30% move · +25% atk spd · 10% lifesteal`:r>0?`Blood Rush  ${Math.ceil(r)}s`:`Blood Rush ready  [Q / RB / RUSH]`,'),  # Hud._on_rush texts (Godot)
 ('z(t.phase===2?`PHASE II`:`FINAL PHASE`,a.name,', 'z(a.phaseTitles&&a.phaseTitles.length>=t.phase-1?a.phaseTitles[t.phase-2]:t.phase===2?`PHASE II`:`FINAL PHASE`,a.name,'),  # Boss._check_phase: BossDef.phase_titles banners (Dec 3 kits)
  # BossTelegraph.setup_ring: annulus(0.85, 1, 72), colour x (outline_boost 1.5 + 0.4), ring_height 0.3
 ("function Ue(e,t,n,r,i){let a=new X(new to(.85,1,64),new Ii({color:new J(i).multiplyScalar(4),", "function Ue(e,t,n,r,i){let a=new X(new to(.85,1,72),new Ii({color:new J(i).multiplyScalar(1.9),"),
 ("a.rotation.x=-Math.PI/2,a.position.set(e.x,.4,e.z),d.add(a),L.telegraphs.push({mesh:a,t:0,dur:t/n,shape:`ring`", "a.rotation.x=-Math.PI/2,a.position.set(e.x,.3,e.z),d.add(a),L.telegraphs.push({mesh:a,t:0,dur:t/n,shape:`ring`"),
]
for a, b in P:
    n = s.count(a)
    if n != 1:
        sys.exit(f"anchor matched {n}x: {a[:80]}")
    s = s.replace(a, b)
open(path, 'w', encoding='utf-8').write(s)
print(f"patched {len(P)} anchors")
