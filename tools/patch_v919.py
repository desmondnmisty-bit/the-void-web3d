#!/usr/bin/env python3
"""v9.19.0 bundle hooks for the Godot void-all-merge-1203 port (applied in place; every anchor must match exactly once).
 1 TVfx.T exposes PointLight / Group / Torus (glows, halo).
 2 the realm loop ticks a procedural boss (static fused-god models) like enemies and crates.
 3 the Void Draw asks TVfg for this arrival's boss (FusedGodRoster rotation; ?pair-fusion keeps the old pair fusion).
 4 TVfg.boss runs right after the boss is built (procedural body, VoidHalo, VoidGlow).
 5 Godot Boss 'sweep' (Colossus Sweeping Arm: circle at reach 3, radius 3.6, windup .9, 24 dmg, telegraph).
 6 Enemy strike extras (Godot Enemy._strike swing_sfx / strike_shake / strike_sfx) via TVtripo.strike.
 8 pause menu freezes the music bed (Godot Events.pause_toggled -> Sfx.set_music_paused).
 7 Godot BossDef move lists: Colossus +sweep, Lyra +nova, Golem +stomp, Enchantress +nova (anims already present)."""
import sys
path = sys.argv[1]
s = open(path, encoding='utf-8').read()
P = [
 ("T:{Mesh:X,Ring:to,Circle:Ja,Basic:Ii,Color:J,V3:W,Cyl:Ya}", "T:{Mesh:X,Ring:to,Circle:Ja,Basic:Ii,Color:J,V3:W,Cyl:Ya,PL:ns,G:or,Torus:ro,Scene:mr,PCam:Qo,DL:as,HL:Bo,Renderer:Yu,Box3:kr}"),
 ("L.boss&&L.boss.mixer&&L.boss.mixer.update(t),", "L.boss&&L.boss.mixer&&L.boss.mixer.update(t),L.boss&&L.boss.__tp&&TVtripo.tick(L.boss,t),"),
 ("./models/${r}.glb?v=916", "./models/${r}.glb?v=919"),
 ("player:()=>V,killAll:", "player:()=>V,spawn:(e,p)=>Je(e,p),killAll:"),  # test hook (TVdbg is dev-only)
 ("function _e(t){L.paused=t,", "function _e(t){L.paused=t,window.TVmusic&&TVmusic.paused(t),"),  # Sfx.set_music_paused on the pause menu
 ("let a=tt(L.beaten[0],L.beaten[1]);", "let a=window.TVfg?TVfg.pick(L.beaten[0],L.beaten[1]):tt(L.beaten[0],L.beaten[1]);"),
 ("let r=nt(t);", "let r=nt(t);window.TVfg&&TVfg.boss(r,t);"),
 ("case`charge`:return e.state=`chargeWind`", "case`sweep`:Ve(a.clone().addScaledVector(l,3),3.6,.9,24,s),i.play(`telegraph`);break;case`charge`:return e.state=`chargeWind`"),
 ("o.elite&&(ve(.2),i.play(`slam`)),r.state=`recover`", "window.TVtripo&&TVtripo.strike&&TVtripo.strike(r),o.elite&&(ve(.2),i.play(`slam`)),r.state=`recover`"),
 ("moves:[`slam`,`line`,`stomp`,`nova`],anim:{slam:`GlacierSlam`", "moves:[`slam`,`line`,`stomp`,`nova`,`sweep`],anim:{slam:`GlacierSlam`"),
 ("moves:[`ring`,`volley`,`blink`,`line`,`triple`],anim:{ring:`ChordRing`", "moves:[`ring`,`volley`,`blink`,`line`,`triple`,`nova`],anim:{ring:`ChordRing`"),
 ("moves:[`slam`,`charge`,`line`,`volley`,`nova`],anim:{slam:`MagmaFist`", "moves:[`slam`,`charge`,`line`,`volley`,`nova`,`stomp`],anim:{slam:`MagmaFist`"),
 ("moves:[`volley`,`blink`,`ring`,`summon`,`slam`],anim:{volley:`EmberHex`", "moves:[`volley`,`blink`,`ring`,`summon`,`slam`,`nova`],anim:{volley:`EmberHex`"),
]
for a, b in P:
    n = s.count(a)
    if n != 1:
        sys.exit(f"anchor matched {n}x: {a[:80]}")
    s = s.replace(a, b)
open(path, 'w', encoding='utf-8').write(s)
print(f"patched {len(P)} anchors")
