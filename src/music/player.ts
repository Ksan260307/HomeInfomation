import { create } from 'zustand';
import type { MusicTrack } from '../../shared/types';
import { updateShared } from '../hooks/useShared';

/**
 * 音楽の再生エンジン。
 * <audio> を1つだけ持ち、タイルが画面から外れても（ページを切り替えても）再生を続ける。
 * 再生キュー・シャッフル・リピートを管理し、iPad のロック画面やコントロールセンターからも操作できるようにする。
 */

export type RepeatMode = 'off' | 'all' | 'one';

export const streamUrl = (t: Pick<MusicTrack, 'id'>) => `/api/music/stream/${t.id}`;
/** ジャケットのサムネイルの大きさ（PC 側で縮めて保存したもの。一覧が軽くなる） */
export type CoverSize = 128 | 256 | 384 | 512;
export const coverUrl = (name?: string, size?: CoverSize) => (name ? `/api/music/cover/${name}${size ? `?w=${size}` : ''}` : '');

interface PlayerState {
  queue: MusicTrack[];
  /** シャッフル前の並び（シャッフルを切ったら戻す） */
  original: MusicTrack[];
  index: number;
  playing: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  error: string;

  playList(tracks: MusicTrack[], start?: number, opts?: { shuffle?: boolean }): void;
  /** キューに追加（next=true なら今の曲の次に） */
  enqueue(tracks: MusicTrack[], next?: boolean): void;
  removeAt(i: number): void;
  jump(i: number): void;
  toggle(): void;
  play(): void;
  pause(): void;
  next(auto?: boolean): void;
  prev(): void;
  seek(sec: number): void;
  setShuffle(on: boolean): void;
  cycleRepeat(): void;
  setVolume(v: number): void;
  /** 前回の状態に戻す（一時停止のまま） */
  restore(tracks: MusicTrack[], index: number, position: number): void;
}

function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let audio: HTMLAudioElement | null = null;
let loadedId = '';
let errorStreak = 0;

function el(): HTMLAudioElement {
  if (audio) return audio;
  audio = document.createElement('audio');
  audio.preload = 'auto';
  audio.addEventListener('timeupdate', () => usePlayer.setState({ position: audio!.currentTime }));
  audio.addEventListener('durationchange', () => usePlayer.setState({ duration: Number.isFinite(audio!.duration) ? audio!.duration : 0 }));
  audio.addEventListener('play', () => usePlayer.setState({ playing: true }));
  audio.addEventListener('pause', () => usePlayer.setState({ playing: false }));
  audio.addEventListener('playing', () => {
    errorStreak = 0;
    usePlayer.setState({ error: '' });
  });
  audio.addEventListener('ended', () => {
    countPlay(true);
    usePlayer.getState().next(true);
  });
  audio.addEventListener('error', () => {
    const t = current();
    usePlayer.setState({ error: t ? `「${t.title}」を再生できません` : '再生できません', playing: false });
    // 再生できない曲（対応していない形式など）は飛ばす。続けて失敗するときは止める
    if (++errorStreak < 5) window.setTimeout(() => usePlayer.getState().next(true), 800);
  });
  return audio;
}

const current = () => {
  const s = usePlayer.getState();
  return s.queue[s.index] ?? null;
};

function load(t: MusicTrack | null, autoplay: boolean, at = 0) {
  const a = el();
  if (!t) {
    a.pause();
    a.removeAttribute('src');
    loadedId = '';
    return;
  }
  if (loadedId !== t.id) {
    loadedId = t.id;
    playCounted = false;
    a.src = streamUrl(t);
    usePlayer.setState({ position: at, duration: t.duration ?? 0 });
    if (at) {
      const seekOnce = () => {
        a.currentTime = at;
        a.removeEventListener('loadedmetadata', seekOnce);
      };
      a.addEventListener('loadedmetadata', seekOnce);
    }
  }
  updateMediaSession(t);
  if (autoplay) void a.play().catch(() => usePlayer.setState({ playing: false }));
}

// ---------------------------------------------------------------- 再生回数（よく聴く・最近聴いた）

let playCounted = false;

/** 30秒以上聴いたか、最後まで聴いたら1回と数える（家族で共有） */
function countPlay(ended = false) {
  const t = current();
  if (!t || playCounted) return;
  if (!ended && (audio?.currentTime ?? 0) < 30) return;
  playCounted = true;
  updateShared<Record<string, number>>('music.plays', {}, (cur) => {
    const next = { ...cur, [t.id]: (cur[t.id] ?? 0) + 1 };
    const keys = Object.keys(next);
    // 大きくなりすぎないよう、回数の少ないものから減らす
    if (keys.length > 1500) for (const k of keys.sort((x, y) => next[x] - next[y]).slice(0, keys.length - 1500)) delete next[k];
    return next;
  });
  updateShared<string[]>('music.recent', [], (cur) => [t.albumKey, ...cur.filter((k) => k !== t.albumKey)].slice(0, 30));
}

// ---------------------------------------------------------------- 状態の保存（端末ごと）

const LS_KEY = 'homeinfo.music.player';

function persist() {
  const s = usePlayer.getState();
  try {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ ids: s.queue.slice(0, 2000).map((t) => t.id), index: s.index, position: Math.floor(s.position), shuffle: s.shuffle, repeat: s.repeat, volume: s.volume }),
    );
  } catch {
    /* 保存できない環境では何もしない */
  }
}

export function savedPlayer(): { ids: string[]; index: number; position: number; shuffle: boolean; repeat: RepeatMode; volume: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null');
    return v && Array.isArray(v.ids) ? v : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- ストア

const saved = typeof window !== 'undefined' ? savedPlayer() : null;

export const usePlayer = create<PlayerState>((set, get) => ({
  queue: [],
  original: [],
  index: 0,
  playing: false,
  position: 0,
  duration: 0,
  shuffle: saved?.shuffle ?? false,
  repeat: saved?.repeat ?? 'off',
  volume: saved?.volume ?? 1,
  error: '',

  playList(tracks, start = 0, opts) {
    if (!tracks.length) return;
    const shuffle = opts?.shuffle ?? get().shuffle;
    const first = tracks[Math.min(Math.max(0, start), tracks.length - 1)];
    const queue = shuffle ? [first, ...shuffled(tracks.filter((t) => t !== first))] : tracks;
    set({ queue, original: tracks, index: shuffle ? 0 : tracks.indexOf(first), shuffle });
    errorStreak = 0;
    load(first, true);
    persist();
  },

  enqueue(tracks, next = false) {
    if (!tracks.length) return;
    const s = get();
    if (!s.queue.length) return get().playList(tracks, 0);
    const at = next ? s.index + 1 : s.queue.length;
    const queue = [...s.queue.slice(0, at), ...tracks, ...s.queue.slice(at)];
    set({ queue, original: [...s.original, ...tracks] });
    persist();
  },

  removeAt(i) {
    const s = get();
    if (i < 0 || i >= s.queue.length) return;
    const removed = s.queue[i];
    const queue = s.queue.filter((_, k) => k !== i);
    const original = s.original.filter((t) => t !== removed);
    if (i === s.index) {
      const index = Math.min(i, queue.length - 1);
      set({ queue, original, index: Math.max(0, index) });
      load(queue[index] ?? null, s.playing);
    } else set({ queue, original, index: i < s.index ? s.index - 1 : s.index });
    persist();
  },

  jump(i) {
    const s = get();
    if (!s.queue[i]) return;
    countPlay();
    set({ index: i });
    load(s.queue[i], true);
    persist();
  },

  toggle() {
    if (get().playing) get().pause();
    else get().play();
  },

  play() {
    const t = current();
    if (!t) return;
    load(t, true);
  },

  pause() {
    el().pause();
    countPlay();
    persist();
  },

  next(auto = false) {
    const s = get();
    if (!s.queue.length) return;
    countPlay();
    if (auto && s.repeat === 'one') {
      el().currentTime = 0;
      playCounted = false;
      void el().play().catch(() => {});
      return;
    }
    let i = s.index + 1;
    if (i >= s.queue.length) {
      if (s.repeat === 'off' && auto) {
        // 最後まで再生したら止めて先頭に戻す
        set({ index: 0, playing: false });
        load(s.queue[0], false);
        persist();
        return;
      }
      i = 0;
    }
    set({ index: i });
    load(s.queue[i], true);
    persist();
  },

  prev() {
    const s = get();
    if (!s.queue.length) return;
    // 3秒以上再生していたら曲の頭に戻る（一般的な音楽アプリと同じ）
    if (el().currentTime > 3) {
      el().currentTime = 0;
      return;
    }
    const i = s.index > 0 ? s.index - 1 : s.repeat === 'all' ? s.queue.length - 1 : 0;
    set({ index: i });
    load(s.queue[i], true);
    persist();
  },

  seek(sec) {
    const a = el();
    if (!Number.isFinite(sec)) return;
    a.currentTime = Math.max(0, Math.min(sec, a.duration || sec));
    set({ position: a.currentTime });
  },

  setShuffle(on) {
    const s = get();
    const cur = s.queue[s.index];
    if (!cur) return set({ shuffle: on });
    if (on) set({ shuffle: true, queue: [cur, ...shuffled(s.queue.filter((t) => t !== cur))], index: 0 });
    else {
      const base = s.original.length ? s.original : s.queue;
      set({ shuffle: false, queue: base, index: Math.max(0, base.indexOf(cur)) });
    }
    persist();
  },

  cycleRepeat() {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    set({ repeat: order[(order.indexOf(get().repeat) + 1) % order.length] });
    persist();
  },

  setVolume(v) {
    const vol = Math.max(0, Math.min(1, v));
    el().volume = vol;
    set({ volume: vol });
    persist();
  },

  restore(tracks, index, position) {
    if (!tracks.length || get().queue.length) return;
    const i = Math.min(Math.max(0, index), tracks.length - 1);
    set({ queue: tracks, original: tracks, index: i, position });
    load(tracks[i], false, position);
    el().volume = get().volume;
  },
}));

// ---------------------------------------------------------------- iPad のロック画面・コントロールセンター

function updateMediaSession(t: MusicTrack) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist || t.albumArtist,
      album: t.album,
      artwork: t.cover ? [{ src: new URL(coverUrl(t.cover, 512), location.href).href, sizes: '512x512', type: 'image/webp' }] : [],
    });
  } catch {
    /* 対応していない環境 */
  }
}

let sessionReady = false;
export function setupMediaSession() {
  if (sessionReady || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  sessionReady = true;
  const ms = navigator.mediaSession;
  const p = () => usePlayer.getState();
  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => p().play()],
    ['pause', () => p().pause()],
    ['previoustrack', () => p().prev()],
    ['nexttrack', () => p().next()],
    ['seekto', (d) => d.seekTime != null && p().seek(d.seekTime)],
  ];
  for (const [action, fn] of handlers) {
    try {
      ms.setActionHandler(action, fn);
    } catch {
      /* 対応していない操作 */
    }
  }
}

/** 再生位置を時々保存（再読み込みしても続きから再生できるように） */
if (typeof window !== 'undefined') {
  window.setInterval(() => usePlayer.getState().playing && persist(), 5000);
  window.addEventListener('pagehide', persist);
}
