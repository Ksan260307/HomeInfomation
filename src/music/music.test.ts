// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MusicTrack } from '../../shared/types';
import { formatDuration, groupAlbums, groupArtists, groupFolders, matchesTrack, sortAlbums, sortTracks } from './library';
import { usePlayer } from './player';

const tr = (id: string, p: Partial<MusicTrack> = {}): MusicTrack => ({
  id,
  folderId: 'f',
  rel: `${p.album ?? 'x'}/${id}.mp3`,
  title: id,
  artist: 'A',
  albumArtist: '',
  album: 'Alb',
  albumKey: p.album ?? 'Alb',
  track: null,
  disc: null,
  year: null,
  genre: '',
  duration: 100,
  dir: p.album ?? 'x',
  addedAt: 0,
  size: 1,
  ...p,
});

describe('music library helpers', () => {
  const tracks = [
    tr('t3', { title: 'さくら', track: 2, album: 'Spring', albumKey: 'k1', year: 2020, addedAt: 3, cover: 'c1.jpg' }),
    tr('t1', { title: 'あさ', track: 1, album: 'Spring', albumKey: 'k1', year: 2020, addedAt: 1 }),
    tr('t2', { title: 'Winter Song', artist: 'B', track: 1, disc: 2, album: 'Winter', albumKey: 'k2', year: 2024, addedAt: 2 }),
    tr('t4', { title: 'ナツ', artist: 'B', track: 1, disc: 1, album: 'Winter', albumKey: 'k2', year: 2024, addedAt: 9 }),
  ];

  it('groups albums in disc/track order with a cover and newest date', () => {
    const albums = groupAlbums(tracks);
    const spring = albums.find((a) => a.key === 'k1')!;
    expect(spring.tracks.map((t) => t.id)).toEqual(['t1', 't3']);
    expect(spring.cover).toBe('c1.jpg');
    const winter = albums.find((a) => a.key === 'k2')!;
    expect(winter.tracks.map((t) => t.id)).toEqual(['t4', 't2']);
    expect(winter.addedAt).toBe(9);
    expect(sortAlbums(albums, 'year').map((a) => a.key)).toEqual(['k2', 'k1']);
    expect(sortAlbums(albums, 'added').map((a) => a.key)).toEqual(['k2', 'k1']);
    expect(sortAlbums(albums, 'plays', { t1: 5 }).map((a) => a.key)).toEqual(['k1', 'k2']);
    expect(groupArtists(albums).map((a) => [a.name, a.tracks.length])).toEqual([
      ['A', 2],
      ['B', 2],
    ]);
    expect(groupFolders(tracks, { f: 'Music' }).map((g) => g.path)).toEqual(['Music / Spring', 'Music / Winter']);
  });

  it('sorts and searches songs (kana / width / case insensitive)', () => {
    expect(sortTracks(tracks, 'title').map((t) => t.title)).toEqual(['Winter Song', 'あさ', 'さくら', 'ナツ']);
    expect(sortTracks(tracks, 'plays', { t2: 3, t3: 1 }).map((t) => t.id).slice(0, 2)).toEqual(['t2', 't3']);
    expect(matchesTrack(tracks[3], 'なつ')).toBe(true);
    expect(matchesTrack(tracks[2], 'ｗｉｎｔｅｒ b')).toBe(true);
    expect(matchesTrack(tracks[2], 'summer')).toBe(false);
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('–:––');
  });
});

describe('player queue', () => {
  beforeAll(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });
  afterEach(() => usePlayer.setState({ queue: [], original: [], index: 0, shuffle: false, repeat: 'off' }));

  const list = ['a', 'b', 'c', 'd', 'e'].map((id) => tr(id));

  it('plays from a position and moves next / previous with repeat modes', () => {
    const p = usePlayer.getState();
    p.playList(list, 2, { shuffle: false });
    expect(usePlayer.getState().queue[usePlayer.getState().index].id).toBe('c');
    usePlayer.getState().next();
    usePlayer.getState().next();
    expect(usePlayer.getState().index).toBe(4);
    usePlayer.getState().next(true); // 最後まで再生（リピートなし）→ 先頭に戻って止まる
    expect(usePlayer.getState().index).toBe(0);
    usePlayer.getState().cycleRepeat(); // すべて
    usePlayer.getState().prev();
    expect(usePlayer.getState().index).toBe(4);
    usePlayer.getState().cycleRepeat(); // 1曲
    usePlayer.getState().next(true);
    expect(usePlayer.getState().index).toBe(4);
  });

  it('shuffles keeping the current song first and restores the order', () => {
    usePlayer.getState().playList(list, 1, { shuffle: false });
    usePlayer.getState().setShuffle(true);
    const s = usePlayer.getState();
    expect(s.queue[0].id).toBe('b');
    expect(new Set(s.queue.map((t) => t.id))).toEqual(new Set(['a', 'b', 'c', 'd', 'e']));
    usePlayer.getState().setShuffle(false);
    expect(usePlayer.getState().queue.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(usePlayer.getState().index).toBe(1);
  });

  it('adds songs next or at the end and removes them', () => {
    usePlayer.getState().playList(list.slice(0, 2), 0, { shuffle: false });
    usePlayer.getState().enqueue([tr('x')], true);
    usePlayer.getState().enqueue([tr('y')]);
    expect(usePlayer.getState().queue.map((t) => t.id)).toEqual(['a', 'x', 'b', 'y']);
    usePlayer.getState().removeAt(1);
    expect(usePlayer.getState().queue.map((t) => t.id)).toEqual(['a', 'b', 'y']);
    usePlayer.getState().jump(2);
    usePlayer.getState().removeAt(0);
    expect(usePlayer.getState().queue[usePlayer.getState().index].id).toBe('y');
  });
});
