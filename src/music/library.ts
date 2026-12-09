import type { MusicTrack } from '../../shared/types';

/** 音楽ライブラリの集計・並べ替え・検索（画面から使う純粋な関数） */

export interface Album {
  key: string;
  title: string;
  artist: string;
  year: number | null;
  cover?: string;
  tracks: MusicTrack[];
  /** いちばん新しく追加された曲の日時 */
  addedAt: number;
  duration: number;
}

export interface Artist {
  name: string;
  albums: Album[];
  tracks: MusicTrack[];
  cover?: string;
}

export interface FolderGroup {
  key: string;
  name: string;
  path: string;
  tracks: MusicTrack[];
  cover?: string;
}

const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
export const compareText = (a: string, b: string) => collator.compare(a, b);

/** アーティストでまとめるとき（アルバムアーティスト優先） */
export const artistOf = (t: MusicTrack) => t.albumArtist || t.artist || '不明なアーティスト';
/** 曲ごとに表示するとき（その曲のアーティスト優先） */
export const trackArtist = (t: MusicTrack) => t.artist || t.albumArtist || '不明なアーティスト';

/** アルバム内の曲順（ディスク → トラック番号 → ファイル名） */
export function sortAlbumTracks(tracks: MusicTrack[]): MusicTrack[] {
  return [...tracks].sort((a, b) => (a.disc ?? 1) - (b.disc ?? 1) || (a.track ?? 9999) - (b.track ?? 9999) || compareText(a.rel, b.rel));
}

export function groupAlbums(tracks: MusicTrack[]): Album[] {
  const map = new Map<string, MusicTrack[]>();
  for (const t of tracks) {
    const list = map.get(t.albumKey);
    if (list) list.push(t);
    else map.set(t.albumKey, [t]);
  }
  return [...map.entries()].map(([key, list]) => {
    const sorted = sortAlbumTracks(list);
    const first = sorted[0];
    const artists = new Set(sorted.map((t) => t.albumArtist || t.artist).filter(Boolean));
    return {
      key,
      title: first.album || first.dir || 'アルバム名なし',
      artist: first.albumArtist || (artists.size > 1 ? 'さまざまなアーティスト' : first.artist) || '不明なアーティスト',
      year: sorted.find((t) => t.year)?.year ?? null,
      cover: sorted.find((t) => t.cover)?.cover,
      tracks: sorted,
      addedAt: Math.max(...sorted.map((t) => t.addedAt)),
      duration: sorted.reduce((s, t) => s + (t.duration ?? 0), 0),
    };
  });
}

export function groupArtists(albums: Album[]): Artist[] {
  const map = new Map<string, Artist>();
  for (const a of albums) {
    // アルバムアーティストに加えて、曲ごとのアーティスト（サントラの作曲者など）でも探せるようにする
    const namesOf = (t: MusicTrack) => new Set([artistOf(t), t.artist].filter(Boolean));
    const names = new Set(a.tracks.flatMap((t) => [...namesOf(t)]));
    for (const name of names) {
      let ar = map.get(name);
      if (!ar) map.set(name, (ar = { name, albums: [], tracks: [] }));
      ar.albums.push(a);
      ar.tracks.push(...a.tracks.filter((t) => namesOf(t).has(name)));
      ar.cover ??= a.cover;
    }
  }
  return [...map.values()].sort((x, y) => compareText(x.name, y.name));
}

/** 曲が入っているフォルダごと（登録フォルダからの相対パス） */
export function groupFolders(tracks: MusicTrack[], folderNames: Record<string, string>): FolderGroup[] {
  const map = new Map<string, FolderGroup>();
  for (const t of tracks) {
    const dir = t.rel.includes('/') ? t.rel.slice(0, t.rel.lastIndexOf('/')) : '';
    const key = `${t.folderId}/${dir}`;
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, name: dir ? dir.split('/').pop()! : folderNames[t.folderId] || '音楽', path: [folderNames[t.folderId], dir].filter(Boolean).join(' / '), tracks: [] }));
    g.tracks.push(t);
    g.cover ??= t.cover;
  }
  return [...map.values()].map((g) => ({ ...g, tracks: [...g.tracks].sort((a, b) => compareText(a.rel, b.rel)) })).sort((a, b) => compareText(a.path, b.path));
}

export type AlbumSort = 'title' | 'artist' | 'year' | 'added' | 'plays';
export type TrackSort = 'title' | 'artist' | 'album' | 'added' | 'plays' | 'duration';

export function sortAlbums(albums: Album[], by: AlbumSort, plays: Record<string, number> = {}): Album[] {
  const count = (a: Album) => a.tracks.reduce((s, t) => s + (plays[t.id] ?? 0), 0);
  const list = [...albums];
  switch (by) {
    case 'artist':
      return list.sort((a, b) => compareText(a.artist, b.artist) || (a.year ?? 0) - (b.year ?? 0) || compareText(a.title, b.title));
    case 'year':
      return list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || compareText(a.title, b.title));
    case 'added':
      return list.sort((a, b) => b.addedAt - a.addedAt);
    case 'plays':
      return list.sort((a, b) => count(b) - count(a) || compareText(a.title, b.title));
    default:
      return list.sort((a, b) => compareText(a.title, b.title));
  }
}

export function sortTracks(tracks: MusicTrack[], by: TrackSort, plays: Record<string, number> = {}): MusicTrack[] {
  const list = [...tracks];
  switch (by) {
    case 'artist':
      return list.sort((a, b) => compareText(artistOf(a), artistOf(b)) || compareText(a.album, b.album) || (a.track ?? 0) - (b.track ?? 0));
    case 'album':
      return list.sort((a, b) => compareText(a.album, b.album) || (a.disc ?? 1) - (b.disc ?? 1) || (a.track ?? 0) - (b.track ?? 0));
    case 'added':
      return list.sort((a, b) => b.addedAt - a.addedAt);
    case 'plays':
      return list.sort((a, b) => (plays[b.id] ?? 0) - (plays[a.id] ?? 0) || compareText(a.title, b.title));
    case 'duration':
      return list.sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0));
    default:
      return list.sort((a, b) => compareText(a.title, b.title));
  }
}

/** ひらがな・カタカナ、全角・半角、大文字・小文字の違いを無視して探す */
export function normalizeForSearch(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, ' ');
}

export function matchesTrack(t: MusicTrack, q: string): boolean {
  if (!q) return true;
  const hay = normalizeForSearch(`${t.title} ${t.artist} ${t.albumArtist} ${t.album} ${t.genre} ${t.rel}`);
  return normalizeForSearch(q)
    .split(' ')
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

export function formatDuration(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec)) return '–:––';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export function formatTotal(sec: number): string {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : `${m}分`;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
}
