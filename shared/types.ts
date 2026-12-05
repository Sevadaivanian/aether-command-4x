export type BiomeType =
  | 'wasteland'
  | 'ore_vein'
  | 'energy_rift'
  | 'crystal_field'
  | 'ruins'
  | 'canyon'
  | 'asteroid'
  | 'citadel';

export type MapLayer = 'tactical' | 'resources' | 'control';

export type BuildingType =
  | 'hq'
  | 'mine'
  | 'reactor'
  | 'extractor'
  | 'lab'
  | 'shipyard'
  | 'turret';

export type ChassisId = 'scout' | 'mech' | 'tank' | 'artillery';
export type WeaponId = 'pulse' | 'laser' | 'missile' | 'emp';
export type ArmorId = 'titanium' | 'shield' | 'stealth';
export type ModuleId = 'none' | 'afterburner' | 'nanobots' | 'radar' | 'siege_ram';

export type TechBranch = 'industry' | 'military' | 'recon';

export interface Resources {
  titanium: number;
  energy: number; // stored buffer or net per turn
  crystals: number;
  science: number;
  credits: number;
}

export interface BuildingInstance {
  type: BuildingType;
  level: 1 | 2 | 3;
  hp: number;
  maxHp: number;
}

export interface UnitBlueprint {
  id: string;
  name: string;
  chassis: ChassisId;
  weapon: WeaponId;
  armor: ArmorId;
  module: ModuleId;
}

export interface ComputedUnitStats {
  maxHp: number;
  maxShield: number;
  atk: number;
  range: number;
  maxAp: number;
  vision: number;
  evasionPct: number;
  armorBonus: number;
  antiShieldMult: number;
  empDrain: number;
  siegeMult: number;
  regenPerTurn: number;
  costTi: number;
  costCr: number;
}

export interface UnitInstance {
  uid: string;
  blueprintId: string;
  name: string;
  owner: 'player' | 'ai' | 'rival';
  q: number;
  r: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  ap: number;
  maxAp: number;
  stats: ComputedUnitStats;
  actedThisTurn: boolean;
}

export interface HexTile {
  q: number;
  r: number;
  biome: BiomeType;
  owner: 'neutral' | 'player' | 'ai' | 'rival';
  explored: boolean;
  visible: boolean;
  building: BuildingInstance | null;
  ruinsLooted?: boolean;
  rivalName?: string;
}

export interface ProductionOrder {
  id: string;
  blueprintId: string;
  name: string;
  q: number;
  r: number;
  turnsLeft: number;
}

export interface GameState {
  turn: number;
  radius: number; // 5 => 11x11 hex diameter (91 hexes)
  resources: Resources;
  influence: number;
  tiles: Record<string, HexTile>; // key = `${q},${r}`
  units: UnitInstance[];
  blueprints: UnitBlueprint[];
  unlockedTechs: string[];
  productionQueue: ProductionOrder[];
  log: string[];
}

export interface MarketState {
  titaniumPrice: number;
  crystalPrice: number;
  titaniumPool: number;
  crystalPool: number;
}

export interface CorpLeaderboardEntry {
  userId: string;
  corpName: string;
  influence: number;
  turn: number;
  hexesOwned: number;
}
