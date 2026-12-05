import './style.css';
import {
  ARMORS,
  BIOMES,
  BUILDINGS,
  CHASSIS,
  MODULES,
  TECH_TREE,
  WEAPONS,
  computeUnitStats,
} from '../../shared/catalog.ts';
import {
  attackTarget,
  buildStructure,
  computeNetEconomy,
  createInitialGameState,
  endTurn,
  moveUnit,
  queueUnitProduction,
  researchTech,
  upgradeBuilding,
} from '../../shared/game.ts';
import { hexDistance, hexKey } from '../../shared/hex.ts';
import type {
  ArmorId,
  BuildingType,
  ChassisId,
  GameState,
  MapLayer,
  MarketState,
  ModuleId,
  TechBranch,
  UnitBlueprint,
  WeaponId,
} from '../../shared/types.ts';
import { fetchLeaderboard, fetchMarket, loadGameState, saveGameState, tradeMarket } from './api.ts';
import { HexMapRenderer } from './hexRenderer.ts';
import { haptic, hapticNotify, initTelegram } from './telegram.ts';

type TabId = 'map' | 'base' | 'designer' | 'tech' | 'market';

class AetherCommandApp {
  private state!: GameState;
  private market: MarketState = { titaniumPrice: 2.2, crystalPrice: 7.5, titaniumPool: 1000, crystalPool: 350 };
  private renderer!: HexMapRenderer;

  private activeTab: TabId = 'map';
  private selectedHex: { q: number; r: number } = { q: -3, r: 3 };
  private selectedUnitUid: string | null = null;

  // Draft blueprint in Designer
  private draftChassis: ChassisId = 'mech';
  private draftWeapon: WeaponId = 'pulse';
  private draftArmor: ArmorId = 'titanium';
  private draftModule: ModuleId = 'none';
  private draftName = 'Мех Мк-II';

  private hudTurn = document.getElementById('hud-turn')!;
  private hudInf = document.getElementById('hud-influence')!;
  private resStrip = document.getElementById('res-strip')!;
  private inspectorEl = document.getElementById('hex-inspector')!;
  private logStrip = document.getElementById('log-strip')!;

  private paneBase = document.getElementById('pane-base')!;
  private paneDesigner = document.getElementById('pane-designer')!;
  private paneTech = document.getElementById('pane-tech')!;
  private paneMarket = document.getElementById('pane-market')!;

  constructor() {
    initTelegram();
    this.init();
  }

  private async init(): Promise<void> {
    this.state = await loadGameState();
    this.market = await fetchMarket();

    const canvas = document.getElementById('hex-canvas') as HTMLCanvasElement;
    this.renderer = new HexMapRenderer(canvas, (q, r) => this.onHexClick(q, r));
    this.renderer.centerOn(-3, 3);

    // Navigation tabs
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as TabId;
        this.switchTab(tab);
      });
    });

    // Map layers
    document.querySelectorAll('[data-layer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-layer]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderer.setLayer((btn as HTMLElement).dataset.layer as MapLayer);
      });
    });

    document.getElementById('btn-zoom-in')?.addEventListener('click', () => this.renderer.zoom(4));
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => this.renderer.zoom(-4));
    document.getElementById('btn-end-turn')?.addEventListener('click', () => this.onEndTurn());

    this.renderAll();
  }

  private switchTab(tab: TabId): void {
    this.activeTab = tab;
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.tab === tab);
    });
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
    document.getElementById(`pane-${tab}`)?.classList.add('active');

    if (tab === 'map') {
      setTimeout(() => this.renderer.resize(), 10);
    } else if (tab === 'market') {
      this.refreshMarketAndLeaderboard();
    }
    this.renderAll();
  }

  private onHexClick(q: number, r: number): void {
    const clickedUnit = this.state.units.find((u) => u.q === q && u.r === r);
    const activePlayerUnit = this.selectedUnitUid
      ? this.state.units.find((u) => u.uid === this.selectedUnitUid && u.owner === 'player')
      : null;

    if (activePlayerUnit && (activePlayerUnit.q !== q || activePlayerUnit.r !== r)) {
      const enemyOnTile = clickedUnit && clickedUnit.owner !== 'player';
      const tile = this.state.tiles[hexKey(q, r)];
      const enemyBuilding = tile && tile.building && tile.owner !== 'player';
      const d = hexDistance(activePlayerUnit.q, activePlayerUnit.r, q, r);

      if ((enemyOnTile || enemyBuilding) && d <= activePlayerUnit.stats.range && !activePlayerUnit.actedThisTurn) {
        const res = attackTarget(this.state, activePlayerUnit.uid, q, r);
        if (res.ok) {
          haptic('heavy');
          this.save();
        } else {
          hapticNotify('error');
        }
        this.selectedHex = { q, r };
        this.renderAll();
        return;
      }

      if (!clickedUnit && !enemyBuilding && d <= activePlayerUnit.ap) {
        const res = moveUnit(this.state, activePlayerUnit.uid, q, r);
        if (res.ok) {
          haptic('light');
          this.save();
        }
        this.selectedHex = { q, r };
        this.renderAll();
        return;
      }
    }

    this.selectedHex = { q, r };
    if (clickedUnit && clickedUnit.owner === 'player') {
      this.selectedUnitUid = clickedUnit.uid;
      haptic('light');
    } else {
      this.selectedUnitUid = null;
    }
    this.renderAll();
  }

  private onEndTurn(): void {
    endTurn(this.state);
    haptic('medium');
    this.save();
    this.renderAll();
  }

  private save(): void {
    saveGameState(this.state);
  }

  private renderAll(): void {
    this.renderTopHud();
    this.renderMapInspector();
    if (this.activeTab === 'base') this.renderBaseTab();
    if (this.activeTab === 'designer') this.renderDesignerTab();
    if (this.activeTab === 'tech') this.renderTechTab();
    if (this.activeTab === 'market') this.renderMarketTab();

    const selUnit = this.selectedUnitUid
      ? this.state.units.find((u) => u.uid === this.selectedUnitUid) ?? null
      : null;
    this.renderer.update(this.state, this.selectedHex, selUnit);
  }

  private renderTopHud(): void {
    const eco = computeNetEconomy(this.state);
    this.hudTurn.textContent = `ХОД ${this.state.turn}`;
    this.hudInf.textContent = `👑 ${this.state.influence}`;

    const energyClass = eco.energyNet < 0 ? 'res-cell deficit' : 'res-cell';
    this.resStrip.innerHTML = `
      <div class="res-cell"><strong>🔩 ${this.state.resources.titanium}</strong><small>+${eco.titaniumIncome}</small></div>
      <div class="${energyClass}"><strong>⚡ ${eco.energyNet >= 0 ? '+' : ''}${eco.energyNet}</strong><small>${eco.energyProd}/${eco.energyUse}</small></div>
      <div class="res-cell"><strong>💎 ${this.state.resources.crystals}</strong><small>+${eco.crystalIncome}</small></div>
      <div class="res-cell"><strong>🔬 ${this.state.resources.science}</strong><small>+${eco.scienceIncome}</small></div>
      <div class="res-cell"><strong>₵ ${this.state.resources.credits}</strong><small>+${eco.creditsIncome}</small></div>
    `;
    this.logStrip.textContent = this.state.log[0] ?? 'Сектор стабилен';
  }

  private renderMapInspector(): void {
    const tile = this.state.tiles[hexKey(this.selectedHex.q, this.selectedHex.r)];
    if (!tile) return;

    if (!tile.explored) {
      this.inspectorEl.innerHTML = `
        <div class="insp-head"><span>Сектор (${tile.q}, ${tile.r})</span><span>❓ Неизведано</span></div>
        <div class="insp-sub">Отправьте отряд ближе, чтобы снять туман войны.</div>
      `;
      return;
    }

    const biome = BIOMES[tile.biome];
    const unit = this.state.units.find((u) => u.q === tile.q && u.r === tile.r);
    const ownerLabel = tile.owner === 'player' ? '🔵 Ваш сектор' : tile.owner === 'ai' ? '🔴 Враг' : '⚪ Нейтрал';

    let details = `${biome.desc}`;
    if (tile.building) {
      const b = BUILDINGS[tile.building.type];
      details = `${b.icon} ${b.name} Ур.${tile.building.level} (HP ${tile.building.hp}/${tile.building.maxHp})`;
    }
    if (unit) {
      details += ` • ${unit.name} (HP ${unit.hp}/${unit.maxHp}, Щит ${unit.shield}, ОД ${unit.ap}/${unit.maxAp})`;
    }

    const actions: string[] = [];
    if (tile.owner === 'player' && !tile.building) {
      actions.push(`<button class="btn-sm" id="insp-go-build">🏗️ Построить здесь</button>`);
    }
    if (tile.owner === 'player' && tile.building && tile.building.level < 3 && tile.building.type !== 'hq') {
      actions.push(`<button class="btn-sm" id="insp-upgrade">⬆️ Улучшить</button>`);
    }
    if (tile.owner === 'player' && tile.building?.type === 'shipyard') {
      actions.push(`<button class="btn-sm" id="insp-go-shipyard">🏭 Верфь</button>`);
    }

    this.inspectorEl.innerHTML = `
      <div class="insp-head"><span>${biome.name} (${tile.q},${tile.r})</span><span>${ownerLabel}</span></div>
      <div class="insp-sub">${details}</div>
      ${actions.length ? `<div class="insp-actions">${actions.join('')}</div>` : ''}
    `;

    document.getElementById('insp-go-build')?.addEventListener('click', () => this.switchTab('base'));
    document.getElementById('insp-go-shipyard')?.addEventListener('click', () => this.switchTab('designer'));
    document.getElementById('insp-upgrade')?.addEventListener('click', () => {
      const res = upgradeBuilding(this.state, tile.q, tile.r);
      if (res.ok) {
        haptic('medium');
        this.save();
      } else {
        hapticNotify('error');
        this.state.log.unshift(res.msg);
      }
      this.renderAll();
    });
  }

  private renderBaseTab(): void {
    const tile = this.state.tiles[hexKey(this.selectedHex.q, this.selectedHex.r)];
    const canBuildHere = tile && tile.owner === 'player' && !tile.building;
    const biomeName = tile ? BIOMES[tile.biome].name : '—';

    const buildTypes: BuildingType[] = ['mine', 'reactor', 'extractor', 'lab', 'shipyard', 'turret'];
    const cardsHtml = buildTypes
      .map((type) => {
        const b = BUILDINGS[type];
        const techOk = !b.requiredTech || this.state.unlockedTechs.includes(b.requiredTech);
        const biomeOk = !b.onlyOnBiomes || (tile && b.onlyOnBiomes.includes(tile.biome));
        const resOk = this.state.resources.titanium >= b.costTi && this.state.resources.crystals >= b.costCr;
        const enabled = canBuildHere && techOk && biomeOk && resOk;

        return `
          <div class="card">
            <div class="card-title"><span>${b.icon} ${b.name}</span><span>${b.costTi} Ti ${b.costCr ? `${b.costCr}💎` : ''}</span></div>
            <div class="insp-sub">${b.desc} (${b.energyUse < 0 ? `+${-b.energyUse}⚡` : `-${b.energyUse}⚡`})</div>
            <button class="btn-sm" data-build="${type}" ${enabled ? '' : 'disabled'}>
              ${!techOk ? '🔒 Нужна технология' : !biomeOk ? '⚠️ Нужен спец. биом' : !canBuildHere ? 'Выберите свой пустой гекс' : 'Построить'}
            </button>
          </div>
        `;
      })
      .join('');

    const queueHtml =
      this.state.productionQueue.length > 0
        ? this.state.productionQueue
            .map((q) => `<div class="insp-sub">🏭 ${q.name} (${q.q},${q.r}) — осталось ${q.turnsLeft} ход.</div>`)
            .join('')
        : '<div class="insp-sub">Очередь Верфи пуста</div>';

    this.paneBase.innerHTML = `
      <div class="card">
        <div class="card-title"><span>Выбранный сектор: (${this.selectedHex.q}, ${this.selectedHex.r})</span><span>${biomeName}</span></div>
        ${queueHtml}
      </div>
      ${cardsHtml}
    `;

    this.paneBase.querySelectorAll('[data-build]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = (btn as HTMLElement).dataset.build as BuildingType;
        const res = buildStructure(this.state, this.selectedHex.q, this.selectedHex.r, type);
        if (res.ok) {
          hapticNotify('success');
          this.save();
        } else {
          hapticNotify('error');
        }
        this.renderAll();
      });
    });
  }

  private renderDesignerTab(): void {
    const draftBp: UnitBlueprint = {
      id: 'draft',
      name: this.draftName,
      chassis: this.draftChassis,
      weapon: this.draftWeapon,
      armor: this.draftArmor,
      module: this.draftModule,
    };
    const stats = computeUnitStats(draftBp, this.state.unlockedTechs);
    const shipyards = Object.values(this.state.tiles).filter(
      (t) => t.owner === 'player' && t.building?.type === 'shipyard'
    );

    const opt = <T extends string>(
      map: Record<string, { name: string; reqTech?: string }>,
      current: T
    ) =>
      Object.entries(map)
        .filter(([, v]) => !v.reqTech || this.state.unlockedTechs.includes(v.reqTech))
        .map(([k, v]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${v.name}</option>`)
        .join('');

    const bpListHtml = this.state.blueprints
      .map((bp) => {
        const s = computeUnitStats(bp, this.state.unlockedTechs);
        const yard = shipyards[0];
        return `
          <div class="card">
            <div class="card-title"><span>${CHASSIS[bp.chassis].icon} ${bp.name}</span><span>${s.costTi} Ti ${s.costCr ? `${s.costCr}💎` : ''}</span></div>
            <div class="insp-sub">HP ${s.maxHp} | Щит ${s.maxShield} | Атака ${s.atk} (Дал.${s.range}) | ОД ${s.maxAp}</div>
            <button class="btn-sm" data-order="${bp.id}" ${yard ? '' : 'disabled'}>
              ${yard ? `🏭 Заказать на Верфи (${yard.q},${yard.r})` : '⚠️ Сначала постройте Верфь'}
            </button>
          </div>
        `;
      })
      .join('');

    this.paneDesigner.innerHTML = `
      <div class="card">
        <div class="card-title"><span>🛠️ Конструктор чертежей</span><span>${stats.costTi} Ti / ${stats.costCr}💎</span></div>
        <input class="select-box" id="bp-name" value="${this.draftName}" maxlength="20" />
        <div class="grid-2">
          <select class="select-box" id="sel-chassis">${opt(CHASSIS, this.draftChassis)}</select>
          <select class="select-box" id="sel-weapon">${opt(WEAPONS, this.draftWeapon)}</select>
          <select class="select-box" id="sel-armor">${opt(ARMORS, this.draftArmor)}</select>
          <select class="select-box" id="sel-module">${opt(MODULES, this.draftModule)}</select>
        </div>
        <div class="insp-sub">Прогноз: HP ${stats.maxHp} | Щит ${stats.maxShield} | Атака ${stats.atk} | Дал. ${stats.range} | ОД ${stats.maxAp} | Обзор ${stats.vision}</div>
        <button class="btn-sm" id="btn-save-bp">💾 Сохранить чертёж</button>
      </div>
      ${bpListHtml}
    `;

    document.getElementById('bp-name')?.addEventListener('input', (e) => {
      this.draftName = (e.target as HTMLInputElement).value;
    });
    document.getElementById('sel-chassis')?.addEventListener('change', (e) => {
      this.draftChassis = (e.target as HTMLSelectElement).value as ChassisId;
      this.renderDesignerTab();
    });
    document.getElementById('sel-weapon')?.addEventListener('change', (e) => {
      this.draftWeapon = (e.target as HTMLSelectElement).value as WeaponId;
      this.renderDesignerTab();
    });
    document.getElementById('sel-armor')?.addEventListener('change', (e) => {
      this.draftArmor = (e.target as HTMLSelectElement).value as ArmorId;
      this.renderDesignerTab();
    });
    document.getElementById('sel-module')?.addEventListener('change', (e) => {
      this.draftModule = (e.target as HTMLSelectElement).value as ModuleId;
      this.renderDesignerTab();
    });

    document.getElementById('btn-save-bp')?.addEventListener('click', () => {
      this.state.blueprints.push({
        id: `bp_${Date.now()}`,
        name: this.draftName.trim() || 'Боевой дрон',
        chassis: this.draftChassis,
        weapon: this.draftWeapon,
        armor: this.draftArmor,
        module: this.draftModule,
      });
      hapticNotify('success');
      this.save();
      this.renderDesignerTab();
    });

    this.paneDesigner.querySelectorAll('[data-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bpId = (btn as HTMLElement).dataset.order!;
        const yard = shipyards[0];
        if (!yard) return;
        const res = queueUnitProduction(this.state, bpId, yard.q, yard.r);
        if (res.ok) {
          hapticNotify('success');
          this.save();
        } else {
          hapticNotify('error');
          this.state.log.unshift(res.msg);
        }
        this.renderAll();
      });
    });
  }

  private renderTechTab(): void {
    const branches: { id: TechBranch; title: string }[] = [
      { id: 'industry', title: '⚙️ Индустрия' },
      { id: 'military', title: '⚔️ Военное дело' },
      { id: 'recon', title: '📡 Разведка и Рынок' },
    ];

    this.paneTech.innerHTML = branches
      .map((br) => {
        const nodes = TECH_TREE.filter((t) => t.branch === br.id)
          .map((t) => {
            const unlocked = this.state.unlockedTechs.includes(t.id);
            const reqMet = !t.requires || this.state.unlockedTechs.includes(t.requires);
            const canBuy = !unlocked && reqMet && this.state.resources.science >= t.costScience;
            return `
              <div class="tech-node ${unlocked ? 'unlocked' : !reqMet ? 'locked' : ''}">
                <div>
                  <div style="font-weight:700;font-size:12px;">${t.name}</div>
                  <div class="insp-sub">${t.desc}</div>
                </div>
                <button class="btn-sm" data-tech="${t.id}" ${canBuy ? '' : 'disabled'}>
                  ${unlocked ? '✅' : `${t.costScience} 🔬`}
                </button>
              </div>
            `;
          })
          .join('');
        return `<div class="card"><div class="card-title"><span>${br.title}</span></div>${nodes}</div>`;
      })
      .join('');

    this.paneTech.querySelectorAll('[data-tech]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const techId = (btn as HTMLElement).dataset.tech!;
        const res = researchTech(this.state, techId);
        if (res.ok) {
          hapticNotify('success');
          this.save();
        } else {
          hapticNotify('error');
        }
        this.renderAll();
      });
    });
  }

  private async refreshMarketAndLeaderboard(): Promise<void> {
    this.market = await fetchMarket();
    if (this.activeTab === 'market') {
      await this.renderMarketTab();
    }
  }

  private async renderMarketTab(): Promise<void> {
    const lb = await fetchLeaderboard();
    const lbHtml =
      lb.length > 0
        ? lb
            .map(
              (r, i) =>
                `<div class="insp-head" style="font-size:12px;font-weight:500;"><span>#${i + 1} ${r.corpName} (Ход ${r.turn})</span><strong>👑 ${r.influence}</strong></div>`
            )
            .join('')
        : '<div class="insp-sub">Загрузите данные с сервера или сыграйте первый ход.</div>';

    this.paneMarket.innerHTML = `
      <div class="card">
        <div class="card-title"><span>📈 Глобальная Биржа Сектора</span><span>Кредиты: ${this.state.resources.credits} ₵</span></div>
        <div class="insp-head"><span>🔩 Титан (10 ед.)</span><span>Курс: ${this.market.titaniumPrice} ₵/ед.</span></div>
        <div class="insp-actions">
          <button class="btn-sm" id="buy-ti">Купить 10 Ti</button>
          <button class="btn-sm danger" id="sell-ti">Продать 10 Ti</button>
        </div>
        <div class="insp-head" style="margin-top:6px;"><span>💎 Кристаллы (5 ед.)</span><span>Курс: ${this.market.crystalPrice} ₵/ед.</span></div>
        <div class="insp-actions">
          <button class="btn-sm" id="buy-cr">Купить 5 💎</button>
          <button class="btn-sm danger" id="sell-cr">Продать 5 💎</button>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>🏆 Рейтинг корпораций</span></div>
        ${lbHtml}
      </div>
      <div class="card">
        <button class="btn-sm danger" id="btn-reset-sector">🔄 Начать новый сектор (сброс)</button>
      </div>
    `;

    const doTrade = async (resource: 'titanium' | 'crystals', side: 'buy' | 'sell', amount: number) => {
      const price = resource === 'titanium' ? this.market.titaniumPrice : this.market.crystalPrice;
      const estCost = Math.round(price * amount);
      if (side === 'buy' && this.state.resources.credits < estCost) {
        hapticNotify('error');
        return;
      }
      if (side === 'sell' && this.state.resources[resource] < amount) {
        hapticNotify('error');
        return;
      }

      const res = await tradeMarket(resource, side, amount);
      this.market = res.market;
      if (side === 'buy') {
        this.state.resources.credits -= res.totalCredits;
        this.state.resources[resource] += amount;
      } else {
        this.state.resources[resource] -= amount;
        this.state.resources.credits += res.totalCredits;
      }
      hapticNotify('success');
      this.save();
      this.renderAll();
    };

    document.getElementById('buy-ti')?.addEventListener('click', () => doTrade('titanium', 'buy', 10));
    document.getElementById('sell-ti')?.addEventListener('click', () => doTrade('titanium', 'sell', 10));
    document.getElementById('buy-cr')?.addEventListener('click', () => doTrade('crystals', 'buy', 5));
    document.getElementById('sell-cr')?.addEventListener('click', () => doTrade('crystals', 'sell', 5));
    document.getElementById('btn-reset-sector')?.addEventListener('click', () => {
      if (confirm('Начать новый сектор с 1-го хода?')) {
        this.state = createInitialGameState(Date.now());
        this.selectedHex = { q: -3, r: 3 };
        this.selectedUnitUid = null;
        this.save();
        this.switchTab('map');
      }
    });
  }
}

new AetherCommandApp();
