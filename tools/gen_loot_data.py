#!/usr/bin/env python3
"""Converts Godot AbilityDef / LootTable .tres files into the web build's JSON (single source of truth = Godot).
Usage: gen_loot_data.py <godot_project> <out_dir>"""
import re, json, sys, glob, os
root, out = sys.argv[1], sys.argv[2]
RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary']
def val(v):
    v = v.strip()
    if v.startswith('"') and v.endswith('"'): return json.loads(v)
    if v.startswith('{'): return json.loads(v)
    try: return float(v) if ('.' in v or 'e' in v) else int(v)
    except ValueError: return v
def props(block):
    d = {}
    for line in block.strip().splitlines():
        m = re.match(r'(\w+)\s*=\s*(.*)', line)
        if m: d[m.group(1)] = val(m.group(2))
    return d
abil = {}
for f in sorted(glob.glob(root + '/data/abilities/*.tres')):
    t = open(f, encoding='utf-8').read(); body = t.split('[resource]')[1]
    p = props(body); p.pop('script', None); abil[p['id']] = p
tables = {}
for f in sorted(glob.glob(root + '/data/loot/*.tres')):
    t = open(f, encoding='utf-8').read()
    subs = {}
    for m in re.finditer(r'\[sub_resource type="Resource" id="(\w+)"\]\n(.*?)(?=\n\[|\Z)', t, re.S):
        p = props(m.group(2)); p.pop('script', None); subs[m.group(1)] = p
    res = props(t.split('[resource]')[1]); ids = re.findall(r'SubResource\("(\w+)"\)', t.split('[resource]')[1])
    ents = []
    for i in ids:
        e = subs[i]
        ents.append({'kind': 'item' if e.get('kind', 0) == 1 else 'shards', 'item': e.get('item_id', ''), 'min': e.get('amount_min', 1), 'max': e.get('amount_max', 1), 'weight': e.get('weight', 1.0), 'rarity': e.get('rarity', 0)})
    tables[res['id']] = {'id': res['id'], 'dropChance': res.get('drop_chance', 1.0), 'rolls': res.get('rolls', 1), 'nothingWeight': res.get('nothing_weight', 0.0), 'entries': ents}
os.makedirs(out, exist_ok=True)
json.dump({'source': 'Godot data/abilities/*.tres', 'abilities': abil}, open(out + '/abilities.json', 'w'), indent=1, ensure_ascii=False)
json.dump({'source': 'Godot data/loot/*.tres', 'rarities': RARITY, 'tables': tables}, open(out + '/loot.json', 'w'), indent=1)
print(len(abil), 'abilities,', len(tables), 'tables')
