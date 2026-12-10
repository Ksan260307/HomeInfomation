import { useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MusicTrack } from '../../shared/types';
import { Icon } from '../components/icons';
import { unlockAudio } from '../lib/sound';
import {
  formatDuration,
  formatTotal,
  groupArtists,
  groupFolders,
  matchesTrack,
  normalizeForSearch,
  sortAlbums,
  sortTracks,
  trackArtist,
  type Album,
  type AlbumSort,
  type TrackSort,
} from './library';
import { Jacket } from './NowPlaying';
import { setupMediaSession, usePlayer } from './player';
import { usePlaylistTracks, type MusicApi } from './useMusic';

export type MusicTab = 'albums' | 'artists' | 'songs' | 'folders' | 'favorites' | 'recent' | 'playlists';
type Detail = { kind: 'album'; key: string } | { kind: 'artist'; name: string } | { kind: 'folder'; key: string } | { kind: 'playlist'; id: string };
type GridSize = 's' | 'm' | 'l';

export const MUSIC_TABS: { id: MusicTab; label: string }[] = [
  { id: 'albums', label: 'アルバム' },
  { id: 'artists', label: 'アーティスト' },
  { id: 'songs', label: '曲' },
  { id: 'favorites', label: 'お気に入り' },
  { id: 'recent', label: '最近・よく聴く' },
  { id: 'playlists', label: 'プレイリスト' },
  { id: 'folders', label: 'フォルダ' },
];

interface Prefs {
  tab: MusicTab;
  albumSort: AlbumSort;
  trackSort: TrackSort;
  mode: 'grid' | 'list';
  size: GridSize;
}

const PREFS_KEY = 'homeinfo.music.ui';
function loadPrefs(initialTab?: MusicTab): Prefs {
  let p: Partial<Prefs> = {};
  try {
    p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
  } catch {
    /* 既定値 */
  }
  return { tab: initialTab ?? p.tab ?? 'albums', albumSort: p.albumSort ?? 'title', trackSort: p.trackSort ?? 'title', mode: p.mode ?? 'grid', size: p.size ?? 'm' };
}

const startPlayback = (tracks: MusicTrack[], start = 0, shuffle?: boolean) => {
  unlockAudio();
  setupMediaSession();
  usePlayer.getState().playList(tracks, start, shuffle === undefined ? undefined : { shuffle });
};

const STEP = 240;

// ---------------------------------------------------------------------------
// 操作メニュー（次に再生・キューに追加・お気に入り・プレイリスト）
// ---------------------------------------------------------------------------

function ActionMenu({ title, tracks, music, onClose, onOpenAlbum }: { title: string; tracks: MusicTrack[]; music: MusicApi; onClose(): void; onOpenAlbum?: () => void }) {
  const [toPlaylist, setToPlaylist] = useState(false);
  const [name, setName] = useState('');
  const single = tracks.length === 1 ? tracks[0] : null;
  const done = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    music.createPlaylist(name, tracks.map((t) => t.id));
    onClose();
  };
  return createPortal(
    <div className="mu-menu-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mu-menu" role="dialog" aria-label={title}>
        <div className="mu-menu-title">{title}</div>
        {!toPlaylist ? (
          <>
            <button type="button" className="mu-menu-item" onClick={done(() => usePlayer.getState().enqueue(tracks, true))}>
              <Icon name="skipForward" size={18} /> 次に再生
            </button>
            <button type="button" className="mu-menu-item" onClick={done(() => usePlayer.getState().enqueue(tracks))}>
              <Icon name="plusList" size={18} /> 再生キューの最後に追加
            </button>
            {single && (
              <button type="button" className="mu-menu-item" onClick={done(() => music.toggleFavTrack(single.id))}>
                <Icon name="heart" size={18} /> {music.isFavTrack(single.id) ? 'お気に入りから外す' : 'お気に入りに追加'}
              </button>
            )}
            <button type="button" className="mu-menu-item" onClick={() => setToPlaylist(true)}>
              <Icon name="list" size={18} /> プレイリストに追加…
            </button>
            {onOpenAlbum && (
              <button type="button" className="mu-menu-item" onClick={done(onOpenAlbum)}>
                <Icon name="music" size={18} /> アルバムを開く
              </button>
            )}
          </>
        ) : (
          <>
            {music.playlists.map((p) => (
              <button key={p.id} type="button" className="mu-menu-item" onClick={done(() => music.addToPlaylist(p.id, tracks.map((t) => t.id)))}>
                <Icon name="list" size={18} /> {p.name}
              </button>
            ))}
            <form className="mu-menu-form" onSubmit={create}>
              <input className="input" autoFocus value={name} placeholder="新しいプレイリストの名前" onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="mu-btn is-primary" disabled={!name.trim()}>
                作る
              </button>
            </form>
          </>
        )}
        <button type="button" className="mu-menu-item is-cancel" onClick={onClose}>
          キャンセル
        </button>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// 曲の一覧
// ---------------------------------------------------------------------------

function TrackList({
  tracks,
  music,
  numbers = false,
  showJacket = true,
  onRemove,
  onOpenAlbum,
}: {
  tracks: MusicTrack[];
  music: MusicApi;
  numbers?: boolean;
  showJacket?: boolean;
  onRemove?: (index: number) => void;
  onOpenAlbum?: (key: string) => void;
}) {
  const [limit, setLimit] = useState(STEP);
  const [menu, setMenu] = useState<MusicTrack | null>(null);
  const currentId = usePlayer((s) => s.queue[s.index]?.id);
  const playing = usePlayer((s) => s.playing);
  if (!tracks.length) return <div className="mu-empty">曲がありません</div>;
  const multiDisc = numbers && new Set(tracks.map((t) => t.disc ?? 1)).size > 1;
  return (
    <>
      <ol className="mu-list">
        {tracks.slice(0, limit).map((t, i) => {
          const fav = music.isFavTrack(t.id);
          const isCur = t.id === currentId;
          return (
            <li key={`${t.id}-${i}`} className={`mu-row ${isCur ? 'is-current' : ''}`}>
              <button type="button" className="mu-row-main" onClick={() => startPlayback(tracks, i)}>
                {numbers ? (
                  <span className="mu-row-num">{isCur ? (playing ? '♪' : '❚❚') : `${multiDisc ? `${t.disc ?? 1}-` : ''}${t.track ?? i + 1}`}</span>
                ) : (
                  showJacket && <Jacket cover={t.cover} title={t.album || t.title} className="mu-row-jacket" px={128} />
                )}
                <span className="mu-row-text">
                  <span className="mu-row-title">{t.title}</span>
                  <span className="mu-row-sub">{numbers ? trackArtist(t) : [trackArtist(t), t.album].filter(Boolean).join(' — ')}</span>
                </span>
                <span className="mu-row-time">{formatDuration(t.duration)}</span>
              </button>
              <button type="button" className={`mu-icon-btn ${fav ? 'is-fav' : ''}`} aria-label={fav ? 'お気に入りから外す' : 'お気に入りに追加'} aria-pressed={fav} onClick={() => music.toggleFavTrack(t.id)}>
                <Icon name="heart" size={17} fill={fav ? 'currentColor' : 'none'} />
              </button>
              {onRemove ? (
                <button type="button" className="mu-icon-btn" aria-label={`${t.title}を外す`} onClick={() => onRemove(i)}>
                  <Icon name="x" size={16} />
                </button>
              ) : (
                <button type="button" className="mu-icon-btn" aria-label={`${t.title}のメニュー`} onClick={() => setMenu(t)}>
                  <Icon name="more" size={18} />
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {tracks.length > limit && (
        <button type="button" className="mu-more" onClick={() => setLimit((l) => l + STEP)}>
          さらに表示（残り {tracks.length - limit}曲）
        </button>
      )}
      {menu && <ActionMenu title={menu.title} tracks={[menu]} music={music} onClose={() => setMenu(null)} onOpenAlbum={onOpenAlbum ? () => onOpenAlbum(menu.albumKey) : undefined} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// アルバムの並び（ジャケット / リスト）
// ---------------------------------------------------------------------------

function AlbumGrid({ albums, mode, size, onOpen, music }: { albums: Album[]; mode: 'grid' | 'list'; size: GridSize; onOpen(key: string): void; music: MusicApi }) {
  const [limit, setLimit] = useState(STEP);
  if (!albums.length) return <div className="mu-empty">アルバムがありません</div>;
  const min = size === 's' ? 96 : size === 'l' ? 210 : 140;
  return (
    <>
      {mode === 'grid' ? (
        <div className="mu-grid" style={{ '--min': `${min}px` } as CSSProperties}>
          {albums.slice(0, limit).map((a) => (
            <div key={a.key} className="mu-card">
              <button type="button" className="mu-card-main" onClick={() => onOpen(a.key)} aria-label={`${a.title}（${a.artist}）`}>
                <Jacket cover={a.cover} title={a.title} className="mu-card-jacket" px={size === 's' ? 256 : size === 'l' ? 512 : 384} />
                {size !== 's' && (
                  <span className="mu-card-text">
                    <span className="mu-card-title">{a.title}</span>
                    <span className="mu-card-sub">{a.artist}</span>
                  </span>
                )}
              </button>
              <button type="button" className="mu-card-play" aria-label={`${a.title}を再生`} onClick={() => startPlayback(a.tracks)}>
                <Icon name="play" size={size === 's' ? 14 : 18} fill="currentColor" />
              </button>
              {music.isFavAlbum(a.key) && <span className="mu-card-fav" aria-label="お気に入り">♥</span>}
            </div>
          ))}
        </div>
      ) : (
        <ol className="mu-list">
          {albums.slice(0, limit).map((a) => (
            <li key={a.key} className="mu-row">
              <button type="button" className="mu-row-main" onClick={() => onOpen(a.key)}>
                <Jacket cover={a.cover} title={a.title} className="mu-row-jacket" px={128} />
                <span className="mu-row-text">
                  <span className="mu-row-title">
                    {music.isFavAlbum(a.key) && <span className="mu-fav-mark">♥ </span>}
                    {a.title}
                  </span>
                  <span className="mu-row-sub">
                    {a.artist}
                    {a.year ? ` ・ ${a.year}` : ''} ・ {a.tracks.length}曲
                  </span>
                </span>
              </button>
              <button type="button" className="mu-icon-btn" aria-label={`${a.title}を再生`} onClick={() => startPlayback(a.tracks)}>
                <Icon name="play" size={16} fill="currentColor" />
              </button>
            </li>
          ))}
        </ol>
      )}
      {albums.length > limit && (
        <button type="button" className="mu-more" onClick={() => setLimit((l) => l + STEP)}>
          さらに表示（残り {albums.length - limit}枚）
        </button>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// 詳細（アルバム・アーティスト・フォルダ・プレイリスト）
// ---------------------------------------------------------------------------

function PlayButtons({ tracks, extra }: { tracks: MusicTrack[]; extra?: ReactNode }) {
  return (
    <div className="mu-actions">
      <button type="button" className="mu-btn is-primary" disabled={!tracks.length} onClick={() => startPlayback(tracks, 0, false)}>
        <Icon name="play" size={16} fill="currentColor" /> 再生
      </button>
      <button type="button" className="mu-btn" disabled={!tracks.length} onClick={() => startPlayback(tracks, Math.floor(Math.random() * tracks.length), true)}>
        <Icon name="shuffle" size={16} /> シャッフル
      </button>
      {extra}
    </div>
  );
}

function AlbumDetail({ album, music, onArtist }: { album: Album; music: MusicApi; onArtist(name: string): void }) {
  const [menu, setMenu] = useState(false);
  const fav = music.isFavAlbum(album.key);
  return (
    <div className="mu-detail">
      <div className="mu-detail-head">
        <Jacket cover={album.cover} title={album.title} className="mu-detail-jacket" px={512} />
        <div className="mu-detail-info">
          <h3>{album.title}</h3>
          <button type="button" className="link-btn" onClick={() => onArtist(album.artist)}>
            {album.artist}
          </button>
          <div className="mu-faint">{[album.year, `${album.tracks.length}曲`, formatTotal(album.duration)].filter(Boolean).join(' ・ ')}</div>
          <PlayButtons
            tracks={album.tracks}
            extra={
              <>
                <button type="button" className={`mu-btn ${fav ? 'is-fav' : ''}`} aria-pressed={fav} onClick={() => music.toggleFavAlbum(album.key)}>
                  <Icon name="heart" size={16} fill={fav ? 'currentColor' : 'none'} /> {fav ? 'お気に入り' : 'お気に入りに追加'}
                </button>
                <button type="button" className="mu-btn" aria-label="そのほかの操作" onClick={() => setMenu(true)}>
                  <Icon name="more" size={16} />
                </button>
              </>
            }
          />
        </div>
      </div>
      <TrackList tracks={album.tracks} music={music} numbers />
      {menu && <ActionMenu title={album.title} tracks={album.tracks} music={music} onClose={() => setMenu(false)} />}
    </div>
  );
}

function PlaylistDetail({ id, music }: { id: string; music: MusicApi }) {
  const meta = music.playlists.find((p) => p.id === id);
  const [ids] = usePlaylistTracks(id);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(meta?.name ?? '');
  const [confirm, setConfirm] = useState(false);
  const tracks = ids.map((x) => music.byId.get(x)).filter((t): t is MusicTrack => !!t);
  if (!meta) return <div className="mu-empty">プレイリストが見つかりません</div>;
  return (
    <div className="mu-detail">
      <div className="mu-detail-head">
        <div className="mu-collage">
          {tracks.slice(0, 4).map((t, i) => (
            <Jacket key={i} cover={t.cover} title={t.album} px={256} />
          ))}
        </div>
        <div className="mu-detail-info">
          {editing ? (
            <form
              className="mu-menu-form"
              onSubmit={(e) => {
                e.preventDefault();
                music.renamePlaylist(id, name);
                setEditing(false);
              }}
            >
              <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="mu-btn is-primary">
                保存
              </button>
            </form>
          ) : (
            <h3>
              {meta.name}{' '}
              <button type="button" className="mu-icon-btn" aria-label="名前を変える" onClick={() => setEditing(true)}>
                <Icon name="pencil" size={15} />
              </button>
            </h3>
          )}
          <div className="mu-faint">
            {tracks.length}曲 ・ {formatTotal(tracks.reduce((s, t) => s + (t.duration ?? 0), 0))}
          </div>
          <PlayButtons
            tracks={tracks}
            extra={
              <button type="button" className={`mu-btn ${confirm ? 'is-danger' : ''}`} onClick={() => (confirm ? music.deletePlaylist(id) : setConfirm(true))}>
                <Icon name="trash" size={16} /> {confirm ? '本当に削除する' : '削除'}
              </button>
            }
          />
        </div>
      </div>
      {tracks.length ? <TrackList tracks={tracks} music={music} onRemove={(i) => music.removeFromPlaylist(id, i)} /> : <div className="mu-empty">曲の「…」から「プレイリストに追加」で曲を入れられます</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ライブラリ本体
// ---------------------------------------------------------------------------

export function LibraryView({ music, initialTab, compact = false }: { music: MusicApi; initialTab?: MusicTab; compact?: boolean }) {
  const [prefs, setPrefsState] = useState<Prefs>(() => loadPrefs(initialTab));
  const [stack, setStack] = useState<Detail[]>([]);
  const [query, setQuery] = useState('');
  const [newList, setNewList] = useState('');
  const setPrefs = (p: Partial<Prefs>) =>
    setPrefsState((cur) => {
      const next = { ...cur, ...p };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* 保存できなくても動く */
      }
      return next;
    });
  const open = (d: Detail) => setStack((s) => [...s, d]);
  const back = () => setStack((s) => s.slice(0, -1));
  const detail = stack[stack.length - 1];

  const { albums, tracks, plays } = music;
  const sortedAlbums = useMemo(() => sortAlbums(albums, prefs.albumSort, plays), [albums, prefs.albumSort, plays]);
  const sortedTracks = useMemo(() => sortTracks(tracks, prefs.trackSort, plays), [tracks, prefs.trackSort, plays]);
  const artists = useMemo(() => groupArtists(albums), [albums]);
  const folders = useMemo(() => groupFolders(tracks, music.folderNames), [tracks, music.folderNames]);
  const q = query.trim();
  const found = useMemo(() => {
    if (!q) return null;
    const nq = normalizeForSearch(q);
    return {
      albums: sortedAlbums.filter((a) => normalizeForSearch(`${a.title} ${a.artist}`).includes(nq)).slice(0, 60),
      artists: artists.filter((a) => normalizeForSearch(a.name).includes(nq)).slice(0, 30),
      tracks: sortedTracks.filter((t) => matchesTrack(t, q)).slice(0, 300),
    };
  }, [q, sortedAlbums, artists, sortedTracks]);

  const lib = music.lib;
  if (!lib) return <div className="mu-empty">{music.error ? '音楽ライブラリを読み込めません' : '読み込み中…'}</div>;
  if (!lib.folders?.length) return <div className="mu-empty">設定 → 音楽 で、曲が入っているフォルダ（PC 上のパス）を登録してください</div>;

  const scanning = lib.scanning && (
    <div className="mu-scan">
      曲を読み込んでいます… {lib.progress.done} / {lib.progress.total}
      <div className="mt-bar">
        <span style={{ width: `${lib.progress.total ? (lib.progress.done / lib.progress.total) * 100 : 0}%` }} />
      </div>
    </div>
  );

  const toolbar = (
    <div className="mu-toolbar">
      {detail ? (
        <button type="button" className="mu-btn" onClick={back}>
          <Icon name="chevronLeft" size={16} /> もどる
        </button>
      ) : (
        <nav className="mu-tabs" aria-label="ライブラリの種類">
          {MUSIC_TABS.map((t) => (
            <button key={t.id} type="button" className={`chip-btn ${prefs.tab === t.id ? 'is-active' : ''}`} aria-pressed={prefs.tab === t.id} onClick={() => setPrefs({ tab: t.id })}>
              {t.label}
            </button>
          ))}
        </nav>
      )}
      {!detail && (
        <div className="mu-tools">
          <label className="mu-search">
            <Icon name="search" size={15} />
            <input type="search" value={query} placeholder="曲・アーティスト・アルバムを探す" onChange={(e) => setQuery(e.target.value)} aria-label="さがす" />
          </label>
          {!q && ['albums', 'artists', 'favorites', 'recent'].includes(prefs.tab) && (
            <>
              {prefs.tab === 'albums' && (
                <select className="mu-select" value={prefs.albumSort} onChange={(e) => setPrefs({ albumSort: e.target.value as AlbumSort })} aria-label="アルバムの並び順">
                  <option value="title">タイトル順</option>
                  <option value="artist">アーティスト順</option>
                  <option value="year">新しい年から</option>
                  <option value="added">追加した順</option>
                  <option value="plays">よく聴く順</option>
                </select>
              )}
              <div className="mu-seg" role="group" aria-label="表示方法">
                <button type="button" className={prefs.mode === 'grid' ? 'is-on' : ''} aria-label="ジャケットで並べる" onClick={() => setPrefs({ mode: 'grid' })}>
                  <Icon name="grid" size={15} />
                </button>
                <button type="button" className={prefs.mode === 'list' ? 'is-on' : ''} aria-label="リストで並べる" onClick={() => setPrefs({ mode: 'list' })}>
                  <Icon name="list" size={15} />
                </button>
              </div>
              {prefs.mode === 'grid' && (
                <div className="mu-seg" role="group" aria-label="ジャケットの大きさ">
                  {(['s', 'm', 'l'] as GridSize[]).map((s) => (
                    <button key={s} type="button" className={prefs.size === s ? 'is-on' : ''} onClick={() => setPrefs({ size: s })}>
                      {s === 's' ? '小' : s === 'm' ? '中' : '大'}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {!q && prefs.tab === 'songs' && (
            <select className="mu-select" value={prefs.trackSort} onChange={(e) => setPrefs({ trackSort: e.target.value as TrackSort })} aria-label="曲の並び順">
              <option value="title">曲名順</option>
              <option value="artist">アーティスト順</option>
              <option value="album">アルバム順</option>
              <option value="added">追加した順</option>
              <option value="plays">よく聴く順</option>
              <option value="duration">長い順</option>
            </select>
          )}
        </div>
      )}
    </div>
  );

  const openAlbum = (key: string) => open({ kind: 'album', key });
  const grid = (list: Album[]) => <AlbumGrid albums={list} mode={prefs.mode} size={compact && prefs.size === 'l' ? 'm' : prefs.size} onOpen={openAlbum} music={music} />;

  let body: ReactNode;
  if (detail) {
    if (detail.kind === 'album') {
      const a = music.albumByKey.get(detail.key);
      body = a ? <AlbumDetail album={a} music={music} onArtist={(name) => open({ kind: 'artist', name })} /> : <div className="mu-empty">アルバムが見つかりません</div>;
    } else if (detail.kind === 'artist') {
      const ar = artists.find((x) => x.name === detail.name);
      body = ar ? (
        <div className="mu-detail">
          <div className="mu-section-head">
            <h3>{ar.name}</h3>
            <span className="mu-faint">
              {ar.albums.length}枚 ・ {ar.tracks.length}曲
            </span>
          </div>
          <PlayButtons tracks={ar.tracks} />
          {grid(sortAlbums(ar.albums, 'year'))}
          <h4 className="mu-sub-head">曲</h4>
          <TrackList tracks={sortTracks(ar.tracks, 'album')} music={music} onOpenAlbum={openAlbum} />
        </div>
      ) : (
        <div className="mu-empty">アーティストが見つかりません</div>
      );
    } else if (detail.kind === 'folder') {
      const f = folders.find((x) => x.key === detail.key);
      body = f ? (
        <div className="mu-detail">
          <div className="mu-section-head">
            <h3>📁 {f.name}</h3>
            <span className="mu-faint">{f.path}</span>
          </div>
          <PlayButtons tracks={f.tracks} />
          <TrackList tracks={f.tracks} music={music} onOpenAlbum={openAlbum} />
        </div>
      ) : (
        <div className="mu-empty">フォルダが見つかりません</div>
      );
    } else body = <PlaylistDetail id={detail.id} music={music} />;
  } else if (found) {
    body = (
      <div className="mu-detail">
        {found.artists.length > 0 && (
          <>
            <h4 className="mu-sub-head">アーティスト</h4>
            <div className="mu-chips">
              {found.artists.map((a) => (
                <button key={a.name} type="button" className="chip-btn" onClick={() => open({ kind: 'artist', name: a.name })}>
                  {a.name}
                </button>
              ))}
            </div>
          </>
        )}
        {found.albums.length > 0 && (
          <>
            <h4 className="mu-sub-head">アルバム</h4>
            {grid(found.albums)}
          </>
        )}
        <h4 className="mu-sub-head">曲（{found.tracks.length}）</h4>
        <TrackList tracks={found.tracks} music={music} onOpenAlbum={openAlbum} />
      </div>
    );
  } else {
    switch (prefs.tab) {
      case 'albums':
        body = grid(sortedAlbums);
        break;
      case 'artists':
        body =
          prefs.mode === 'grid' ? (
            <div className="mu-grid" style={{ '--min': `${prefs.size === 's' ? 96 : prefs.size === 'l' ? 200 : 136}px` } as CSSProperties}>
              {artists.map((a) => (
                <div key={a.name} className="mu-card">
                  <button type="button" className="mu-card-main" onClick={() => open({ kind: 'artist', name: a.name })}>
                    <Jacket cover={a.cover} title={a.name} className="mu-card-jacket is-round" px={prefs.size === 'l' ? 512 : prefs.size === 's' ? 256 : 384} />
                    <span className="mu-card-text">
                      <span className="mu-card-title">{a.name}</span>
                      <span className="mu-card-sub">
                        {a.albums.length}枚 ・ {a.tracks.length}曲
                      </span>
                    </span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <ol className="mu-list">
              {artists.map((a) => (
                <li key={a.name} className="mu-row">
                  <button type="button" className="mu-row-main" onClick={() => open({ kind: 'artist', name: a.name })}>
                    <Jacket cover={a.cover} title={a.name} className="mu-row-jacket is-round" px={128} />
                    <span className="mu-row-text">
                      <span className="mu-row-title">{a.name}</span>
                      <span className="mu-row-sub">
                        {a.albums.length}枚 ・ {a.tracks.length}曲
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          );
        break;
      case 'songs':
        body = (
          <>
            <PlayButtons tracks={sortedTracks} />
            <TrackList tracks={sortedTracks} music={music} onOpenAlbum={openAlbum} />
          </>
        );
        break;
      case 'favorites': {
        const favAlbums = music.favAlbums.map((k) => music.albumByKey.get(k)).filter((a): a is Album => !!a);
        const favTracks = music.favTracks.map((id) => music.byId.get(id)).filter((t): t is MusicTrack => !!t);
        body = (
          <div className="mu-detail">
            <h4 className="mu-sub-head">お気に入りのアルバム（{favAlbums.length}）</h4>
            {favAlbums.length ? grid(favAlbums) : <div className="mu-empty">アルバムを開いて「お気に入りに追加」</div>}
            <h4 className="mu-sub-head">お気に入りの曲（{favTracks.length}）</h4>
            {favTracks.length > 0 && <PlayButtons tracks={favTracks} />}
            {favTracks.length ? <TrackList tracks={favTracks} music={music} onOpenAlbum={openAlbum} /> : <div className="mu-empty">曲の ♡ を押すと、ここに集まります</div>}
          </div>
        );
        break;
      }
      case 'recent': {
        const recentAlbums = music.recent.map((k) => music.albumByKey.get(k)).filter((a): a is Album => !!a);
        const top = sortTracks(tracks.filter((t) => plays[t.id]), 'plays', plays).slice(0, 50);
        body = (
          <div className="mu-detail">
            <h4 className="mu-sub-head">最近聴いたアルバム</h4>
            {recentAlbums.length ? grid(recentAlbums) : <div className="mu-empty">まだありません</div>}
            <h4 className="mu-sub-head">よく聴く曲</h4>
            {top.length > 0 && <PlayButtons tracks={top} />}
            {top.length ? <TrackList tracks={top} music={music} onOpenAlbum={openAlbum} /> : <div className="mu-empty">30秒以上聴いた曲が数えられます</div>}
          </div>
        );
        break;
      }
      case 'playlists':
        body = (
          <div className="mu-detail">
            <form
              className="mu-menu-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newList.trim()) return;
                const id = music.createPlaylist(newList);
                setNewList('');
                open({ kind: 'playlist', id });
              }}
            >
              <input className="input" value={newList} placeholder="新しいプレイリストの名前" onChange={(e) => setNewList(e.target.value)} />
              <button type="submit" className="mu-btn is-primary" disabled={!newList.trim()}>
                作る
              </button>
            </form>
            {music.playlists.length ? (
              <ol className="mu-list">
                {music.playlists.map((p) => (
                  <li key={p.id} className="mu-row">
                    <button type="button" className="mu-row-main" onClick={() => open({ kind: 'playlist', id: p.id })}>
                      <span className="mu-row-jacket mu-jacket mu-jacket--empty" style={{ '--h': 280 } as CSSProperties}>
                        <Icon name="list" size={18} />
                      </span>
                      <span className="mu-row-text">
                        <span className="mu-row-title">{p.name}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="mu-empty">プレイリストはまだありません</div>
            )}
          </div>
        );
        break;
      case 'folders':
        body = (
          <ol className="mu-list">
            {folders.map((f) => (
              <li key={f.key} className="mu-row">
                <button type="button" className="mu-row-main" onClick={() => open({ kind: 'folder', key: f.key })}>
                  <Jacket cover={f.cover} title={f.name} className="mu-row-jacket" px={128} />
                  <span className="mu-row-text">
                    <span className="mu-row-title">📁 {f.name}</span>
                    <span className="mu-row-sub">
                      {f.path} ・ {f.tracks.length}曲
                    </span>
                  </span>
                </button>
                <button type="button" className="mu-icon-btn" aria-label={`${f.name}を再生`} onClick={() => startPlayback(f.tracks)}>
                  <Icon name="play" size={16} fill="currentColor" />
                </button>
              </li>
            ))}
          </ol>
        );
        break;
    }
  }

  return (
    <div className={`mu-library ${compact ? 'is-compact' : ''}`}>
      {toolbar}
      {scanning}
      <div className="mu-scroll" key={`${prefs.tab}-${stack.length}-${q ? 'q' : ''}`}>
        {!tracks.length && !lib.scanning ? <div className="mu-empty">登録したフォルダに曲が見つかりません（mp3 / m4a / flac / wav など）</div> : body}
      </div>
    </div>
  );
}
