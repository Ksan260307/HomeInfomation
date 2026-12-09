import { useCallback, useEffect } from 'react';
import { api } from '../api/client';
import { toYmd } from '../lib/holidays';
import { useApp } from '../state/store';

/**
 * 家族で共有するタイルのデータ（PC の data/boards.json の kv に保存）。
 * 書き込みはすぐ画面に反映し、裏でサーバーへ保存する。他の端末の変更は 15 秒ごとに取り込む。
 */

let syncUsers = 0;
let syncTimer: number | undefined;

function startSync() {
  syncUsers++;
  if (syncTimer !== undefined) return;
  syncTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void useApp.getState().refreshBoards();
  }, 15_000);
}

function stopSync() {
  syncUsers = Math.max(0, syncUsers - 1);
  if (syncUsers === 0 && syncTimer !== undefined) {
    window.clearInterval(syncTimer);
    syncTimer = undefined;
  }
}

/** タイルの「共有ID」オプションから保存キーを作る（英数字・ハイフンのみ） */
export function sharedKey(type: string, shareId: unknown): string {
  const id = String(shareId ?? '').replace(/[^\w-]/g, '').slice(0, 30);
  return id ? `${type}.${id}` : type;
}

/** 共有データを書き換える（フックの外からも使える）。画面にはすぐ反映し、裏でサーバーへ保存する */
export function updateShared<T>(key: string, fallback: T, next: T | ((cur: T) => T)) {
  const { boards, setBoards, toast } = useApp.getState();
  const cur = (boards.kv?.[key] as T | undefined) ?? fallback;
  const resolved = typeof next === 'function' ? (next as (c: T) => T)(cur) : next;
  setBoards({ ...boards, kv: { ...boards.kv, [key]: resolved } });
  api
    .putKv(key, resolved)
    .then((b) => useApp.getState().setBoards(b))
    .catch((e: Error) => toast(`保存できませんでした: ${e.message}`, 'error'));
}

export function useShared<T>(key: string, fallback: T): [T, (next: T | ((cur: T) => T)) => void] {
  const stored = useApp((s) => s.boards.kv?.[key]) as T | undefined;
  const value = stored ?? fallback;

  useEffect(() => {
    startSync();
    return stopSync;
  }, []);

  const set = useCallback(
    (next: T | ((cur: T) => T)) => updateShared(key, fallback, next),
    // fallback はリテラルで渡されることが多いので依存に入れない（初回の値で十分）
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  return [value, set];
}

/** 日付ごとにリセットされる共有データ（お薬チェック・水分補給など） */
export function useDailyShared<T>(key: string, fallback: T, now: number): [T, (next: T | ((cur: T) => T)) => void] {
  const today = toYmd(new Date(now));
  const [raw, setRaw] = useShared<{ date: string; value: T } | null>(key, null);
  const value = raw && raw.date === today ? raw.value : fallback;
  const set = useCallback(
    (next: T | ((cur: T) => T)) =>
      setRaw((cur) => {
        const base = cur && cur.date === today ? cur.value : fallback;
        return { date: today, value: typeof next === 'function' ? (next as (c: T) => T)(base) : next };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setRaw, today],
  );
  return [value, set];
}
