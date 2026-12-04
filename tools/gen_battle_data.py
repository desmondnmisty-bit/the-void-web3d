#!/usr/bin/env python3
"""Converts the Godot battle data (.tres + EnemyDef/HeroDef tables) into site/data/battle.json.
Usage: gen_battle_data.py <godot project dir> <out json>
Sources: data/battle/{rules,difficulty/*,encounters/*,enemies/*,party/*,items/*}.tres, data/abilities/*.tres,
scripts/data/enemy_def.gd (visual rows), scripts/data/hero_def.gd (party model rows)."""
import json, os, re, sys

root = sys.argv[1] if len(sys.argv) > 1 else '/workspace/void_godot_egc11'
out = sys.argv[2] if len(sys.argv) > 2 else 'site/data/battle.json'

# ------------------------------------------------------------------ Godot value parser
class P:
    def __init__(s, t): s.t, s.i = t, 0
    def ws(s):
        while s.i < len(s.t) and s.t[s.i] in ' \t\r\n': s.i += 1
    def val(s):
        s.ws(); t = s.t; c = t[s.i]
        if c == '"': return s.string()
        if c == '{': return s.dict()
        if c == '[': return s.arr(']')
        m = re.compile(r'-?\d+(?:\.\d+)?(?:e[+-]?\d+)?').match(t, s.i)
        if m and (t[m.end():m.end()+1] in ',)]} \n\r' or m.end() == len(t)):
            s.i = m.end(); return float(m.group()) if ('.' in m.group() or 'e' in m.group()) else int(m.group())
        m = re.compile(r'[A-Za-z_][A-Za-z0-9_]*(?:\[[A-Za-z0-9_]*\])?').match(t, s.i)
        name = m.group(); s.i = m.end()
        if name in ('true', 'false'): return name == 'true'
        if name == 'null': return None
        if t[s.i] == '(':
            s.i += 1; args = s.list(')')
            if name == 'Color': return [round(a, 4) for a in args]
            if name == 'ExtResource': return {'ext': args[0]}
            if name.startswith('Packed'): return args[0] if args and isinstance(args[0], list) else args
            if name.startswith('Array'): return args[0] if args else []
            return {name: args}
        raise ValueError('bad value at %r' % t[s.i - 20:s.i + 20])
    def string(s):
        j = s.i + 1; buf = ''
        while s.t[j] != '"':
            if s.t[j] == '\\': j += 1; buf += {'n': '\n', 't': '\t'}.get(s.t[j], s.t[j])
            else: buf += s.t[j]
            j += 1
        s.i = j + 1; return buf
    def list(s, close):
        out = []
        while True:
            s.ws()
            if s.t[s.i] == close: s.i += 1; return out
            out.append(s.val()); s.ws()
            if s.t[s.i] == ',': s.i += 1
    def arr(s, close): s.i += 1; return s.list(close)
    def dict(s):
        s.i += 1; d = {}
        while True:
            s.ws()
            if s.t[s.i] == '}': s.i += 1; return d
            k = s.val(); s.ws(); assert s.t[s.i] == ':'; s.i += 1; d[k] = s.val(); s.ws()
            if s.t[s.i] == ',': s.i += 1

def tres(path):
    txt = open(path, encoding='utf8').read()
    ext = {m.group(2): m.group(1) for m in re.finditer(r'\[ext_resource [^\]]*?path="([^"]+)"[^\]]*?id="([^"]+)"', txt)}
    body = txt.split('[resource]', 1)[1]
    props = {}
    lines = body.strip().split('\n'); i = 0
    while i < len(lines):
        ln = lines[i]
        m = re.match(r'(\w+) = (.*)$', ln)
        if m:
            val = m.group(2)
            while val.count('{') > val.count('}') or val.count('(') > val.count(')') or val.count('[') > val.count(']'):
                i += 1; val += '\n' + lines[i]
            props[m.group(1)] = P(val).val()
        i += 1
    def fix(v):
        if isinstance(v, dict) and set(v) == {'ext'}:
            p = ext.get(v['ext'], ''); return os.path.splitext(os.path.basename(p))[0]
        if isinstance(v, list): return [fix(x) for x in v]
        return v
    props = {k: fix(v) for k, v in props.items()}
    props.pop('script', None)
    return props

def gd_defaults(script):
    """Exported defaults of a Resource script (.tres files only store values that differ from them)."""
    d = {}
    for m in re.finditer(r'^@export(?:_\w+(?:\([^)]*\))?)? var (\w+)(?:: [\w\[\], ]+)? = (.+)$', open(os.path.join(root, 'scripts/data', script), encoding='utf8').read(), re.M):
        k, v = m.groups()
        v = re.sub(r'\s*#.*$', '', v)
        if v.startswith('Color.'): continue
        try: d[k] = P(v).val()
        except Exception: pass
    return d

def folder(sub, script=None):
    d = os.path.join(root, sub); res = {}; base = gd_defaults(script) if script else {}
    for f in sorted(os.listdir(d)):
        if f.endswith('.tres'): res[f[:-5]] = {**base, **tres(os.path.join(d, f))}
    return res

# ------------------------------------------------------------------ EnemyDef / HeroDef (GDScript match tables)
# ------------------------------------------------------------------ FusedGodRoster / BossDef constants used by EnemyDef rows
def _roster():
    path = os.path.join(root, 'scripts/data/fused_god_roster.gd')
    if not os.path.exists(path): return []
    t = open(path, encoding='utf8').read()
    i = t.index('const GODS: Array = ['); j = t.index('\n]\n', i)
    body = re.sub(r'#.*', '', t[i + len('const GODS: Array = '):j + 2])
    rows = P(body).val()
    for r in rows: r['color'] = [round(float(x), 4) for x in r['color']]
    return rows
ROSTER = _roster()
_bd = open(os.path.join(root, 'scripts/data/boss_def.gd'), encoding='utf8').read() if os.path.exists(os.path.join(root, 'scripts/data/boss_def.gd')) else ''
_m = re.search(r'const TRIPLE_FUSION_NAME: String = "([^"]+)"', _bd); TRIPLE_FUSION_NAME = _m.group(1) if _m else ''
_m = re.search(r'const FUSED_COLOR: Color = Color\(([^)]*)\)', _bd); FUSED_COLOR = _m.group(1) if _m else '1, 0, 1'
def god_name(i):  # FusedGodRoster.god_name
    n = ROSTER[i % len(ROSTER)]['name'] if ROSTER else ''
    return n if n else TRIPLE_FUSION_NAME
def capitalize(s):  # Godot String.capitalize() for these all-caps names
    return ' '.join(w.capitalize() for w in s.replace('_', ' ').split())
def _expr(raw):
    raw = raw.replace('BossDef.FUSED_COLOR', 'Color(%s)' % FUSED_COLOR)
    raw = re.sub(r'FusedGodRoster\.row\((\d+)\)\["color"\] as Color', lambda g: 'Color(%s)' % ', '.join(str(x) for x in ROSTER[int(g.group(1))]['color']), raw)
    raw = re.sub(r'FusedGodRoster\.speed_factor\((\d+)\)', lambda g: repr(ROSTER[int(g.group(1))]['speed_factor']), raw)
    raw = re.sub(r'^(-?[\d.]+) \* (-?[\d.]+)$', lambda g: repr(round(float(g.group(1)) * float(g.group(2)), 6)), raw.strip())
    return raw

def gd_table(path, key_re):
    txt = open(path, encoding='utf8').read(); cases = {}; cur = None
    lines = txt.split('\n'); i = -1
    while i + 1 < len(lines):
        i += 1; ln = lines[i]
        s = ln.strip()
        if re.match(r'(?:e|h)\.\w+ = ', s):
            while s.count('{') > s.count('}') or s.count('[') > s.count(']') or s.count('(') > s.count(')'):
                i += 1; s += ' ' + lines[i].strip()
        m = re.match(key_re, s)
        if m: cur = m.group(1); cases.setdefault(cur, {}); continue
        if cur is None: continue
        m = re.match(r'(?:e|h)\.(\w+) = (.*)$', s)
        if not m: continue
        raw = _expr(re.sub(r'\s+#.*$', '', m.group(2)))
        raw = re.sub(r'Color\.hex\(0x([0-9a-fA-F]+)\)', lambda g: '"#%s"' % g.group(1)[:6], raw)
        raw = re.sub(r'PackedStringArray\((\[.*\])\)', r'\1', raw)
        raw = re.sub(r'Color\(([^)]*)\)', r'Color(\1)', raw)
        try: cases[cur][m.group(1)] = P(raw).val()
        except Exception as ex: print('skip', cur, m.group(1), raw, ex)
    return cases

enemy_vis = gd_table(os.path.join(root, 'scripts/data/enemy_def.gd'), r'"(\w+)":')
hero_txt = open(os.path.join(root, 'scripts/data/hero_def.gd'), encoding='utf8').read()
hero_vis = {}
hero_const = {m.group(1): m.group(2).strip() for m in re.finditer(r'^const (\w+): \w+ = (.+)$', hero_txt, re.M)}
for key, cond in (('druid', r'if hero_key == "druid":'), ('orc', r'elif hero_key == "orc":'), ('archer', r'else:')):
    pass
hero_vis = gd_table(os.path.join(root, 'scripts/data/hero_def.gd'), r'(?!x)x') or {}
# hero_def uses if/elif, not match; parse by hand
for key, start in (('druid', 'if hero_key == "druid":'), ('orc', 'elif hero_key == "orc":'), ('archer', 'else:\n\t\th.key = "archer"')):
    i = hero_txt.index(start); seg = hero_txt[i:i + 700].split('\n')[1:]; d = {}
    for ln in seg:
        s = ln.strip()
        if s.startswith('elif') or s.startswith('else:') or s.startswith('return'): break
        m = re.match(r'h\.(\w+) = (.*)$', s)
        if m:
            raw = m.group(2).strip()
            # `A if legacy_druid_placeholder else B`: the shipped value is B (the legacy switch defaults to false)
            if ' if ' in raw and ' else ' in raw: raw = raw.split(' else ', 1)[1].strip()
            raw = hero_const.get(raw, raw)
            if raw == 'Color.BLACK': continue  # Godot skips a BLACK placeholder tint, so the web gets none
            raw = re.sub(r'Color\(([^)]*)\)', r'Color(\1)', raw)
            try: d[m.group(1)] = P(raw).val()
            except Exception: pass
    hero_vis[key] = d

def rel(path):  # res://assets/models/x.glb -> x
    return os.path.splitext(os.path.basename(path))[0] if path else ''

abilities = folder('data/abilities', 'ability_def.gd')
items = folder('data/battle/items', 'battle_item_def.gd')
party = folder('data/battle/party', 'battler_def.gd')
enemies = folder('data/battle/enemies', 'battler_def.gd')
encounters = folder('data/battle/encounters', 'battle_encounter.gd')
difficulty = folder('data/battle/difficulty', 'battle_difficulty.gd')
rules = tres(os.path.join(root, 'data/battle/rules.tres'))
# BattleRules defaults come from the script, so read the exported defaults
rtxt = open(os.path.join(root, 'scripts/data/battle_rules.gd')).read()
for m in re.finditer(r'@export var (\w+): (\w+) = (.+)$', rtxt, re.M):
    k, ty, v = m.groups()
    if k in rules: continue
    rules[k] = {'float': float, 'int': int}.get(ty, lambda x: x.strip('"'))(v) if ty in ('float', 'int') else v.strip('"')

for e in enemies.values():
    e['portrait'] = rel(e.pop('portrait_path', ''))
    e['accent'] = e.get('accent') or [1.0, 0.0, 0.5]
    e['visual'] = enemy_vis.get(e['visual_key'], {})
    if 'model_path' in e['visual']: e['visual']['model'] = rel(e['visual'].pop('model_path'))
    if 'clip_donor' in e['visual']: e['visual']['clip_donor'] = rel(e['visual']['clip_donor'])
for p in party.values():
    v = dict(hero_vis.get(p['visual_key'], {}))
    p['portrait'] = rel(p.pop('portrait_path', '') or v.get('portrait_path', ''))
    if 'model_path' in v: v['model'] = rel(v.pop('model_path'))
    v.pop('portrait_path', None)
    p['visual'] = v
# BattleCatalog._apply_fusion_name: rotation gods take FusedGodRoster.god_name (title case), god 1 BossDef.TRIPLE_FUSION_NAME
def _fidx(r):
    i = r.get('fused_god_index', -1)
    return i if isinstance(i, int) and i >= 0 else (0 if r.get('uses_fusion_name') else -1)
for e in enemies.values():
    if _fidx(e) >= 0:
        e['display_name'] = capitalize(god_name(_fidx(e)))
        if not e.get('lore'): e['lore'] = ROSTER[_fidx(e) % len(ROSTER)].get('lore', '') if ROSTER else ''
for enc in encounters.values():
    if _fidx(enc) >= 0: enc['title'] = capitalize(god_name(_fidx(enc)))
for enc in encounters.values():
    enc['bonus_table'] = enc.get('bonus_table', '')
    enc.setdefault('party', [])

data = {
    'source': 'Godot void-all-merge-1203 + void-kits-1203 (data/battle/*.tres, data/abilities/*.tres, enemy_def.gd, hero_def.gd)',
    'rules': rules, 'difficulty': difficulty, 'difficulty_order': ['easy', 'normal', 'hard'],
    'default_party': ['archer', 'orc', 'druid'],
    'roster': ROSTER, 'abilities': abilities, 'items': items, 'party': party, 'enemies': enemies, 'encounters': encounters,
    'kill_shards': 2, 'elite_kill_shards': 8,
}
os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
json.dump(data, open(out, 'w'), indent=1, sort_keys=True)
print('wrote', out, len(json.dumps(data)), 'bytes;', len(abilities), 'abilities,', len(enemies), 'enemies,', len(encounters), 'encounters')
