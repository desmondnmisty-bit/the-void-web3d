// Everything drawn on top of the 3D stage (Godot BattleHud + BattlePartyCard + BattleEnemyPlate + BattleTurnChip +
// BattleNumbers + BattleResultPanel): top bar (banner, turn order, difficulty / auto / reset), the stage band, bottom bar
// (party cards, enemy list or ability list, command menu, key hints), floating numbers kept inside the stage band, and the
// victory / defeat panel. It reports choices through callbacks and never decides anything about the battle itself.
import { artUrl } from './stage.js';

const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
const RCSS = ['#c7c7d1', '#59d973', '#5999ff', '#b866ff', '#ffc747'];
export const COL = { pink: '#ff0080', pinkHi: '#ff4da6', silver: '#c0c0c8', silverHi: '#f4f4f8', gold: '#ffd36b', ice: '#9fe8ff' };
const css = (c, k = 1) => `rgb(${Math.round(Math.min(1, c[0] * k) * 255)},${Math.round(Math.min(1, c[1] * k) * 255)},${Math.round(Math.min(1, c[2] * k) * 255)})`;
const mix = (c, w, t) => [c[0] + (w[0] - c[0]) * t, c[1] + (w[1] - c[1]) * t, c[2] + (w[2] - c[2]) * t];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const STYLE = `
.bn{position:fixed;inset:0;z-index:9000;background:#000;color:${COL.silverHi};font-family:"Cinzel","Trajan Pro",Georgia,"Times New Roman",serif;font-size:calc(var(--u,1)*14px);display:none;flex-direction:column;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:manipulation}
.bn.on{display:flex}.bn *{box-sizing:border-box}
.bnTop{flex:0 0 calc(var(--u,1)*84px);display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;padding:0 calc(var(--u,1)*12px);background:#000;position:relative;z-index:3}
.bnBanner{font-size:calc(var(--u,1)*18px);line-height:1.2;max-height:calc(var(--u,1)*68px);overflow:hidden;opacity:0;padding-right:calc(var(--u,1)*8px);letter-spacing:.02em}
.bnTurns{display:flex;gap:calc(var(--u,1)*6px);align-items:flex-start}
.bnChip{flex:0 0 auto;min-width:calc(var(--u,1)*58px);width:calc(var(--u,1)*58px);padding:calc(var(--u,1)*3px);border:calc(var(--u,1)*2px) solid;border-radius:3px;display:flex;flex-direction:column;align-items:center;gap:1px;transition:transform .15s}
.bnChip.cur{width:calc(var(--u,1)*64px);min-width:calc(var(--u,1)*64px);border-width:calc(var(--u,1)*4px)}
.bnChip img{width:calc(var(--u,1)*46px);height:calc(var(--u,1)*46px);object-fit:cover;border-radius:2px;display:block;background:#111}
.bnChip.cur img{width:calc(var(--u,1)*50px);height:calc(var(--u,1)*50px)}
.bnChip span{font-size:calc(var(--u,1)*9px);line-height:1.1;text-align:center;height:calc(var(--u,1)*20px);overflow:hidden;display:block;width:100%;word-break:break-word}
.bnInfo{justify-self:end;display:flex;flex-direction:column;justify-content:center;align-items:flex-end;min-width:calc(var(--u,1)*90px);height:calc(var(--u,1)*64px);overflow:hidden;font-size:calc(var(--u,1)*14px);line-height:calc(var(--u,1)*22.5px);color:rgba(209,209,219,.9);text-align:right;white-space:pre;pointer-events:none}
.bnStage{flex:1 1 auto;position:relative;overflow:hidden;min-height:0;background:#050810}
.bnCanvas{display:block;position:absolute;left:0;top:0}
.bnNums{position:absolute;inset:0;pointer-events:none;z-index:5;overflow:hidden}
.bnNum{position:absolute;left:0;top:0;white-space:nowrap;font-weight:700;line-height:1;will-change:transform,opacity;paint-order:stroke fill;-webkit-text-stroke:calc(var(--u,1)*7px) rgba(0,0,0,.95);text-shadow:0 0 calc(var(--u,1)*3px) #000}
.bnLoad{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:${COL.silver};font-size:calc(var(--u,1)*13px);letter-spacing:.2em;pointer-events:none;z-index:4;transition:opacity .4s}
.bnBottom{flex:0 0 auto;background:#000;position:relative;z-index:3;padding:calc(var(--u,1)*8px) calc(var(--u,1)*10px) 0}
.bnRow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) calc(var(--u,1)*190px);gap:calc(var(--u,1)*8px);height:calc(var(--u,1)*174px)}
.bnParty,.bnEnemies,.bnCmd{display:flex;flex-direction:column;gap:calc(var(--u,1)*5px);min-height:0}
.bnMid{position:relative;min-height:0;background:rgba(5,5,8,.9);border:1px solid rgba(255,0,128,.4);border-radius:3px;padding:calc(var(--u,1)*3px)}
.bnEnemies{height:100%;overflow:hidden}
.bnCard{flex:1 1 0;min-height:0;background:rgba(5,5,8,.82);border:1px solid rgba(192,192,200,.35);border-radius:3px;padding:calc(var(--u,1)*3px) calc(var(--u,1)*10px);display:flex;flex-direction:column;justify-content:center;gap:2px;position:relative;transition:opacity .3s}
.bnCard.act{background:rgba(26,0,13,.92);border:calc(var(--u,1)*3px) solid ${COL.pinkHi}}
.bnCard.tgt{background:rgba(26,0,13,.92);border:calc(var(--u,1)*3px) solid ${COL.gold};cursor:pointer}
.bnCard.down{opacity:.5}
.bnEnemy{flex:0 0 auto;margin-bottom:calc(var(--u,1)*5px)}
.bnEnemy.tgt{cursor:pointer}.bnEnemy.sel{background:rgba(26,0,13,.92);border:calc(var(--u,1)*3px) solid ${COL.gold}}
.bnEnemy.gone{opacity:.35}
.bnNameRow{display:flex;justify-content:space-between;align-items:baseline;gap:6px}
.bnName{font-size:calc(var(--u,1)*16px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.bnStat{font-size:calc(var(--u,1)*11px);color:${COL.ice};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
.bnBar{position:relative;height:calc(var(--u,1)*17px);background:rgba(0,0,0,.6);border:1px solid rgba(192,192,200,.45);overflow:hidden}
.bnBar.mp{height:calc(var(--u,1)*13px)}.bnBar.sm{height:calc(var(--u,1)*14px)}
.bnBar i{position:absolute;left:0;top:0;bottom:0;display:block}
.bnBar .gh{background:rgba(255,230,220,.8);transition:width .55s ease .28s}
.bnBar .fl{transition:width .18s ease-out}
.bnBar b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:400;font-size:calc(var(--u,1)*12px);text-shadow:1px 1px 0 rgba(0,0,0,.9);font-family:Georgia,serif}
.bnBar.mp b{font-size:calc(var(--u,1)*10px)}.bnBar.sm b{font-size:calc(var(--u,1)*10px)}
.bnCmd{justify-content:flex-start;gap:calc(var(--u,1)*4px)}
.bn button.bnBtn{all:unset;box-sizing:border-box;cursor:pointer;display:block;width:100%;flex:1 1 0;min-height:calc(var(--u,1)*30px);padding:0 calc(var(--u,1)*16px);background:rgba(10,10,13,.88);border:1px solid rgba(192,192,200,.35);border-radius:3px;font-size:calc(var(--u,1)*17px);letter-spacing:.05em;color:${COL.silverHi};display:flex;align-items:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bn button.bnBtn:hover,.bn button.bnBtn.hot{background:rgba(46,0,23,.95);border:2px solid ${COL.pink}}
.bn button.bnBtn:focus-visible{outline:2px solid ${COL.pinkHi};outline-offset:-2px}
.bn button.bnBtn:active{background:${COL.pink}}
.bn button.bnBtn:disabled,.bn button.bnBtn.dis{opacity:.4;cursor:default}
.bnSub{position:absolute;inset:0;display:none;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:calc(var(--u,1)*8px);padding:calc(var(--u,1)*6px);background:rgba(5,5,8,.96);border-radius:3px}
.bnSub.on{display:grid}
.bnSubL{display:flex;flex-direction:column;gap:calc(var(--u,1)*3px);min-height:0;overflow:auto}
.bnSubT{font-size:calc(var(--u,1)*13px);color:${COL.gold};letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bnSubL .bnBtn{flex:0 0 auto!important;min-height:calc(var(--u,1)*26px)!important;font-size:calc(var(--u,1)*14px)!important}
.bnSubD{font-size:calc(var(--u,1)*13px);color:${COL.silver};line-height:1.35;overflow:auto;white-space:pre-line}
.bnHint{height:calc(var(--u,1)*22px);display:flex;align-items:center;justify-content:center;font-size:calc(var(--u,1)*11px);color:${COL.silver};letter-spacing:.08em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bnResult{position:absolute;inset:0;z-index:6;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.5);opacity:0;transition:opacity .35s}
.bnResult.on{display:flex}.bnResult.show{opacity:1}
.bnRCol{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u,1)*8px);transform-origin:center;padding:calc(var(--u,1)*10px) calc(var(--u,1)*30px)}
.bnRTitle{font-size:calc(var(--u,1)*46px);letter-spacing:.3em;text-indent:.3em;text-shadow:0 0 calc(var(--u,1)*18px) currentColor}
.bnRSub{font-size:calc(var(--u,1)*15px);color:${COL.silver}}
.bnLoot{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u,1)*3px);margin:calc(var(--u,1)*4px) 0;max-height:calc(var(--u,1)*130px);overflow:hidden}
.bnLoot div{font-size:calc(var(--u,1)*19px);text-shadow:0 1px 4px #000}
.bnRBtns{display:flex;gap:calc(var(--u,1)*12px)}
.bnRBtns .bnBtn{width:calc(var(--u,1)*210px)!important;flex:0 0 auto!important;justify-content:center;min-height:calc(var(--u,1)*34px)!important;font-size:calc(var(--u,1)*15px)!important}
.bnPick{position:fixed;inset:0;z-index:30;display:none;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u,1)*8px);background:rgba(0,0,0,.92)}
.bnPick.on{display:flex}
.bnPick h2{font-size:calc(var(--u,1)*28px);font-weight:400;text-shadow:none;letter-spacing:.3em;margin:0 0 calc(var(--u,1)*4px);color:${COL.silverHi}}
.bnPick .bnPL{display:grid;grid-template-columns:repeat(2,calc(var(--u,1)*300px));gap:calc(var(--u,1)*8px)}
.bn .bnPick button.bnBtn{width:100%!important;flex:none!important;min-height:calc(var(--u,1)*42px)!important;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;padding:calc(var(--u,1)*4px) calc(var(--u,1)*14px)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bn .bnPick button.bnBtn small{display:block;font-size:calc(var(--u,1)*11px);color:${COL.silver};letter-spacing:.04em;max-width:100%;overflow:hidden;text-overflow:ellipsis}
@media (pointer:coarse){.bn button.bnBtn{min-height:calc(var(--u,1)*34px)}}
/* ---- v9.19: Godot battle_screen.tscn layout 1:1 (rects measured from Godot at 1280 x 720; --u = canvas_items scale) */
.bn{font-family:var(--tvSerif,"Cinzel"),"Cinzel",Georgia,serif}
.bnTop{flex:0 0 calc(var(--u,1)*104px);grid-template-columns:minmax(calc(var(--u,1)*90px),1fr) auto minmax(calc(var(--u,1)*90px),1fr);column-gap:calc(var(--u,1)*12px);align-items:center;padding:calc(var(--u,1)*8px) calc(var(--u,1)*16px) calc(var(--u,1)*4px)}
.bnBanner{height:calc(var(--u,1)*80px);max-height:calc(var(--u,1)*80px);display:flex;align-items:center;padding-right:0;letter-spacing:0;text-shadow:0 2px 0 rgba(0,0,0,.8)}
.bnTurns{gap:calc(var(--u,1)*6px);align-items:stretch;justify-content:center;height:calc(var(--u,1)*92px)}
.bnChip,.bnChip.cur{width:calc(var(--u,1)*80px);min-width:calc(var(--u,1)*80px);height:calc(var(--u,1)*92px);padding:calc(var(--u,1)*3px) calc(var(--u,1)*3px) calc(var(--u,1)*2px);border:0;border-radius:3px;box-shadow:inset 0 0 0 calc(var(--u,1)*2px) var(--bc);gap:calc(var(--u,1)*1px);justify-content:flex-start}
.bnChip.cur{box-shadow:inset 0 0 0 calc(var(--u,1)*4px) var(--bc)}
.bnChip img{width:calc(var(--u,1)*38px);height:calc(var(--u,1)*38px);border-radius:0;background:none;flex:0 0 auto}
.bnChip.cur img{width:calc(var(--u,1)*47.2px);height:calc(var(--u,1)*48px)}
.bnChip span{font-size:calc(var(--u,1)*10px);line-height:calc(var(--u,1)*13px);height:calc(var(--u,1)*26px);color:${COL.silverHi};text-shadow:0 2px 0 rgba(0,0,0,.8);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:normal;overflow-wrap:anywhere}
.bnInfo{text-shadow:0 2px 0 rgba(0,0,0,.8)}
.bnBottom{padding:calc(var(--u,1)*6px) calc(var(--u,1)*12px)}
.bnRow{grid-template-columns:minmax(calc(var(--u,1)*300px),1.1fr) minmax(calc(var(--u,1)*380px),1.4fr) calc(var(--u,1)*220px);gap:calc(var(--u,1)*10px);height:auto;align-items:stretch}
.bnParty{gap:calc(var(--u,1)*4px)}
.bnCard{flex:0 0 auto;padding:calc(var(--u,1)*4px) calc(var(--u,1)*12px);border:0;border-radius:3px;background:rgba(5,5,8,.82);box-shadow:inset 0 0 0 1px rgba(192,192,200,.35);gap:calc(var(--u,1)*2px);justify-content:flex-start}
.bnCard.act{border:0;background:rgba(26,0,13,.92);box-shadow:inset 0 0 0 3px ${COL.pinkHi}}
.bnCard.tgt{border:0;background:rgba(26,0,13,.92);box-shadow:inset 0 0 0 3px ${COL.gold}}
.bnCard.down{opacity:.55}
.bnNameRow{gap:calc(var(--u,1)*4px);align-items:center;height:calc(var(--u,1)*24px)}
.bnName{font-size:calc(var(--u,1)*17px);line-height:calc(var(--u,1)*24px);text-shadow:0 2px 0 rgba(0,0,0,.8);flex:1 1 auto;min-width:0}
.bnStat{font-size:calc(var(--u,1)*12px);line-height:calc(var(--u,1)*17px);min-width:calc(var(--u,1)*60px);max-width:none;text-align:right;text-shadow:0 2px 0 rgba(0,0,0,.8)}
.bnBar{height:calc(var(--u,1)*18px);background:rgba(0,0,0,.7);border:1px solid rgba(191,191,199,.5);flex:0 0 auto}
.bnBar.mp,.bnBar.sm{height:calc(var(--u,1)*14px)}
.bnBar .gh{background:rgba(255,217,217,.9)}
.bnBar b{font-family:inherit;font-size:calc(var(--u,1)*13px);color:#fff;text-shadow:1px 1px 0 rgba(0,0,0,.9)}
.bnBar.mp b,.bnBar.sm b{font-size:calc(var(--u,1)*11px)}
.bnMid{padding:0;background:rgba(5,5,8,.9);border:1px solid rgba(255,0,128,.45);border-radius:2px}
.bnEnemies{gap:calc(var(--u,1)*3px);display:flex;flex-direction:column}
.bnEnemy{margin-bottom:0;padding:calc(var(--u,1)*2px) calc(var(--u,1)*8px);gap:calc(var(--u,1)*1px);background:rgba(5,5,8,.75);box-shadow:inset 0 0 0 1px var(--bc)}
.bnEnemy .bnNameRow{height:calc(var(--u,1)*22px)}
.bnEnemy .bnName{font-size:calc(var(--u,1)*16px);line-height:calc(var(--u,1)*22px)}
.bnEnemy.sel{border:0;background:rgba(36,0,15,.95);box-shadow:inset 0 0 0 3px ${COL.gold}}
/* CommandPanel (238 tall) is centred on its 212 px holder and overflows it, as in Godot */
.bnCmd{align-self:center;margin:calc(var(--u,1)*-13px) 0;gap:calc(var(--u,1)*4px);padding:0;background:rgba(5,5,8,.9);border:1px solid rgba(255,0,128,.45);border-radius:2px}
.bn button.bnBtn{flex:0 0 auto;height:calc(var(--u,1)*44px);min-height:calc(var(--u,1)*44px);padding:0 calc(var(--u,1)*28px);font-size:calc(var(--u,1)*17px);letter-spacing:0;white-space:pre;background:rgba(10,10,13,.88);border:0;border-radius:2px;box-shadow:inset 0 0 0 1px rgba(192,192,200,.35);color:${COL.silverHi}}
.bn button.bnBtn:hover,.bn button.bnBtn.hot{border:0;background:rgba(46,0,23,.95);box-shadow:inset 0 0 0 2px ${COL.pink};color:#fff}
.bn button.bnBtn:focus-visible,.bn button.bnBtn:focus{outline:0;box-shadow:inset 0 0 0 2px ${COL.pinkHi};color:#fff}
.bn button.bnBtn:active{background:${COL.pink};box-shadow:inset 0 0 0 2px ${COL.pinkHi};color:#000}
.bnSub,.bnSub.on{inset:0;padding:0;background:rgba(5,5,8,.9);border-radius:0;gap:0}
.bnSub.on{display:block}
.bnSubL{gap:calc(var(--u,1)*3px);overflow:hidden;height:100%}
.bnSubT{font-size:calc(var(--u,1)*16px);line-height:calc(var(--u,1)*22px);color:${COL.silverHi};letter-spacing:0;white-space:pre;text-shadow:0 2px 0 rgba(0,0,0,.8)}
.bnSubL .bnBtn{width:calc(var(--u,1)*230px)!important;height:calc(var(--u,1)*41px)!important;min-height:calc(var(--u,1)*41px)!important;font-size:calc(var(--u,1)*15px)!important}
.bnSubD{display:none}
.bnClip{display:block;overflow:hidden;white-space:pre;min-width:0;flex:1 1 auto}
.bnHint{margin-top:calc(var(--u,1)*2px);height:calc(var(--u,1)*20px);font-size:calc(var(--u,1)*13px);color:rgba(204,204,214,.9);letter-spacing:0;white-space:pre;text-shadow:0 2px 0 rgba(0,0,0,.8)}
@media (pointer:coarse){.bn button.bnBtn{min-height:calc(var(--u,1)*44px)}}
`;

const STATUS_COL = { burn: [1, 0.55, 0.15], haste: [1, 0.4, 0.35], lifesteal: [1, 0.4, 0.35] };

export class Hud {
  constructor(handlers) {
    this.h = handlers; this.core = null; this.plates = new Map(); this.cards = new Map(); this.cmdBtns = []; this.subBtns = [];
    this.live = []; this.bannerLeft = 0; this.u = 1; this.targetMode = 'none'; this.selected = null;
    this.spawnCount = 0; this.lastRect = null; this.onSpawn = null;
    const st = el('style'); st.textContent = STYLE; document.head.appendChild(st);
    const root = this.root = el('div', 'bn'); root.id = 'bn';
    root.innerHTML = `<div class="bnTop"><div class="bnBanner"></div><div class="bnTurns"></div><div class="bnInfo"></div></div>
<div class="bnStage"><div class="bnLoad">LOADING…</div><div class="bnNums"></div>
<div class="bnResult"><div class="bnRCol"><div class="bnRTitle"></div><div class="bnRSub"></div><div class="bnLoot"></div><div class="bnRBtns"></div></div></div>
<div class="bnPick"><h2>BATTLE</h2><div class="bnPL"></div></div></div>
<div class="bnBottom"><div class="bnRow"><div class="bnParty"></div><div class="bnMid"><div class="bnEnemies"></div><div class="bnSub"><div class="bnSubL"></div><div class="bnSubD"></div></div></div><div class="bnCmd"></div></div><div class="bnHint"></div></div>`;
    document.body.appendChild(root);
    const q = (s) => root.querySelector(s);
    Object.assign(this, { top: q('.bnTop'), banner: q('.bnBanner'), turns: q('.bnTurns'), info: q('.bnInfo'), stageEl: q('.bnStage'), nums: q('.bnNums'), load: q('.bnLoad'), result: q('.bnResult'), rTitle: q('.bnRTitle'), rSub: q('.bnRSub'), rLoot: q('.bnLoot'), rBtns: q('.bnRBtns'), rCol: q('.bnRCol'), pick: q('.bnPick'), pickList: q('.bnPL'), bottom: q('.bnBottom'), partyBox: q('.bnParty'), enemyBox: q('.bnEnemies'), sub: q('.bnSub'), subL: q('.bnSubL'), subD: q('.bnSubD'), cmd: q('.bnCmd'), hint: q('.bnHint') });
    this._ro = new ResizeObserver(() => this.layout()); this._ro.observe(this.stageEl); this._ro.observe(root);
    window.addEventListener('resize', () => this.layout());
  }
  open() { this.root.classList.add('on'); this.layout(); }
  close() { this.root.classList.remove('on'); }
  isOpen() { return this.root.classList.contains('on'); }

  /** HUD scaling: --u is the screen size relative to the 1024 x 576 design; every size in the stylesheet is a multiple of it. */
  layout() {
    const w = window.innerWidth, hh = window.innerHeight, coarse = matchMedia('(pointer:coarse)').matches;
    // Godot: stretch mode canvas_items / expand on the 1280 x 720 base, so every UI size is base px x this scale
    void coarse; const u = Math.min(w / 1280, hh / 720);
    this.u = u; this.root.style.setProperty('--u', u.toFixed(3));
    const r = this.stageRect(); if (this.onLayout) this.onLayout(r);
    this._fitResult(); this._fitBanner();
  }
  stageRect() { const r = this.stageEl.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }

  // ---- setup
  setup(core) {
    this.core = core; this.plates.clear(); this.cards.clear(); this.partyBox.innerHTML = ''; this.enemyBox.innerHTML = '';
    for (const b of core.party) this.partyBox.appendChild(this._card(b, false));
    for (const b of core.enemies) this.enemyBox.appendChild(this._card(b, true));
    this._buildCommands(); this.hideCommands(); this.refreshTurnBar(); this.refreshStatusAll();
  }
  _bar(cls, fill) { const b = el('div', 'bnBar ' + cls); b.innerHTML = `<i class="gh" style="width:100%"></i><i class="fl" style="width:100%;background:${fill}"></i><b></b>`; return b; }
  _setBar(bar, v, max, snap) {
    const pct = Math.max(0, Math.min(1, v / Math.max(1, max))) * 100, fl = bar.querySelector('.fl'), gh = bar.querySelector('.gh');
    if (snap) { fl.style.transition = gh.style.transition = 'none'; }
    fl.style.width = pct + '%'; if (snap || pct >= parseFloat(gh.style.width)) gh.style.width = pct + '%'; else gh.style.width = pct + '%';
    bar.querySelector('b').textContent = `${Math.round(v)} / ${Math.round(max)}`;
    if (snap) requestAnimationFrame(() => { fl.style.transition = ''; gh.style.transition = ''; });
  }
  _card(b, enemy) {
    const c = el('div', 'bnCard' + (enemy ? ' bnEnemy' : '')); c.dataset.uid = b.uid;
    if (enemy) c.style.setProperty('--bc', `rgba(${css(b.def.accent).slice(4, -1)},.6)`);
    const acc = b.def.accent, hpFill = enemy ? css([0.9, 0.12, 0.25]) : css(mix([acc[0] * 0.9 + 0.1, acc[1] * 0.35, acc[2] * 0.35], [1, 0, 0.5], 0.35));
    const row = el('div', 'bnNameRow'); const name = el('span', 'bnName', b.display_name), stat = el('span', 'bnStat'); row.append(name, stat); c.appendChild(row);
    const hp = this._bar(enemy ? 'sm' : '', hpFill); c.appendChild(hp);
    let mp = null; if (!enemy) { mp = this._bar('mp', css([0.25, 0.5, 1])); c.appendChild(mp); }
    this._setBar(hp, b.hp, b.max_hp, true); if (mp) this._setBar(mp, b.mp, b.max_mp, true);
    const rec = { b, c, hp, mp, stat, targetable: false };
    (enemy ? this.plates : this.cards).set(b.uid, rec);
    c.addEventListener('click', () => { if (rec.targetable) this.h.onTarget(b); });
    c.addEventListener('mouseenter', () => { if (rec.targetable) this.h.onHover(b); });
    return c;
  }
  _rec(b) { return b.is_enemy ? this.plates.get(b.uid) : this.cards.get(b.uid); }
  updateBars(b, hp, mp, snap = false) {
    const r = this._rec(b); if (!r) return; this._setBar(r.hp, hp, b.max_hp, snap); if (r.mp) this._setBar(r.mp, mp, b.max_mp, snap);
    r.c.classList.toggle('down', !b.alive() && !b.is_enemy);
  }
  fadeOutPlate(b) { const r = this.plates.get(b.uid); if (r) r.c.classList.add('gone'); }
  static statusText(b) {
    if (!b.alive()) return 'DOWN';
    const bits = []; if (b.defending) bits.push('GUARD');
    for (const k of Object.keys(b.status_turns)) bits.push(k === 'shield' ? `SHIELD ${b.shield}` : k.toUpperCase());
    return bits.join(' · ');
  }
  refreshStatusAll() { if (!this.core) return; for (const b of this.core.allBattlers()) { const r = this._rec(b); if (r) r.stat.textContent = Hud.statusText(b); } }
  setActive(b) { for (const [uid, r] of this.cards) r.c.classList.toggle('act', !!b && uid === b.uid); }

  // ---- turn bar
  refreshTurnBar() {
    this.turns.innerHTML = ''; if (!this.core) return;
    this.core.previewOrder(this.core.rules.preview_count).forEach((b, i) => {
      const acc = b.def.accent, chip = el('div', 'bnChip' + (i === 0 ? ' cur' : ''));
      chip.style.background = css([acc[0] * 0.35, acc[1] * 0.35, acc[2] * 0.35]); chip.style.setProperty('--bc', i === 0 ? COL.gold : (b.is_enemy ? 'rgb(255,89,77)' : 'rgb(191,230,255)')); chip.style.background = `rgba(${css([acc[0] * 0.35, acc[1] * 0.35, acc[2] * 0.35]).slice(4, -1)},.92)`;
      const img = el('img'); img.alt = ''; img.src = artUrl(`portraits/${b.def.portrait ? (b.is_enemy || b.def.portrait.startsWith('battle_') ? 'battle/' : '') + b.def.portrait : 'orc'}.jpg`); img.onerror = () => { img.style.visibility = 'hidden'; };
      chip.append(img, el('span', '', b.display_name)); this.turns.appendChild(chip);
    });
  }

  // ---- banner / info / hint
  say(text, color = COL.silverHi) { this.banner.textContent = text; this.banner.style.color = color; this.banner.style.opacity = 1; this.banner.style.transition = 'none'; this.bannerLeft = 1.3; this._fitBanner(); }
  _fitBanner() {
    const b = this.banner; if (!b.textContent) return; let px = 18 * this.u; const min = 11 * this.u; b.style.fontSize = px + 'px';
    while (px > min && b.scrollHeight > 80 * this.u) { px -= 1; b.style.fontSize = px + 'px'; }
  }
  // BattleScreen._info_text() in the Info label (font 14, min 90 x 64, clip_text, not clickable): the third line
  // ("Reset   [R]") does not fit the 64 px box, so Godot shows the first two.
  setInfo(diffName, auto) {
    this.info.innerHTML = ''; const lines = [`${diffName.toUpperCase()}   [D]`, `Auto ${auto ? 'ON' : 'off'}   [A]`, 'Reset   [R]'];
    for (const t of lines.slice(0, Math.floor(64 / 22.5))) this.info.appendChild(el('div', '', t));
  }
  setHint(t) { this.hint.textContent = t; }

  // ---- commands
  _buildCommands() {
    this.cmd.innerHTML = ''; this.cmdBtns = [];
    ['Attack', 'Ability', 'Item', 'Defend', 'Run'].forEach((t, kind) => {
      const b = el('button', 'bnBtn', `${t.toUpperCase()}  [${kind + 1}]`); b.type = 'button'; b.dataset.kind = kind;
      b.onclick = () => this.h.onCommand(kind); b.onmouseenter = () => { if (!b.disabled) this.h.onSfx('hover'); };
      this.cmd.appendChild(b); this.cmdBtns.push(b);
    });
  }
  showCommands(actor, canRun) {
    this.sub.classList.remove('on'); this.enemyBox.style.visibility = 'visible'; this.cmd.style.visibility = 'visible';
    const core = this.core;
    this.cmdBtns[1].disabled = !actor.moves.some((m) => core.canUse(actor, m));
    this.cmdBtns[2].disabled = !core.items.some((i) => core.itemUsable(actor, i));
    this.cmdBtns[4].disabled = !canRun;
    this.setHint('↑↓ choose   Enter select   Esc back   1-5 quick   A auto   R reset');
    this.cmdBtns[0].focus({ preventScroll: true });
  }
  hideCommands() { this.cmd.style.visibility = 'hidden'; this.sub.classList.remove('on'); this.enemyBox.style.visibility = 'visible'; this.cmdBtns.forEach((b) => b.blur()); }
  commandVisible() { return this.cmd.style.visibility === 'visible'; }
  subOpen() { return this.sub.classList.contains('on'); }
  _openSub(title) { this.subL.innerHTML = ''; const t = el('div', 'bnSubT', title); this.subL.appendChild(t); this.subD.textContent = ''; this.subBtns = []; this.sub.classList.add('on'); this.enemyBox.style.visibility = 'hidden'; }
  _subBtn(text, ok, desc, cb) {
    const b = el('button', 'bnBtn'); b.appendChild(el('span', 'bnClip', text)); b.type = 'button'; b.disabled = !ok; /* clip_text: cut at the 28 px content margin */ b.onclick = cb; b.onfocus = b.onmouseenter = () => { this.subD.textContent = desc; };
    this.subL.appendChild(b); this.subBtns.push(b); return b;
  }
  showAbilities(actor) {
    const core = this.core; this._openSub(`ABILITY — ${actor.display_name}   MP ${actor.mp}/${actor.max_mp}`);
    for (const m of actor.moves) { const why = core.whyNot(actor, m); this._subBtn(`${m.display_name}    MP ${m.mp_cost}${why ? `   (${why})` : ''}`, core.canUse(actor, m), `${m.summary()}\n${m.description}`, () => this.h.onMove(m)); }
    this._focusSub();
  }
  showItems(actor) {
    const core = this.core; this._openSub('ITEM');
    for (const it of core.items) this._subBtn(`${it.display_name}    x${core.itemCount(it)}`, core.itemUsable(actor, it), it.description, () => this.h.onItem(it));
    this._focusSub();
  }
  _focusSub() { const b = this.subBtns.find((x) => !x.disabled) || this.subBtns[0]; if (b) { b.focus({ preventScroll: true }); b.dispatchEvent(new Event('focus')); } }
  closeSub() { this.sub.classList.remove('on'); this.enemyBox.style.visibility = 'visible'; if (this.cmd.style.visibility === 'visible') this.cmdBtns[0].focus({ preventScroll: true }); }
  /** Target mode: highlights the legal side. group = "enemy" | "ally" | "none". */
  setTargetMode(group, selected) {
    this.targetMode = group;
    if (group !== 'none') { this.sub.classList.remove('on'); this.enemyBox.style.visibility = 'visible'; }
    for (const r of this.plates.values()) { r.targetable = group === 'enemy'; r.c.classList.toggle('tgt', r.targetable); }
    for (const r of this.cards.values()) { r.targetable = group === 'ally'; r.c.classList.toggle('tgt', r.targetable); }
    if (group !== 'none') { this.cmd.style.visibility = 'hidden'; this.setHint('←→↑↓ choose target   Enter confirm   Esc back'); }
    this.selectTarget(selected);
  }
  selectTarget(b) {
    this.selected = b;
    for (const [uid, r] of this.plates) r.c.classList.toggle('sel', !!b && uid === b.uid);
    if (this.targetMode === 'ally') for (const [uid, r] of this.cards) r.c.classList.toggle('act', !!b && uid === b.uid);
  }

  // ---- floating numbers (clamped into the stage band, never over a panel)
  _spawn(wp, text, color, px) {
    const e = el('div', 'bnNum', text); e.style.color = color; e.style.fontSize = px * this.u + 'px'; e.style.opacity = '0'; this.nums.appendChild(e);
    const sz = { w: e.offsetWidth + 6 * this.u, h: Math.max(e.offsetHeight, px * this.u * 1.05) };
    const r = this.stageRect(), margin = 8 * this.u, gap = 4 * this.u, rise = Math.min(60 * this.u, Math.max(0, r.h * 0.2));
    const safe = { x: 0, y: 0, w: r.w, h: r.h };
    const centre = wp ? this.project(wp) || { x: safe.w / 2, y: safe.h / 2 } : { x: safe.w / 2, y: safe.h / 2 };
    const clampIn = (x, y) => ({ x: Math.min(Math.max(x, safe.x + margin), Math.max(safe.x + margin, safe.x + safe.w - margin - sz.w)), y: Math.min(Math.max(y, safe.y + margin + rise), Math.max(safe.y + margin + rise, safe.y + safe.h - margin - sz.h)) });
    const hits = (x, y) => this.live.some((p) => p.age < 0.5 && !(x + sz.w <= p.x || p.x + p.w <= x || y + sz.h <= p.y || p.y + p.h <= y));
    let pos = clampIn(centre.x - sz.w / 2, centre.y - sz.h / 2);
    const area = (x, y) => this.live.reduce((t, p) => (p.age < 0.5 ? t + Math.max(0, Math.min(x + sz.w, p.x + p.w) - Math.max(x, p.x)) * Math.max(0, Math.min(y + sz.h, p.y + p.h) - Math.max(y, p.y)) : t), 0);
    if (area(pos.x, pos.y) > 0) { // walk outward from the hit point (up, down, then sideways) to the first free slot, else the least-covered one
      const base = pos, step = sz.h + gap; let best = pos, bestA = area(pos.x, pos.y);
      outer: for (let j = 0; j < 7; j++) {
        const dx = j === 0 ? 0 : ((j + 1) >> 1) * (sz.w + gap) * (j % 2 === 1 ? 1 : -1);
        for (let i = 0; i < 11; i++) {
          const off = i === 0 ? 0 : ((i + 1) >> 1) * step * (i % 2 === 1 ? -1 : 1), c = clampIn(base.x + dx, base.y + off), a = area(c.x, c.y);
          if (a < bestA) { best = c; bestA = a; if (a === 0) break outer; }
        }
      }
      pos = best;
    }
    const p = { e, x: pos.x, y: pos.y, w: sz.w, h: sz.h, age: 0, life: 1.05, rise }; this.live.push(p); this.spawnCount++; this.lastRect = { x: pos.x, y: pos.y, w: sz.w, h: sz.h, text };
    e.style.transform = `translate(${pos.x}px,${pos.y}px) scale(1.4)`; e.style.opacity = '1'; if (this.onSpawn) this.onSpawn(this.lastRect);
  }
  number(wp, amount, color, big) { this._spawn(wp, String(amount), color, big ? 68 : 46); }
  words(wp, text, color) { this._spawn(wp, text, color, 28); }
  clearNumbers() { for (const p of this.live) p.e.remove(); this.live = []; }
  update(dt, realDt) {
    if (this.bannerLeft > 0) this.bannerLeft -= realDt;
    else if (this.banner.style.opacity > 0) { this.banner.style.transition = 'opacity .5s'; this.banner.style.opacity = 0; }
    const keep = [];
    for (const p of this.live) {
      p.age += dt; if (p.age >= p.life) { p.e.remove(); continue; }
      const t = p.age / p.life, eased = 1 - Math.pow(1 - t, 3), popT = Math.min(1, p.age / 0.14), s = 1.4 + (1 - 1.4) * popT;
      const k = Math.min(1, Math.max(0, (t - 0.6) / 0.4)), fade = 1 - k * k * (3 - 2 * k);
      p.e.style.transform = `translate(${p.x}px,${p.y - p.rise * eased}px) scale(${s})`; p.e.style.opacity = String(Math.max(0, fade)); keep.push(p);
    }
    this.live = keep;
  }
  project(wp) { return this.projector ? this.projector(wp) : null; }
  liveCount() { return this.live.length; }

  // ---- result panel
  _fitResult() {
    const r = this.stageRect(); if (!this.result.classList.contains('on')) return;
    this.rCol.style.transform = 'none'; const need = { w: this.rCol.offsetWidth, h: this.rCol.offsetHeight };
    const k = Math.min(1, (r.h - 8) / Math.max(need.h, 1), (r.w - 8) / Math.max(need.w, 1)); this.rCol.style.transform = `scale(${k})`;
  }
  _openResult(title, color, sub) {
    this.rTitle.textContent = title.split('').join(' '); this.rTitle.style.color = color; this.rSub.textContent = sub; this.result.classList.add('on');
    requestAnimationFrame(() => { this.result.classList.add('show'); this._fitResult(); });
  }
  _btns(cont, retry) {
    this.rBtns.innerHTML = '';
    const a = el('button', 'bnBtn', cont); a.type = 'button'; a.onclick = this.h.onContinue; const b = el('button', 'bnBtn', retry); b.type = 'button'; b.onclick = this.h.onRetry;
    this.rBtns.append(a, b); a.focus({ preventScroll: true });
  }
  showVictory(rewards, title, itemName) {
    this._openResult('VICTORY', COL.gold, `${title} cleared   ·   ${rewards.kills} defeated`);
    this.rLoot.innerHTML = ''; const row = (t, c) => { const d = el('div', '', t); d.style.color = c; this.rLoot.appendChild(d); };
    row(`◆ ${rewards.shards} Void Shards`, COL.gold);
    if (!rewards.drops.length) row('No drops this time.', COL.silver);
    for (const d of rewards.drops) row(`${d.kind === 'shards' ? `◆ ${d.amount} Void Shards` : itemName(d.item)}   [${RARITY[d.rarity]}]`, RCSS[d.rarity]);
    this._btns('CONTINUE', 'FIGHT AGAIN  [R]');
  }
  showDefeat(title) { this._openResult('DEFEATED', 'rgb(255,64,77)', `${title} — the party has fallen`); this.rLoot.innerHTML = ''; const d = el('div', '', 'The Void keeps what it takes.'); d.style.color = COL.silver; this.rLoot.appendChild(d); this._btns('GIVE UP', 'RETRY  [R]'); }
  showEscaped(title) { this._openResult('ESCAPED', COL.ice, `${title} — the party slipped away`); this.rLoot.innerHTML = ''; this._btns('CONTINUE', 'TRY AGAIN  [R]'); }
  hideResult() { this.result.classList.remove('on', 'show'); }
  resultOpen() { return this.result.classList.contains('on'); }

  // ---- encounter picker (title-menu entry)
  showPicker(list, onPick, onCancel) {
    this.pickList.innerHTML = '';
    for (const e of list) { const b = el('button', 'bnBtn'); b.type = 'button'; b.innerHTML = `${e.title}<small>${e.sub}</small>`; b.onclick = () => { this.pick.classList.remove('on'); onPick(e.id); }; this.pickList.appendChild(b); }
    const back = el('button', 'bnBtn', 'BACK'); back.type = 'button'; back.style.gridColumn = '1 / -1'; back.style.alignItems = 'center'; back.onclick = () => { this.pick.classList.remove('on'); onCancel(); }; this.pickList.appendChild(back);
    this.pick.classList.add('on'); this.pickList.firstChild.focus({ preventScroll: true });
  }
  pickerOpen() { return this.pick.classList.contains('on'); }
  hideLoading() { this.load.style.opacity = 0; }
  showLoading() { this.load.style.opacity = 1; }
}
