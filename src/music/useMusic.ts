import { useEffect, useMemo } from 'react';
import type { MusicLibrary, MusicTrack } from '../../shared/types';
import { useRemote } from '../hooks/useRemote';
import { updateShared, useShared } from '../hooks/useShared';
import { groupAlbums, type Playlist } from './library';
import { savedPlayer, usePlayer } from './player';

/** 家族で共有する音楽のデータ（お気に入り・プレイリスト・再生回数） */
export const MUSIC_KEYS = {
  favTracks: 'music.favTracks',
  favAlbums: 'music.favAlbums',
  plays: 'music.plays',
  recent: 'music.recent',
  playlists: 'music.playlists',
  playlist: (id: string) => `music.pl.${id}`,
} as const;

export function useMusic() {
  const remote = useRemote<MusicLibrary>('/music/library', 10 * 60_000);
  const lib = remote.data;
  const scanning = !!lib?.scanning;
  const { reload } = remote;

  // 読み込み中は進み具合を表示するため、こまめに取り直す
  useEffect(() => {
    if (!scanning) return;
    const t = window.setInterval(reload, 2000);
    return () => window.clearInterval(t);
  }, [scanning, reload]);

  const tracks = useMemo(() => lib?.tracks ?? [], [lib]);
  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const albums = useMemo(() => groupAlbums(tracks), [tracks]);
  const albumByKey = useMemo(() => new Map(albums.map((a) => [a.key, a])), [albums]);
  const folderNames = useMemo(() => Object.fromEntries((lib?.folders ?? []).map((f) => [f.id, f.name])), [lib]);

  const [favTracks, setFavTracks] = useShared<string[]>(MUSIC_KEYS.favTracks, []);
  const [favAlbums, setFavAlbums] = useShared<string[]>(MUSIC_KEYS.favAlbums, []);
  const [plays] = useShared<Record<string, number>>(MUSIC_KEYS.plays, {});
  const [recent] = useShared<string[]>(MUSIC_KEYS.recent, []);
  const [playlists, setPlaylists] = useShared<Omit<Playlist, 'trackIds'>[]>(MUSIC_KEYS.playlists, []);

  // 前回聴いていたキューを（一時停止のまま）戻す
  useEffect(() => {
    if (!tracks.length || usePlayer.getState().queue.length) return;
    const s = savedPlayer();
    if (!s?.ids.length) return;
    const list = s.ids.map((id) => byId.get(id)).filter((t): t is MusicTrack => !!t);
    if (list.length) usePlayer.getState().restore(list, s.index, s.position);
  }, [tracks, byId]);

  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [id, ...list].slice(0, 3000));

  return {
    lib,
    error: remote.error,
    loading: remote.loading,
    reload,
    tracks,
    byId,
    albums,
    albumByKey,
    folderNames,
    favTracks,
    favAlbums,
    plays,
    recent,
    playlists,
    isFavTrack: (id: string) => favTracks.includes(id),
    isFavAlbum: (key: string) => favAlbums.includes(key),
    toggleFavTrack: (id: string) => setFavTracks((cur) => toggleIn(cur, id)),
    toggleFavAlbum: (key: string) => setFavAlbums((cur) => toggleIn(cur, key)),
    createPlaylist: (name: string, trackIds: string[] = []) => {
      const id = Math.random().toString(36).slice(2, 10);
      setPlaylists((cur) => [...cur, { id, name: name.trim().slice(0, 40) || '新しいプレイリスト' }].slice(0, 100));
      if (trackIds.length) updateShared<string[]>(MUSIC_KEYS.playlist(id), [], trackIds.slice(0, 2000));
      return id;
    },
    renamePlaylist: (id: string, name: string) => setPlaylists((cur) => cur.map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 40) || p.name } : p))),
    deletePlaylist: (id: string) => {
      setPlaylists((cur) => cur.filter((p) => p.id !== id));
      updateShared<string[] | null>(MUSIC_KEYS.playlist(id), null, null);
    },
    addToPlaylist: (id: string, trackIds: string[]) =>
      updateShared<string[]>(MUSIC_KEYS.playlist(id), [], (cur) => [...cur, ...trackIds.filter((t) => !cur.includes(t))].slice(0, 2000)),
    removeFromPlaylist: (id: string, index: number) => updateShared<string[]>(MUSIC_KEYS.playlist(id), [], (cur) => cur.filter((_, i) => i !== index)),
  };
}

export type MusicApi = ReturnType<typeof useMusic>;

/** プレイリストの曲 ID（家族で共有） */
export function usePlaylistTracks(id: string) {
  return useShared<string[]>(MUSIC_KEYS.playlist(id), []);
}
