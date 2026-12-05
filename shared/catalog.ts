import type {
  ArmorId,
  BiomeType,
  BuildingType,
  ChassisId,
  ComputedUnitStats,
  ModuleId,
  TechBranch,
  UnitBlueprint,
  WeaponId,
} from './types.ts';

export const BIOMES: Record<
  BiomeType,
  { name: string; color: string; stroke: string; passable: boolean; defensePct: number; desc: string }
> = {
  wasteland: {
    name: 'Пустошь',
    color: '#111827',
    stroke: '#1f2937',
    passable: true,
    defensePct: 0,
    desc: 'Ровный сектор для застройки',
  },
  ore_vein: {
    name: 'Рудная жила',
    color: '#292524',
    stroke: '#d97706',
    passable: true,
    defensePct: 0,
    desc: 'Шахта даёт +50% Титана',
  },
  energy_rift: {
    name: 'Энерго-разлом',
    color: '#0c2340',
    stroke: '#38bdf8',
    passable: true,
    defensePct: 0,
    desc: 'Реактор даёт +50% Энергии',
  },
  crystal_field: {
    name: 'Кристальное поле',
    color: '#2e1065',
    stroke: '#c084fc',
    passable: true,
    defensePct: 0,
    desc: 'Позволяет добывать Кристаллы (💎)',
  },
  ruins: {
    name: 'Древние руины',
    color: '#1e1b4b',
    stroke: '#818cf8',
    passable: true,
    defensePct: 15,
    desc: 'Даёт +45 🔬 Науки при первом захвате',
  },
  canyon: {
    name: 'Каньон',
    color: '#1c1917',
    stroke: '#78716c',
    passable: true,
    defensePct: 30,
    desc: 'Укрытие: -30% входящего урона',
  },
  asteroid: {
    name: 'Астероиды',
    color: '#090d16',
    stroke: '#334155',
    passable: false,
    defensePct: 0,
    desc: 'Непроходимое астероидное поле',
  },
  citadel: {
    name: 'Цитадель Сектора',
    color: '#3b0764',
    stroke: '#facc15',
    passable: true,
    defensePct: 25,
    desc: '+25 Влияния/ход за контроль центра',
  },
};

export interface BuildingDef {
  type: BuildingType;
  name: string;
  icon: string;
  costTi: number;
  costCr: number;
  energyUse: number; // negative = produces energy
  maxHp: number;
  requiredTech?: string;
  onlyOnBiomes?: BiomeType[];
  desc: string;
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  hq: {
    type: 'hq',
    name: 'Штаб-Цитадель',
    icon: '🏛️',
    costTi: 0,
    costCr: 0,
    energyUse: -8,
    maxHp: 450,
    desc: 'База корпорации (+8⚡, +10 Ti, +4🔬)',
  },
  mine: {
    type: 'mine',
    name: 'Шахта Титана',
    icon: '⛏️',
    costTi: 30,
    costCr: 0,
    energyUse: 3,
    maxHp: 140,
    desc: '+14 Ti/ход (+50% на Рудной жиле)',
  },
  reactor: {
    type: 'reactor',
    name: 'Термореактор',
    icon: '⚡',
    costTi: 35,
    costCr: 0,
    energyUse: -12,
    maxHp: 130,
    desc: '+12⚡ в энергосеть (+50% на Разломе)',
  },
  extractor: {
    type: 'extractor',
    name: 'Экстрактор 💎',
    icon: '💎',
    costTi: 45,
    costCr: 0,
    energyUse: 5,
    maxHp: 130,
    onlyOnBiomes: ['crystal_field'],
    desc: '+6 💎 Кристаллов/ход (только на Кристальном поле)',
  },
  lab: {
    type: 'lab',
    name: 'Научный центр',
    icon: '🔬',
    costTi: 40,
    costCr: 5,
    energyUse: 4,
    maxHp: 140,
    desc: '+12 🔬 Науки/ход',
  },
  shipyard: {
    type: 'shipyard',
    name: 'Верфь мехов',
    icon: '🏭',
    costTi: 55,
    costCr: 5,
    energyUse: 5,
    maxHp: 180,
    desc: 'Производит юнитов по вашим чертежам',
  },
  turret: {
    type: 'turret',
    name: 'Орбитальная турель',
    icon: '🗼',
    costTi: 45,
    costCr: 10,
    energyUse: 4,
    maxHp: 220,
    requiredTech: 'mil_shields',
    desc: 'Автоматически атакует врагов в радиусе 2 гексов',
  },
};

export const CHASSIS: Record<
  ChassisId,
  { name: string; icon: string; hp: number; ap: number; vision: number; costTi: number; reqTech?: string }
> = {
  scout: { name: 'Разведчик', icon: '🛸', hp: 70, ap: 3, vision: 3, costTi: 20 },
  mech: { name: 'Мех-пехота', icon: '🤖', hp: 110, ap: 2, vision: 2, costTi: 30 },
  tank: { name: 'Тяжёлый танк', icon: '🛡️', hp: 175, ap: 2, vision: 2, costTi: 50, reqTech: 'mil_armor' },
  artillery: { name: 'Артиллерия', icon: '🚀', hp: 90, ap: 1, vision: 2, costTi: 55, reqTech: 'mil_plasma' },
};

export const WEAPONS: Record<
  WeaponId,
  {
    name: string;
    atk: number;
    range: number;
    antiShield: number;
    empDrain: number;
    costTi: number;
    costCr: number;
    reqTech?: string;
  }
> = {
  pulse: { name: 'Импульсная пушка', atk: 32, range: 1, antiShield: 1.0, empDrain: 0, costTi: 10, costCr: 0 },
  laser: { name: 'Лазерная батарея', atk: 38, range: 2, antiShield: 1.5, empDrain: 0, costTi: 15, costCr: 5, reqTech: 'mil_plasma' },
  missile: { name: 'Ракетный залп', atk: 44, range: 3, antiShield: 1.0, empDrain: 0, costTi: 20, costCr: 10, reqTech: 'mil_orbital' },
  emp: { name: 'EMP-излучатель', atk: 24, range: 2, antiShield: 2.0, empDrain: 35, costTi: 15, costCr: 8, reqTech: 'recon_crypto' },
};

export const ARMORS: Record<
  ArmorId,
  { name: string; hp: number; shield: number; evasionPct: number; costTi: number; costCr: number; reqTech?: string }
> = {
  titanium: { name: 'Титановая броня', hp: 50, shield: 0, evasionPct: 0, costTi: 12, costCr: 0 },
  shield: { name: 'Энергощит', hp: 10, shield: 65, evasionPct: 5, costTi: 10, costCr: 8, reqTech: 'mil_shields' },
  stealth: { name: 'Стелс-обшивка', hp: 20, shield: 20, evasionPct: 28, costTi: 12, costCr: 8, reqTech: 'recon_sensors' },
};

export const MODULES: Record<
  ModuleId,
  {
    name: string;
    apBonus: number;
    visionBonus: number;
    regen: number;
    siegeMult: number;
    costTi: number;
    costCr: number;
    reqTech?: string;
  }
> = {
  none: { name: 'Без модуля', apBonus: 0, visionBonus: 0, regen: 0, siegeMult: 1, costTi: 0, costCr: 0 },
  afterburner: { name: 'Форсаж (+1 ОД)', apBonus: 1, visionBonus: 0, regen: 0, siegeMult: 1, costTi: 15, costCr: 5 },
  nanobots: { name: 'Нано-ремонт', apBonus: 0, visionBonus: 0, regen: 20, siegeMult: 1, costTi: 15, costCr: 8, reqTech: 'ind_auto' },
  radar: { name: 'Дальний радар', apBonus: 0, visionBonus: 2, regen: 0, siegeMult: 1, costTi: 12, costCr: 4, reqTech: 'recon_sensors' },
  siege_ram: { name: 'Осадный таран', apBonus: 0, visionBonus: 0, regen: 0, siegeMult: 1.6, costTi: 20, costCr: 6 },
};

export interface TechNode {
  id: string;
  branch: TechBranch;
  name: string;
  costScience: number;
  requires?: string;
  desc: string;
}

export const TECH_TREE: TechNode[] = [
  // Industry
  { id: 'ind_drill', branch: 'industry', name: 'Глубокое бурение', costScience: 25, desc: '+25% добычи Титана на всех шахтах' },
  { id: 'ind_fusion', branch: 'industry', name: 'Термояд', costScience: 45, requires: 'ind_drill', desc: '+4⚡ от каждого Реактора' },
  { id: 'ind_auto', branch: 'industry', name: 'Авто-логистика', costScience: 70, requires: 'ind_fusion', desc: 'Открывает Нано-ремонт и +15% кредитов' },
  { id: 'ind_mega', branch: 'industry', name: 'Мега-верфи', costScience: 100, requires: 'ind_auto', desc: 'Сборка всех юнитов на Верфи за 1 ход' },

  // Military
  { id: 'mil_armor', branch: 'military', name: 'Композитная броня', costScience: 30, desc: 'Открывает шасси «Тяжёлый танк»' },
  { id: 'mil_plasma', branch: 'military', name: 'Плазма-оптика', costScience: 50, requires: 'mil_armor', desc: 'Открывает Лазеры и Артиллерию' },
  { id: 'mil_shields', branch: 'military', name: 'Силовые поля', costScience: 75, requires: 'mil_plasma', desc: 'Открывает Энергощит и Орбитальные турели' },
  { id: 'mil_orbital', branch: 'military', name: 'Орбитальный залп', costScience: 110, requires: 'mil_shields', desc: 'Открывает Ракетный залп и +15% урона флота' },

  // Recon & Market
  { id: 'recon_sensors', branch: 'recon', name: 'Дальние сенсоры', costScience: 25, desc: 'Открывает Стелс и Дальний радар' },
  { id: 'recon_crypto', branch: 'recon', name: 'Квантовый взлом', costScience: 50, requires: 'recon_sensors', desc: 'Открывает EMP-излучатель' },
  { id: 'recon_trade', branch: 'recon', name: 'Биржевые боты', costScience: 70, requires: 'recon_crypto', desc: 'Комиссия Биржи 0% и +10 ₵/ход' },
  { id: 'recon_hegemon', branch: 'recon', name: 'Гегемония', costScience: 100, requires: 'recon_trade', desc: '+50% Влияния за контроль гексов' },
];

export function computeUnitStats(bp: UnitBlueprint, unlockedTechs: string[]): ComputedUnitStats {
  const ch = CHASSIS[bp.chassis];
  const wp = WEAPONS[bp.weapon];
  const ar = ARMORS[bp.armor];
  const md = MODULES[bp.module];

  const dmgMult = unlockedTechs.includes('mil_orbital') ? 1.15 : 1.0;

  return {
    maxHp: ch.hp + ar.hp,
    maxShield: ar.shield,
    atk: Math.round(wp.atk * dmgMult),
    range: wp.range,
    maxAp: ch.ap + md.apBonus,
    vision: ch.vision + md.visionBonus,
    evasionPct: ar.evasionPct,
    armorBonus: bp.armor === 'titanium' ? 8 : 0,
    antiShieldMult: wp.antiShield,
    empDrain: wp.empDrain,
    siegeMult: md.siegeMult,
    regenPerTurn: md.regen,
    costTi: ch.costTi + wp.costTi + ar.costTi + md.costTi,
    costCr: wp.costCr + ar.costCr + md.costCr,
  };
}
