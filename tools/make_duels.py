#!/usr/bin/env python3
"""Builds data/duels.json from data/battle.json: one 1v1 duel + finisher per boss and fused god.
Names and moves come only from battle.json (no invented lore). Run: python3 -I tools/make_duels.py"""
import json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = json.load(open(os.path.join(root, 'data/battle.json')))
MODEL = {  # enemy id -> (glb, tint-or-None, 'real' height in metres for the duel stage)
 'ice_monster': ('ice_monster', None, 4.6), 'fire_demon': ('fire_demon', None, 4.4),
 'frostfire_colossus': ('frostfire_colossus_1210', None, 4.6), 'frostfire_titan': ('frostfire_hydra_titan', '#9fd8ff', 5.0),
 'infernal_harpwarden': ('fire_demon', '#ff7a2a', 4.8), 'neon_abyss_queen': ('minion', '#9a7cff', 2.6),
 'void_god': ('void_god', None, 5.0), 'void_god_2': ('void_god_2', None, 5.0), 'void_god_3': ('void_god_3', None, 5.0), 'void_god_4': ('void_god_4', None, 5.0),
 'void_god_5': ('runebound_abyssal_warden', None, 4.8), 'void_god_6': ('rune_scarred_warlord', None, 4.6), 'void_god_7': ('crystalhorn_colossus', None, 4.8),
 'void_god_8': ('horned_garden_horror', None, 4.6), 'void_god_9': ('stormfire_empress', None, 4.4), 'void_god_10': ('forest_guardians_scribe', None, 4.4),
 'void_god_11': ('voidfang_revenant', None, 4.4), 'void_god_12': ('eclipse_valkyrie', None, 4.4), 'void_god_13': ('abyssal_mire_leviathan', None, 4.8),
 'void_god_14': ('frostfire_colossus_1210', None, 4.8), 'void_god_15': ('hydra_fire_golem', None, 4.8), 'void_god_16': ('verdant_void_colossus', None, 4.8),
 'void_god_17': ('infernal_crystal_warlord', None, 4.6), 'void_god_18': ('frostfire_hydra_titan', None, 5.0), 'void_god_19': ('crimson_valkyrie', None, 4.4),
 'void_god_20': ('frostfallen_valkyrie', None, 4.4), 'void_god_21': ('emberthorn_warden', None, 4.6), 'void_god_22': ('voidwing_archmage', None, 4.4),
 'void_god_23': ('infernal_warlord', None, 4.6), 'void_god_24': ('frostbound_warlord', None, 4.6), 'void_god_25': ('voidhorn_warlord', None, 4.6),
 'void_god_26': ('verdant_rift_demon', None, 4.6), 'void_god_27': ('doomtusk_warbridge', None, 4.8)}
ENC = {'frost_colossus': 'frostfire_colossus', 'frost_titan': 'frostfire_titan', 'inferno_harpwarden': 'infernal_harpwarden', 'abyss_queen': 'neon_abyss_queen'}
for k in B['enemies']:
    if k.startswith('void_god'): ENC[k] = k
def element(eid, e):
    if eid in ('ice_monster', 'frostfire_colossus', 'frostfire_titan'): return 'frost'
    if eid in ('fire_demon', 'infernal_harpwarden', 'neon_abyss_queen'): return 'fire'
    ids = ' '.join(e['ability_ids']); n = e['display_name'].lower()
    f = sum(w in n for w in ('frost', 'ice', 'rime')) + ids.count('krg_') + ids.count('frost') + ids.count('crystal')
    h = sum(w in n for w in ('ember', 'infernal', 'fire', 'crimson', 'magma', 'cinder')) + ids.count('mol_') + ids.count('ember') + ids.count('ilv_')
    return 'frost' if f > h else 'fire' if h > f else 'void'
HERO = ['Cleave', 'Rend', 'Rush']  # three finisher styles, picked by index
out = {'version': '12.17.0', 'hero': {'model': 'orc', 'name': B['party']['orc']['display_name'],
       'moves': {k: B['abilities'][k]['display_name'] for k in B['party']['orc']['ability_ids']}}, 'encounters': ENC, 'duels': {}}
for i, (eid, v) in enumerate(sorted((k, v) for k, v in B['enemies'].items() if v['elite'])):
    g, tint, h = MODEL[eid]; el = element(eid, v)
    moves = [B['abilities'][a]['display_name'] for a in v['ability_ids'] if a in B['abilities'] and B['abilities'][a]['damage'] > 0][:3]
    out['duels'][eid] = {'name': v['display_name'], 'model': g, 'tint': tint, 'height': h, 'element': el, 'moves': moves,
       'finisher': HERO[i % 3], 'death': {'frost': 'Glacial Shatter', 'fire': 'Cinder Immolation', 'void': 'Unmaking'}[el],
       'color': v['visual'].get('color') or '#b070ff'}
# Models in /models that look like bosses but have no battle.json entry yet: playable duels, names from the file name, flagged pending.
for g, h, el in (('horned_blight_demon', 4.6, 'void'), ('tartarus_crystal_golem', 4.6, 'void'), ('colossus', 4.8, 'void'), ('golem', 4.4, 'void')):
    if os.path.exists(os.path.join(root, 'models/%s.glb' % g)):
        out['duels']['x_' + g] = {'name': g.replace('_', ' ').title(), 'model': g, 'tint': None, 'height': h, 'element': el, 'moves': [], 'finisher': HERO[len(out['duels']) % 3],
            'death': 'Unmaking', 'color': '#b070ff', 'pending': 'LORE PENDING - Misty (not in battle.json yet)'}
json.dump(out, open(os.path.join(root, 'data/duels.json'), 'w'), indent=1)
print(len(out['duels']), 'duels;', {e: sum(d['element'] == e for d in out['duels'].values()) for e in ('frost', 'fire', 'void')})
