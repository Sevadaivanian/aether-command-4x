import { BIOMES, BUILDINGS, TECH_TREE, computeUnitStats } from './catalog.ts';
import { getNeighbors, hexDistance, hexKey } from './hex.ts';
import type {
  BiomeType,
  BuildingType,
  GameState,
  HexTile,
  UnitBlueprint,
  UnitInstance,
} from './types.ts';

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createInitialGameState(seed = Date.now()): GameState {
  const rng = mulberry32(seed);
  const radius = 5;
  const tiles: Record<string, HexTile> = {};

  for (let q = -radius; q <= radius; q++) {
    const r1 = Math.max(-radius, -q - radius);
    const r2 = Math.min(radius, -q + radius);
    for (let r = r1; r <= r2; r++) {
      let biome: BiomeType = 'wasteland';
      const distCenter = hexDistance(q, r, 0, 0);
      if (distCenter === 0) {
        biome = 'citadel';
      } else {
        const roll = rng();
        if (roll < 0.14) biome = 'ore_vein';
        else if (roll < 0.27) biome = 'energy_rift';
        else if (roll < 0.36) biome = 'crystal_field';
        else if (roll < 0.44) biome = 'ruins';
        else if (roll < 0.54) biome = 'canyon';
        else if (roll < 0.62 && distCenter >= 2) biome = 'asteroid';
      }

      tiles[hexKey(q, r)] = {
        q,
        r,
        biome,
        owner: 'neutral',
        explored: false,
        visible: false,
        building: null,
      };
    }
  }

  // Player HQ at (-3, 3) -> guaranteed passable wasteland
  const hqQ = -3;
  const hqR = 3;
  const hqTile = tiles[hexKey(hqQ, hqR)];
  hqTile.biome = 'wasteland';
  hqTile.owner = 'player';
  hqTile.building = { type: 'hq', level: 1, hp: 450, maxHp: 450 };

  // Guarantee nearby ore & energy so early expansion is smooth
  const near = getNeighbors(hqQ, hqR, tiles);
  if (near[0]) near[0].biome = 'ore_vein';
  if (near[1]) near[1].biome = 'energy_rift';
  if (near[2]) near[2].biome = 'wasteland';

  const starterBlueprints: UnitBlueprint[] = [
    { id: 'bp_scout', name: 'Корвет «Искатель»', chassis: 'scout', weapon: 'pulse', armor: 'titanium', module: 'none' },
    { id: 'bp_mech', name: 'Штурмовой Мех', chassis: 'mech', weapon: 'pulse', armor: 'titanium', module: 'none' },
  ];

  const makeUnit = (
    uid: string,
    bp: UnitBlueprint,
    owner: 'player' | 'ai' | 'rival',
    q: number,
    r: number
  ): UnitInstance => {
    const stats = computeUnitStats(bp, []);
    return {
      uid,
      blueprintId: bp.id,
      name: bp.name,
      owner,
      q,
      r,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      shield: stats.maxShield,
      maxShield: stats.maxShield,
      ap: stats.maxAp,
      maxAp: stats.maxAp,
      stats,
      actedThisTurn: false,
    };
  };

  const units: UnitInstance[] = [
    makeUnit('u_start_1', starterBlueprints[0], 'player', hqQ + 1, hqR - 1),
    makeUnit('u_start_2', starterBlueprints[1], 'player', hqQ, hqR - 1),
  ];

  // Spawn AI guardians around Citadel & outer sectors
  const aiSpawns: [number, number][] = [
    [0, 0],
    [2, -1],
    [-1, -2],
    [3, -3],
  ];
  aiSpawns.forEach(([aq, ar], idx) => {
    const t = tiles[hexKey(aq, ar)];
    if (t) {
      if (t.biome === 'asteroid') t.biome = 'wasteland';
      t.owner = 'ai';
      const bp = idx === 0 ? starterBlueprints[1] : starterBlueprints[0];
      const u = makeUnit(`ai_${idx}`, bp, 'ai', aq, ar);
      u.name = idx === 0 ? 'Страж Цитадели' : `Дрон-патруль #${idx}`;
      units.push(u);
    }
  });

  const state: GameState = {
    turn: 1,
    radius,
    resources: {
      titanium: 85,
      energy: 0,
      crystals: 10,
      science: 15,
      credits: 50,
    },
    influence: 10,
    tiles,
    units,
    blueprints: starterBlueprints,
    unlockedTechs: [],
    productionQueue: [],
    log: ['Ход 1: Штаб развёрнут. Разведуйте сектор и постройте Шахту.'],
  };

  recomputeVisibility(state);
  return state;
}

export function recomputeVisibility(state: GameState): void {
  for (const tile of Object.values(state.tiles)) {
    tile.visible = false;
  }

  const revealAround = (cq: number, cr: number, range: number) => {
    for (const tile of Object.values(state.tiles)) {
      if (hexDistance(cq, cr, tile.q, tile.r) <= range) {
        tile.visible = true;
        tile.explored = true;
      }
    }
  };

  for (const tile of Object.values(state.tiles)) {
    if (tile.owner === 'player' && tile.building) {
      revealAround(tile.q, tile.r, tile.building.type === 'hq' ? 3 : 2);
    }
  }
  for (const u of state.units) {
    if (u.owner === 'player') {
      revealAround(u.q, u.r, u.stats.vision);
    }
  }
}

export interface EconomySummary {
  titaniumIncome: number;
  energyProd: number;
  energyUse: number;
  energyNet: number;
  efficiency: number; // 1.0 or 0.5 if deficit
  crystalIncome: number;
  scienceIncome: number;
  creditsIncome: number;
  hexesOwned: number;
}

export function computeNetEconomy(state: GameState): EconomySummary {
  let energyProd = 0;
  let energyUse = 0;
  let tiRaw = 0;
  let crRaw = 0;
  let sciRaw = 0;
  let hexesOwned = 0;

  const hasDrill = state.unlockedTechs.includes('ind_drill');
  const hasFusion = state.unlockedTechs.includes('ind_fusion');
  const hasAuto = state.unlockedTechs.includes('ind_auto');
  const hasTrade = state.unlockedTechs.includes('recon_trade');

  for (const tile of Object.values(state.tiles)) {
    if (tile.owner !== 'player') continue;
    hexesOwned++;

    const b = tile.building;
    if (!b) continue;

    const lvlMult = 1 + (b.level - 1) * 0.5;
    if (b.type === 'hq') {
      energyProd += 8;
      tiRaw += 10;
      sciRaw += 4;
    } else if (b.type === 'reactor') {
      const riftBonus = tile.biome === 'energy_rift' ? 1.5 : 1.0;
      const techBonus = hasFusion ? 4 : 0;
      energyProd += Math.round((12 * lvlMult + techBonus) * riftBonus);
    } else {
      const def = BUILDINGS[b.type];
      energyUse += def.energyUse * b.level;
    }

    if (b.type === 'mine') {
      const oreBonus = tile.biome === 'ore_vein' ? 1.5 : 1.0;
      const drillBonus = hasDrill ? 1.25 : 1.0;
      tiRaw += Math.round(14 * lvlMult * oreBonus * drillBonus);
    } else if (b.type === 'extractor') {
      crRaw += Math.round(6 * lvlMult);
    } else if (b.type === 'lab') {
      sciRaw += Math.round(12 * lvlMult);
    }
  }

  const energyNet = energyProd - energyUse;
  const efficiency = energyNet >= 0 ? 1.0 : 0.5;
  const baseCredits = 8 + hexesOwned * 2 + (hasTrade ? 10 : 0);
  const creditsIncome = Math.round(baseCredits * (hasAuto ? 1.15 : 1.0));

  return {
    titaniumIncome: Math.round(tiRaw * efficiency),
    energyProd,
    energyUse,
    energyNet,
    efficiency,
    crystalIncome: Math.round(crRaw * efficiency),
    scienceIncome: Math.round(sciRaw * efficiency),
    creditsIncome,
    hexesOwned,
  };
}

export function moveUnit(state: GameState, uid: string, targetQ: number, targetR: number): { ok: boolean; msg: string } {
  const unit = state.units.find((u) => u.uid === uid && u.owner === 'player');
  if (!unit) return { ok: false, msg: 'Юнит не найден' };
  const tile = state.tiles[hexKey(targetQ, targetR)];
  if (!tile || !BIOMES[tile.biome].passable) return { ok: false, msg: 'Сектор непроходим' };

  const dist = hexDistance(unit.q, unit.r, targetQ, targetR);
  if (dist === 0 || dist > unit.ap) return { ok: false, msg: 'Недостаточно ОД' };

  const occupied = state.units.some((u) => u.q === targetQ && u.r === targetR);
  if (occupied) return { ok: false, msg: 'Клетка занята другим отрядом' };
  if (tile.building && tile.owner !== 'player' && tile.owner !== 'neutral') {
    return { ok: false, msg: 'Сначала уничтожьте вражеское сооружение' };
  }

  unit.q = targetQ;
  unit.r = targetR;
  unit.ap -= dist;

  if (tile.owner !== 'player') {
    tile.owner = 'player';
    state.influence += tile.biome === 'citadel' ? 20 : 3;
    if (tile.biome === 'ruins' && !tile.ruinsLooted) {
      tile.ruinsLooted = true;
      state.resources.science += 45;
      state.log.unshift(`🔬 Руины (${targetQ},${targetR}) исследованы: +45 Науки!`);
    }
  }

  recomputeVisibility(state);
  return { ok: true, msg: 'Перемещение выполнено' };
}

export function attackTarget(state: GameState, uid: string, targetQ: number, targetR: number): { ok: boolean; msg: string } {
  const attacker = state.units.find((u) => u.uid === uid && u.owner === 'player');
  if (!attacker) return { ok: false, msg: 'Юнит не найден' };
  if (attacker.actedThisTurn || attacker.ap <= 0) return { ok: false, msg: 'Отряд уже атаковал или нет ОД' };

  const dist = hexDistance(attacker.q, attacker.r, targetQ, targetR);
  if (dist > attacker.stats.range) return { ok: false, msg: 'Цель вне радиуса стрельбы' };

  const defender = state.units.find((u) => u.q === targetQ && u.r === targetR && u.owner !== 'player');
  const tile = state.tiles[hexKey(targetQ, targetR)];

  if (!defender && !(tile && tile.building && tile.owner !== 'player')) {
    return { ok: false, msg: 'На клетке нет вражеской цели' };
  }

  attacker.ap = Math.max(0, attacker.ap - 1);
  attacker.actedThisTurn = true;

  if (defender) {
    const coverMult = tile ? 1 - BIOMES[tile.biome].defensePct / 100 : 1;
    let dmg = Math.max(6, Math.round(attacker.stats.atk * coverMult - defender.stats.armorBonus));

    if (defender.shield > 0) {
      const shieldDmg = Math.round(dmg * attacker.stats.antiShieldMult) + attacker.stats.empDrain;
      const absorbed = Math.min(defender.shield, shieldDmg);
      defender.shield -= absorbed;
      dmg = Math.max(0, dmg - Math.round(absorbed / attacker.stats.antiShieldMult));
    }

    defender.hp = Math.max(0, defender.hp - dmg);
    state.log.unshift(`⚔️ ${attacker.name} нанёс ${dmg} урона по ${defender.name}`);

    if (defender.hp <= 0) {
      state.units = state.units.filter((u) => u.uid !== defender.uid);
      state.influence += 15;
      state.resources.credits += 15;
      state.log.unshift(`💥 ${defender.name} уничтожен! (+15 Влияния, +15 ₵)`);
    } else if (hexDistance(defender.q, defender.r, attacker.q, attacker.r) <= defender.stats.range) {
      // Counter-fire at 60% power
      const retDmg = Math.max(4, Math.round(defender.stats.atk * 0.6 - attacker.stats.armorBonus));
      let rem = retDmg;
      if (attacker.shield > 0) {
        const abs = Math.min(attacker.shield, rem);
        attacker.shield -= abs;
        rem -= abs;
      }
      attacker.hp = Math.max(0, attacker.hp - rem);
      if (attacker.hp <= 0) {
        state.units = state.units.filter((u) => u.uid !== attacker.uid);
        state.log.unshift(`💀 ${attacker.name} погиб от ответного огня!`);
      }
    }
  } else if (tile && tile.building) {
    const siegeDmg = Math.round(attacker.stats.atk * attacker.stats.siegeMult);
    tile.building.hp = Math.max(0, tile.building.hp - siegeDmg);
    state.log.unshift(`🏚️ Осада постройки: -${siegeDmg} HP`);
    if (tile.building.hp <= 0) {
      tile.building = null;
      tile.owner = 'player';
      state.influence += 25;
      state.log.unshift(`🏴 Постройка разрушена, сектор захвачен!`);
    }
  }

  recomputeVisibility(state);
  return { ok: true, msg: 'Атака выполнена' };
}

export function buildStructure(state: GameState, q: number, r: number, type: BuildingType): { ok: boolean; msg: string } {
  const tile = state.tiles[hexKey(q, r)];
  if (!tile || tile.owner !== 'player') return { ok: false, msg: 'Сектор должен принадлежать вам' };
  if (tile.building) return { ok: false, msg: 'На секторе уже есть постройка' };

  const def = BUILDINGS[type];
  if (def.requiredTech && !state.unlockedTechs.includes(def.requiredTech)) {
    return { ok: false, msg: 'Технология ещё не изучена' };
  }
  if (def.onlyOnBiomes && !def.onlyOnBiomes.includes(tile.biome)) {
    return { ok: false, msg: 'Неподходящий биом для этого здания' };
  }
  if (state.resources.titanium < def.costTi || state.resources.crystals < def.costCr) {
    return { ok: false, msg: 'Недостаточно Титана или Кристаллов' };
  }

  state.resources.titanium -= def.costTi;
  state.resources.crystals -= def.costCr;
  tile.building = { type, level: 1, hp: def.maxHp, maxHp: def.maxHp };
  state.influence += 8;
  state.log.unshift(`🏗️ Построено: ${def.name} (${q},${r})`);
  recomputeVisibility(state);
  return { ok: true, msg: 'Постройка завершена' };
}

export function upgradeBuilding(state: GameState, q: number, r: number): { ok: boolean; msg: string } {
  const tile = state.tiles[hexKey(q, r)];
  if (!tile || tile.owner !== 'player' || !tile.building) return { ok: false, msg: 'Здание не найдено' };
  if (tile.building.level >= 3) return { ok: false, msg: 'Максимальный уровень (3)' };

  const costTi = 30 * tile.building.level;
  const costCr = tile.building.level === 2 ? 8 : 0;
  if (state.resources.titanium < costTi || state.resources.crystals < costCr) {
    return { ok: false, msg: `Нужно ${costTi} Ti` + (costCr ? ` и ${costCr} 💎` : '') };
  }

  state.resources.titanium -= costTi;
  state.resources.crystals -= costCr;
  tile.building.level = (tile.building.level + 1) as 1 | 2 | 3;
  tile.building.maxHp += 60;
  tile.building.hp += 60;
  state.log.unshift(`⬆️ ${BUILDINGS[tile.building.type].name} улучшен до Ур.${tile.building.level}`);
  return { ok: true, msg: 'Улучшено' };
}

export function queueUnitProduction(
  state: GameState,
  blueprintId: string,
  q: number,
  r: number
): { ok: boolean; msg: string } {
  const tile = state.tiles[hexKey(q, r)];
  if (!tile || tile.owner !== 'player' || tile.building?.type !== 'shipyard') {
    return { ok: false, msg: 'Выберите сектор с Верфью' };
  }
  const bp = state.blueprints.find((b) => b.id === blueprintId);
  if (!bp) return { ok: false, msg: 'Чертёж не найден' };

  const stats = computeUnitStats(bp, state.unlockedTechs);
  if (state.resources.titanium < stats.costTi || state.resources.crystals < stats.costCr) {
    return { ok: false, msg: `Нужно ${stats.costTi} Ti и ${stats.costCr} 💎` };
  }

  state.resources.titanium -= stats.costTi;
  state.resources.crystals -= stats.costCr;
  const turnsLeft = state.unlockedTechs.includes('ind_mega') ? 1 : 2;
  state.productionQueue.push({
    id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    blueprintId: bp.id,
    name: bp.name,
    q,
    r,
    turnsLeft,
  });
  state.log.unshift(`🏭 Заказ на Верфи: ${bp.name} (${turnsLeft} ход.)`);
  return { ok: true, msg: 'Добавлено в очередь Верфи' };
}

export function researchTech(state: GameState, techId: string): { ok: boolean; msg: string } {
  const node = TECH_TREE.find((t) => t.id === techId);
  if (!node) return { ok: false, msg: 'Технология не найдена' };
  if (state.unlockedTechs.includes(techId)) return { ok: false, msg: 'Уже изучено' };
  if (node.requires && !state.unlockedTechs.includes(node.requires)) {
    return { ok: false, msg: 'Сначала изучите предыдущую технологию' };
  }
  if (state.resources.science < node.costScience) {
    return { ok: false, msg: `Недостаточно Науки (${node.costScience} 🔬)` };
  }

  state.resources.science -= node.costScience;
  state.unlockedTechs.push(techId);
  state.influence += 15;
  state.log.unshift(`🧬 Изучено: ${node.name}!`);

  // Refresh stats on existing player units
  for (const u of state.units) {
    if (u.owner === 'player') {
      const bp = state.blueprints.find((b) => b.id === u.blueprintId);
      if (bp) {
        u.stats = computeUnitStats(bp, state.unlockedTechs);
        u.maxAp = u.stats.maxAp;
      }
    }
  }
  return { ok: true, msg: 'Технология открыта' };
}

export function endTurn(state: GameState): void {
  const eco = computeNetEconomy(state);
  state.resources.titanium += eco.titaniumIncome;
  state.resources.energy = eco.energyNet;
  state.resources.crystals += eco.crystalIncome;
  state.resources.science += eco.scienceIncome;
  state.resources.credits += eco.creditsIncome;

  const hasHegemon = state.unlockedTechs.includes('recon_hegemon');
  const citadelOwned = state.tiles['0,0']?.owner === 'player';
  const infGain = Math.round((eco.hexesOwned + (citadelOwned ? 25 : 0)) * (hasHegemon ? 1.5 : 1.0));
  state.influence += infGain;

  // Shipyard queue
  const remainingOrders = [];
  for (const ord of state.productionQueue) {
    ord.turnsLeft -= 1;
    if (ord.turnsLeft <= 0) {
      const bp = state.blueprints.find((b) => b.id === ord.blueprintId);
      if (bp) {
        let spawnTile = state.tiles[hexKey(ord.q, ord.r)];
        if (!spawnTile || state.units.some((u) => u.q === spawnTile.q && u.r === spawnTile.r)) {
          spawnTile =
            getNeighbors(ord.q, ord.r, state.tiles).find(
              (n) => BIOMES[n.biome].passable && !state.units.some((u) => u.q === n.q && u.r === n.r)
            ) ?? spawnTile;
        }
        if (spawnTile && !state.units.some((u) => u.q === spawnTile.q && u.r === spawnTile.r)) {
          const stats = computeUnitStats(bp, state.unlockedTechs);
          state.units.push({
            uid: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            blueprintId: bp.id,
            name: bp.name,
            owner: 'player',
            q: spawnTile.q,
            r: spawnTile.r,
            hp: stats.maxHp,
            maxHp: stats.maxHp,
            shield: stats.maxShield,
            maxShield: stats.maxShield,
            ap: stats.maxAp,
            maxAp: stats.maxAp,
            stats,
            actedThisTurn: false,
          });
          state.log.unshift(`🚀 Сошёл с верфи: ${bp.name}`);
        } else {
          ord.turnsLeft = 1;
          remainingOrders.push(ord);
        }
      }
    } else {
      remainingOrders.push(ord);
    }
  }
  state.productionQueue = remainingOrders;

  // Orbital Turrets auto-fire
  for (const tile of Object.values(state.tiles)) {
    if (tile.owner === 'player' && tile.building?.type === 'turret') {
      const target = state.units.find(
        (u) => u.owner !== 'player' && hexDistance(tile.q, tile.r, u.q, u.r) <= 2
      );
      if (target) {
        const dmg = 28 * tile.building.level;
        target.hp = Math.max(0, target.hp - dmg);
        state.log.unshift(`🗼 Турель (${tile.q},${tile.r}) ударила по ${target.name} (-${dmg} HP)`);
        if (target.hp <= 0) {
          state.units = state.units.filter((u) => u.uid !== target.uid);
        }
      }
    }
  }

  // Refresh player units
  for (const u of state.units) {
    if (u.owner === 'player') {
      u.ap = u.maxAp;
      u.actedThisTurn = false;
      u.shield = Math.min(u.maxShield, u.shield + Math.round(u.maxShield * 0.35));
      if (u.stats.regenPerTurn > 0) {
        u.hp = Math.min(u.maxHp, u.hp + u.stats.regenPerTurn);
      }
    }
  }

  // Simple AI Patrol: attack adjacent player units or step toward nearest player unit
  for (const ai of [...state.units]) {
    if (ai.owner === 'player') continue;
    const target = state.units
      .filter((u) => u.owner === 'player')
      .sort((a, b) => hexDistance(ai.q, ai.r, a.q, a.r) - hexDistance(ai.q, ai.r, b.q, b.r))[0];
    if (!target) continue;

    const d = hexDistance(ai.q, ai.r, target.q, target.r);
    if (d <= ai.stats.range) {
      const dmg = Math.max(5, ai.stats.atk - target.stats.armorBonus);
      let rem = dmg;
      if (target.shield > 0) {
        const abs = Math.min(target.shield, rem);
        target.shield -= abs;
        rem -= abs;
      }
      target.hp = Math.max(0, target.hp - rem);
      state.log.unshift(`👾 ${ai.name} атаковал ${target.name} (-${dmg})`);
      if (target.hp <= 0) {
        state.units = state.units.filter((u) => u.uid !== target.uid);
        state.log.unshift(`💀 ${target.name} потерян!`);
      }
    } else if (d <= 4) {
      const step = getNeighbors(ai.q, ai.r, state.tiles)
        .filter((n) => BIOMES[n.biome].passable && !state.units.some((u) => u.q === n.q && u.r === n.r))
        .sort((a, b) => hexDistance(a.q, a.r, target.q, target.r) - hexDistance(b.q, b.r, target.q, target.r))[0];
      if (step) {
        ai.q = step.q;
        ai.r = step.r;
      }
    }
  }

  state.turn += 1;
  state.log = state.log.slice(0, 20);
  recomputeVisibility(state);
}
