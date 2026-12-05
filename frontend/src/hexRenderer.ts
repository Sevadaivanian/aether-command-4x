import { BIOMES, BUILDINGS, CHASSIS } from '../../shared/catalog.ts';
import { axialToPixel, hexDistance, hexKey, pixelToAxial } from '../../shared/hex.ts';
import type { GameState, MapLayer, UnitInstance } from '../../shared/types.ts';

export class HexMapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private hexSize = 28;
  private panX = 0;
  private panY = 0;
  private dragging = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private state: GameState | null = null;
  private layer: MapLayer = 'tactical';
  private selectedHex: { q: number; r: number } | null = null;
  private selectedUnit: UnitInstance | null = null;
  private onSelectHex: (q: number, r: number) => void;

  constructor(canvas: HTMLCanvasElement, onSelectHex: (q: number, r: number) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.onSelectHex = onSelectHex;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindPointerEvents();
  }

  resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(rect.width * dpr);
    this.canvas.height = Math.floor(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  centerOn(q: number, r: number): void {
    const p = axialToPixel(q, r, this.hexSize);
    this.panX = -p.x;
    this.panY = -p.y;
    this.draw();
  }

  zoom(delta: number): void {
    this.hexSize = Math.max(18, Math.min(46, this.hexSize + delta));
    this.draw();
  }

  setLayer(layer: MapLayer): void {
    this.layer = layer;
    this.draw();
  }

  update(state: GameState, selectedHex: { q: number; r: number } | null, selectedUnit: UnitInstance | null): void {
    this.state = state;
    this.selectedHex = selectedHex;
    this.selectedUnit = selectedUnit;
    this.draw();
  }

  private bindPointerEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.dragMoved = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) this.dragMoved = true;
      this.panX += dx;
      this.panY += dy;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.draw();
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (!this.dragMoved && this.state) {
        const rect = this.canvas.getBoundingClientRect();
        const cx = rect.width / 2 + this.panX;
        const cy = rect.height / 2 + this.panY;
        const { q, r } = pixelToAxial(e.clientX - rect.left - cx, e.clientY - rect.top - cy, this.hexSize);
        if (this.state.tiles[hexKey(q, r)]) {
          this.onSelectHex(q, r);
        }
      }
    });
  }

  private drawHexPath(cx: number, cy: number, size: number): void {
    this.ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 180) * (60 * i - 30);
      const vx = cx + size * Math.cos(angle);
      const vy = cy + size * Math.sin(angle);
      if (i === 0) this.ctx.moveTo(vx, vy);
      else this.ctx.lineTo(vx, vy);
    }
    this.ctx.closePath();
  }

  draw(): void {
    if (!this.state) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w === 0 || h === 0) return;

    this.ctx.clearRect(0, 0, w, h);
    const originX = w / 2 + this.panX;
    const originY = h / 2 + this.panY;

    for (const tile of Object.values(this.state.tiles)) {
      const p = axialToPixel(tile.q, tile.r, this.hexSize);
      const cx = originX + p.x;
      const cy = originY + p.y;

      this.drawHexPath(cx, cy, this.hexSize - 1.2);

      if (!tile.explored) {
        this.ctx.fillStyle = '#070b14';
        this.ctx.strokeStyle = '#111827';
        this.ctx.lineWidth = 1;
        this.ctx.fill();
        this.ctx.stroke();
        continue;
      }

      const biome = BIOMES[tile.biome];
      let fill = biome.color;
      let stroke = biome.stroke;

      if (this.layer === 'control') {
        if (tile.owner === 'player') fill = 'rgba(14, 165, 233, 0.28)';
        else if (tile.owner === 'ai' || tile.owner === 'rival') fill = 'rgba(239, 68, 68, 0.28)';
        else fill = '#0f172a';
      } else if (this.layer === 'resources') {
        if (tile.biome === 'ore_vein') fill = 'rgba(217, 119, 6, 0.35)';
        else if (tile.biome === 'energy_rift') fill = 'rgba(56, 189, 248, 0.32)';
        else if (tile.biome === 'crystal_field') fill = 'rgba(192, 132, 252, 0.35)';
        else if (tile.biome === 'ruins') fill = 'rgba(129, 140, 248, 0.3)';
        else fill = '#0b1120';
      }

      this.ctx.globalAlpha = tile.visible ? 1.0 : 0.48;
      this.ctx.fillStyle = fill;
      this.ctx.fill();

      this.ctx.strokeStyle = tile.owner === 'player' ? '#38bdf8' : tile.owner === 'ai' ? '#ef4444' : stroke;
      this.ctx.lineWidth = tile.owner !== 'neutral' ? 1.5 : 1;
      this.ctx.stroke();

      // Movement & attack range overlays
      if (this.selectedUnit && tile.visible && biome.passable) {
        const d = hexDistance(this.selectedUnit.q, this.selectedUnit.r, tile.q, tile.r);
        const enemyOnTile = this.state.units.some((u) => u.q === tile.q && u.r === tile.r && u.owner !== 'player');
        if (enemyOnTile && d <= this.selectedUnit.stats.range && !this.selectedUnit.actedThisTurn) {
          this.ctx.strokeStyle = '#ef4444';
          this.ctx.lineWidth = 2.2;
          this.ctx.stroke();
        } else if (d > 0 && d <= this.selectedUnit.ap && !enemyOnTile) {
          this.ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
          this.ctx.lineWidth = 1.6;
          this.ctx.stroke();
        }
      }

      // Building icon
      if (tile.building) {
        const bDef = BUILDINGS[tile.building.type];
        this.ctx.font = `${Math.floor(this.hexSize * 0.55)}px sans-serif`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText(bDef.icon, cx, cy - 3);

        this.ctx.font = 'bold 8px sans-serif';
        this.ctx.fillStyle = '#e2e8f0';
        this.ctx.fillText(`L${tile.building.level}`, cx, cy + this.hexSize * 0.45);
      } else if (tile.biome === 'citadel') {
        this.ctx.font = `${Math.floor(this.hexSize * 0.5)}px sans-serif`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText('👑', cx, cy);
      } else if (tile.biome === 'ruins' && !tile.ruinsLooted) {
        this.ctx.font = `${Math.floor(this.hexSize * 0.45)}px sans-serif`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText('🏛', cx, cy);
      }

      this.ctx.globalAlpha = 1.0;

      // Selected hex border
      if (this.selectedHex && this.selectedHex.q === tile.q && this.selectedHex.r === tile.r) {
        this.drawHexPath(cx, cy, this.hexSize - 2);
        this.ctx.strokeStyle = '#facc15';
        this.ctx.lineWidth = 2.6;
        this.ctx.stroke();
      }
    }

    // Draw visible units
    for (const u of this.state.units) {
      const tile = this.state.tiles[hexKey(u.q, u.r)];
      if (!tile || !tile.visible) continue;

      const p = axialToPixel(u.q, u.r, this.hexSize);
      const cx = originX + p.x;
      const cy = originY + p.y;

      const bp = this.state.blueprints.find((b) => b.id === u.blueprintId);
      const icon = bp ? CHASSIS[bp.chassis].icon : '🤖';

      this.ctx.fillStyle = u.owner === 'player' ? 'rgba(14, 165, 233, 0.9)' : 'rgba(239, 68, 68, 0.9)';
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, this.hexSize * 0.38, 0, Math.PI * 2);
      this.ctx.fill();

      this.ctx.font = `${Math.floor(this.hexSize * 0.45)}px sans-serif`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(icon, cx, cy);

      // HP bar
      const bw = this.hexSize * 0.72;
      const bx = cx - bw / 2;
      const by = cy + this.hexSize * 0.42;
      this.ctx.fillStyle = 'rgba(0,0,0,0.7)';
      this.ctx.fillRect(bx, by, bw, 3);
      this.ctx.fillStyle = u.owner === 'player' ? '#22c55e' : '#ef4444';
      this.ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 3);
    }
  }
}
