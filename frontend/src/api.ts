import { createInitialGameState } from '../../shared/game.ts';
import type { CorpLeaderboardEntry, GameState, MarketState } from '../../shared/types.ts';
import { getInitData } from './telegram.ts';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const LOCAL_KEY = 'aether_command_save_v1';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': getInitData(),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export async function loadGameState(): Promise<GameState> {
  if (API_URL) {
    try {
      const data = await req<{ state: GameState }>('/api/state');
      return data.state;
    } catch {
      // fallback to local
    }
  }
  const raw = localStorage.getItem(LOCAL_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as GameState;
    } catch {
      // ignore corrupted local save
    }
  }
  return createInitialGameState(Date.now());
}

export async function saveGameState(state: GameState): Promise<void> {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
  if (API_URL) {
    req('/api/state', {
      method: 'POST',
      body: JSON.stringify({ state }),
    }).catch(() => {});
  }
}

export async function fetchMarket(): Promise<MarketState> {
  if (API_URL) {
    try {
      const data = await req<{ market: MarketState }>('/api/market');
      return data.market;
    } catch {
      // fallback
    }
  }
  return { titaniumPrice: 2.2, crystalPrice: 7.5, titaniumPool: 1000, crystalPool: 350 };
}

export async function tradeMarket(
  resource: 'titanium' | 'crystals',
  side: 'buy' | 'sell',
  amount: number
): Promise<{ unitPrice: number; totalCredits: number; market: MarketState }> {
  if (API_URL) {
    return req('/api/market/trade', {
      method: 'POST',
      body: JSON.stringify({ resource, side, amount }),
    });
  }
  const price = resource === 'titanium' ? 2.2 : 7.5;
  return {
    unitPrice: price,
    totalCredits: Math.round(price * amount),
    market: { titaniumPrice: 2.2, crystalPrice: 7.5, titaniumPool: 1000, crystalPool: 350 },
  };
}

export async function fetchLeaderboard(): Promise<CorpLeaderboardEntry[]> {
  if (API_URL) {
    try {
      const data = await req<{ leaderboard: CorpLeaderboardEntry[] }>('/api/leaderboard');
      return data.leaderboard;
    } catch {
      // fallback
    }
  }
  return [];
}
