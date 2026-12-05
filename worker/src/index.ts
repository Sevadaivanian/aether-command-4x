import { createInitialGameState } from '../../shared/game.ts';
import type { CorpLeaderboardEntry, GameState, MarketState } from '../../shared/types.ts';
import { verifyTelegramInitData } from './auth.ts';

export interface Env {
  DB: D1Database;
  BOT_TOKEN?: string;
  DEV_MODE?: string;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Telegram-Init-Data',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const devMode = env.DEV_MODE === 'true';

    if (path === '/api/health') {
      return json({ ok: true, service: 'aether-command-worker' });
    }

    if (path === '/api/leaderboard' && request.method === 'GET') {
      const rows = await env.DB.prepare(
        'SELECT user_id as userId, corp_name as corpName, influence, turn, hexes_owned as hexesOwned FROM corps ORDER BY influence DESC LIMIT 25'
      ).all<CorpLeaderboardEntry>();
      return json({ leaderboard: rows.results ?? [] });
    }

    if (path === '/api/market' && request.method === 'GET') {
      const m = await env.DB.prepare(
        'SELECT titanium_price as titaniumPrice, crystal_price as crystalPrice, titanium_pool as titaniumPool, crystal_pool as crystalPool FROM market_state WHERE id = 1'
      ).first<MarketState>();
      return json({
        market: m ?? { titaniumPrice: 2.2, crystalPrice: 7.5, titaniumPool: 1000, crystalPool: 350 },
      });
    }

    const initData = request.headers.get('X-Telegram-Init-Data') ?? '';
    const user = await verifyTelegramInitData(initData, env.BOT_TOKEN, devMode);
    if (!user) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const now = Date.now();
    const corpName = user.firstName || user.username || 'Aether Corp';

    if (path === '/api/state' && request.method === 'GET') {
      const row = await env.DB.prepare('SELECT state_json FROM corps WHERE user_id = ?')
        .bind(user.id)
        .first<{ state_json: string }>();

      if (row) {
        return json({ state: JSON.parse(row.state_json) as GameState });
      }

      const fresh = createInitialGameState(now);
      const hexesOwned = Object.values(fresh.tiles).filter((t) => t.owner === 'player').length;
      await env.DB.prepare(
        'INSERT INTO corps (user_id, corp_name, influence, turn, hexes_owned, state_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(user.id, corpName, fresh.influence, fresh.turn, hexesOwned, JSON.stringify(fresh), now)
        .run();

      return json({ state: fresh });
    }

    if (path === '/api/state' && request.method === 'POST') {
      const body = (await request.json().catch(() => null)) as { state?: GameState } | null;
      if (!body?.state || typeof body.state.turn !== 'number') {
        return json({ error: 'Invalid state payload' }, 400);
      }
      const st = body.state;
      const hexesOwned = Object.values(st.tiles).filter((t) => t.owner === 'player').length;

      await env.DB.prepare(
        `INSERT INTO corps (user_id, corp_name, influence, turn, hexes_owned, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           corp_name = excluded.corp_name,
           influence = excluded.influence,
           turn = excluded.turn,
           hexes_owned = excluded.hexes_owned,
           state_json = excluded.state_json,
           updated_at = excluded.updated_at`
      )
        .bind(user.id, corpName, Math.round(st.influence), st.turn, hexesOwned, JSON.stringify(st), now)
        .run();

      return json({ ok: true });
    }

    if (path === '/api/market/trade' && request.method === 'POST') {
      const body = (await request.json().catch(() => null)) as {
        resource?: 'titanium' | 'crystals';
        side?: 'buy' | 'sell';
        amount?: number;
      } | null;

      if (!body || !body.resource || !body.side || !body.amount || body.amount <= 0) {
        return json({ error: 'Invalid trade request' }, 400);
      }

      const m = await env.DB.prepare(
        'SELECT titanium_price as titaniumPrice, crystal_price as crystalPrice, titanium_pool as titaniumPool, crystal_pool as crystalPool FROM market_state WHERE id = 1'
      ).first<MarketState>();

      if (!m) return json({ error: 'Market unavailable' }, 500);

      const amt = Math.min(500, Math.floor(body.amount));
      let newTiPrice = m.titaniumPrice;
      let newCrPrice = m.crystalPrice;
      let newTiPool = m.titaniumPool;
      let newCrPool = m.crystalPool;
      let unitPrice = body.resource === 'titanium' ? m.titaniumPrice : m.crystalPrice;

      if (body.resource === 'titanium') {
        if (body.side === 'buy') {
          newTiPool = Math.max(100, m.titaniumPool - amt);
          newTiPrice = Math.min(12, Number((m.titaniumPrice * (1 + amt / 2500)).toFixed(2)));
        } else {
          newTiPool = m.titaniumPool + amt;
          newTiPrice = Math.max(0.8, Number((m.titaniumPrice * (1 - amt / 2500)).toFixed(2)));
        }
      } else {
        if (body.side === 'buy') {
          newCrPool = Math.max(20, m.crystalPool - amt);
          newCrPrice = Math.min(30, Number((m.crystalPrice * (1 + amt / 800)).toFixed(2)));
        } else {
          newCrPool = m.crystalPool + amt;
          newCrPrice = Math.max(2.0, Number((m.crystalPrice * (1 - amt / 800)).toFixed(2)));
        }
      }

      await env.DB.prepare(
        'UPDATE market_state SET titanium_price = ?, crystal_price = ?, titanium_pool = ?, crystal_pool = ?, updated_at = ? WHERE id = 1'
      )
        .bind(newTiPrice, newCrPrice, newTiPool, newCrPool, now)
        .run();

      return json({
        unitPrice,
        totalCredits: Math.round(unitPrice * amt),
        market: {
          titaniumPrice: newTiPrice,
          crystalPrice: newCrPrice,
          titaniumPool: newTiPool,
          crystalPool: newCrPool,
        },
      });
    }

    return json({ error: 'Not found' }, 404);
  },
};
