#!/usr/bin/env python3
"""v9.16.0: let ranged enemies take per-def cast / kite parameters (Godot EnemyDef cast_* / keep_away) so the Ice Sprite
behaves like Godot.  Applied in place on top of the v9.13 bundle; every anchor must match exactly once.
Defaults keep the spirit exactly as before (cast range 5-12, windup .6, projectile 11 m/s 9 dmg, cooldown 1.5-2.5)."""
import sys
path = sys.argv[1]
s = open(path, encoding='utf-8').read()
P = [
 # cast gate + windup from def
 ("if(o.ranged&&c>5&&c<12&&r.cd<=0&&Math.random()<.02)r.state=`cast`,r.t=.6,r.play(`ChillTouch`,{once:!0}),i.play(`telegraph`);else if(c<o.range&&r.cd<=0)",
  "if(o.ranged&&c>(o.castMin||5)&&c<(o.castMax||12)&&r.cd<=0&&Math.random()<.02)r.state=`cast`,r.t=o.castWind||.6,r.play(`ChillTouch`,{once:!0}),i.play(`telegraph`);else if(o.keepAway&&window.TVvar)TVvar.kite(r,o,a,l,c,e);else if(c<o.range&&r.cd<=0)"),
 # projectile origin height / speed / damage + cooldown from def
 ("Ge(a.clone().setY(1.4),l,11,9,o.color,.25),i.play(`shoot`),r.state=`recover`,r.t=.4,r.cd=t(1.5,2.5)",
  "Ge(a.clone().setY(1.4+(o.hover||0)),l,o.castSpeed||11,o.castDmg||9,o.color,.25),i.play(`shoot`),r.state=`recover`,r.t=.4,r.cd=o.castCd?t(o.castCd[0],o.castCd[1]):t(1.5,2.5)"),
]
for a, b in P:
    n = s.count(a)
    if n != 1:
        sys.exit(f"anchor matched {n}x: {a[:80]}")
    s = s.replace(a, b)
open(path, 'w', encoding='utf-8').write(s)
print(f"patched {len(P)} anchors")
