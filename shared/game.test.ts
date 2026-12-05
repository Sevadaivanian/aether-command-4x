import assert from 'node:assert/strict';
import { computeUnitStats } from './catalog.ts';
import {
  attackTarget,
  buildStructure,
  computeNetEconomy,
  createInitialGameState,
  endTurn,
  moveUnit,
  researchTech,
} from './game.ts';
import { hexDistance, hexKey } from './hex.ts';

const state = createInitialGameState(12345);
assert.equal(state.turn, 1);
assert.ok(Object.keys(state.tiles).length === 91, 'Radius 5 hex map has 91 hexes');
assert.equal(state.tiles[hexKey(-3, 3)].building?.type, 'hq');

// Economy check
const eco = computeNetEconomy(state);
assert.ok(eco.titaniumIncome >= 10);
assert.ok(eco.energyNet >= 0);

// Move starter scout
const scout = state.units.find((u) => u.owner === 'player')!;
const startQ = scout.q;
const startR = scout.r;
const moveRes = moveUnit(state, scout.uid, startQ + 1, startR);
assert.equal(moveRes.ok, true);
assert.equal(hexDistance(startQ, startR, scout.q, scout.r), 1);

// Build Mine on captured hex
state.tiles[hexKey(scout.q, scout.r)].biome = 'ore_vein';
const buildRes = buildStructure(state, scout.q, scout.r, 'mine');
assert.equal(buildRes.ok, true);

// Research tech
state.resources.science = 50;
const techRes = researchTech(state, 'ind_drill');
assert.equal(techRes.ok, true);
assert.ok(state.unlockedTechs.includes('ind_drill'));

// Unit designer stats
const bpStats = computeUnitStats(
  { id: 'test', name: 'Test', chassis: 'tank', weapon: 'laser', armor: 'shield', module: 'afterburner' },
  ['mil_orbital']
);
assert.ok(bpStats.maxHp > 175);
assert.ok(bpStats.maxShield === 65);
assert.equal(bpStats.maxAp, 3);

// End turn & combat
endTurn(state);
assert.equal(state.turn, 2);

// Attack nearby AI if in range (move a player unit next to an AI)
const ai = state.units.find((u) => u.owner === 'ai')!;
const attacker = state.units.find((u) => u.owner === 'player')!;
attacker.q = ai.q - 1;
attacker.r = ai.r;
attacker.ap = 2;
attacker.actedThisTurn = false;
const atkRes = attackTarget(state, attacker.uid, ai.q, ai.r);
assert.equal(atkRes.ok, true);

console.log('All Aether Command 4X engine tests passed!');
