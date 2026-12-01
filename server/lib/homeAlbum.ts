/**
 * ホームアルバム（HomeAlbumServer）との連携。
 * 同じ PC で動いているホームアルバムの既存 API（/api/albums・/api/gallery・/api/preview）を使い、
 * 写真の一覧と画像をこのサーバー経由で iPad に渡す（iPad は Home Information だけにつなげばよい）。
 */

export interface HomeAlbumGallery {
  albums: Record<string, string>;
  items: { album: string; path: string; type: string; mtime: number; size: number }[];
}

export interface PhotoEntry {
  name: string;
  url: string;
}

/** 既定のアドレス（同じ PC のホームアルバム） */
export const DEFAULT_HOME_ALBUM_URL = 'http://127.0.0.1:8080';

/** 設定のアドレスを正規化する（末尾の / を除く）。http(s) 以外は既定値 */
export function homeAlbumBase(url: string | undefined): string {
  const v = (url ?? '').trim().replace(/\/+$/, '');
  try {
    const u = new URL(v);
    if (u.protocol === 'http:' || u.protocol === 'https:') return `${u.protocol}//${u.host}`;
  } catch {
    /* 下で既定値 */
  }
  return DEFAULT_HOME_ALBUM_URL;
}

/** アルバムの指定（名前の一部か ID をカンマ区切り。空ならすべて）に合うアルバム ID */
export function matchAlbums(albums: Record<string, string>, filter: string): Set<string> {
  const words = filter
    .split(/[,、，]/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  const ids = Object.keys(albums);
  if (!words.length) return new Set(ids);
  return new Set(ids.filter((id) => words.some((w) => id.toLowerCase() === w || albums[id].toLowerCase().includes(w))));
}

/** 再現できる乱数（同じ日なら同じ並び） */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * スライドショー用の写真一覧を作る。写真が多いときは limit 枚を選ぶ（seed が同じなら同じ選び方）。
 * 画像は /api/homealbum/image 経由で、画面に合わせて縮小したものを渡す。
 */
export function buildPhotoList(gallery: HomeAlbumGallery, filter: string, seed: number, limit = 2000): { files: PhotoEntry[]; total: number; albums: string[] } {
  const wanted = matchAlbums(gallery.albums ?? {}, filter);
  let items = (gallery.items ?? []).filter((it) => it.type === 'image' && wanted.has(it.album));
  const total = items.length;
  if (items.length > limit) {
    const r = rng(seed);
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    items = copy.slice(0, limit);
  }
  return {
    total,
    albums: [...wanted].map((id) => gallery.albums[id]).filter(Boolean),
    files: items.map((it) => ({
      name: `${gallery.albums[it.album] ?? ''}/${it.path}`,
      url: `/api/homealbum/image?album=${encodeURIComponent(it.album)}&path=${encodeURIComponent(it.path)}&v=${it.mtime}-${it.size}`,
    })),
  };
}
