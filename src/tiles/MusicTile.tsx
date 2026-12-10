import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/icons';
import { atLeast, useTileSize } from '../components/tileKit';
import { LibraryView, type MusicTab } from '../music/LibraryView';
import { Controls, Jacket, PlayButton, QueueList, SeekBar, TrackTitle, useCurrentTrack } from '../music/NowPlaying';
import { coverUrl } from '../music/player';
import { useMusic, type MusicApi } from '../music/useMusic';
import type { TileComponentProps } from './types';
import '../music/music.css';

/** 全画面のライブラリ（下に再生中の曲のバー） */
function LibraryOverlay({ music, onClose, initialTab, initialQueue = false }: { music: MusicApi; onClose(): void; initialTab?: MusicTab; initialQueue?: boolean }) {
  const [queue, setQueue] = useState(initialQueue);
  const t = useCurrentTrack();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="mu-overlay" role="dialog" aria-modal="true" aria-label="ミュージック">
      <header className="mu-overlay-bar">
        <span className="mu-overlay-title">
          <Icon name="music" size={18} /> ミュージック
        </span>
        <button type="button" className={`mu-btn ${queue ? 'is-on' : ''}`} aria-pressed={queue} onClick={() => setQueue((q) => !q)}>
          <Icon name="list" size={16} /> 再生キュー
        </button>
        <button type="button" className="mu-icon-btn is-big" aria-label="閉じる" onClick={onClose}>
          <Icon name="x" size={20} />
        </button>
      </header>
      <div className="mu-overlay-body">{queue ? <div className="mu-scroll"><QueueList /></div> : <LibraryView music={music} initialTab={initialTab} />}</div>
      <footer className="mu-overlay-player">
        <Jacket cover={t?.cover} title={t?.album || t?.title} className="mu-mini-jacket" px={128} />
        <div className="mu-overlay-now">
          <TrackTitle t={t} />
          <SeekBar compact />
        </div>
        <Controls size={22} extras music={music} />
      </footer>
    </div>,
    document.body,
  );
}

/**
 * 音楽プレイヤー：PC のフォルダの曲を iPad で再生する。
 * 小さいタイルは「再生中の曲＋操作」、大きいタイルはライブラリ（ジャケット一覧など）も並べて表示する。
 */
export function MusicTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const music = useMusic();
  const t = useCurrentTrack();
  const [open, setOpen] = useState<null | 'library' | 'queue'>(null);
  const [showQueue, setShowQueue] = useState(false);
  const startTab = (typeof props.tab === 'string' ? props.tab : undefined) as MusicTab | undefined;
  const layout = String(props.layout || 'auto');
  const inline = layout === 'library' ? size.width >= 420 && size.height >= 260 : layout === 'auto' && size.width >= 640 && size.height >= 300;
  // 背景はぼかすので小さいサムネイルで十分
  const bg = t?.cover ? ({ '--mu-bg': `url("${coverUrl(t.cover, 128)}")` } as CSSProperties) : undefined;
  const openLib = () => setOpen('library');
  const overlay = open && <LibraryOverlay music={music} onClose={() => setOpen(null)} initialTab={startTab} initialQueue={open === 'queue'} />;

  // とても小さい（正方形に近い）タイル：ジャケットと再生ボタンだけ
  if (size.size === 'xs' && size.width < size.height * 1.6) {
    return (
      <div className="mu-tile is-xs" style={bg}>
        <button type="button" className="mu-xs-jacket" aria-label="ライブラリを開く" onClick={openLib}>
          <Jacket cover={t?.cover} title={t?.album || t?.title || 'music'} px={256} />
        </button>
        <PlayButton className="mu-play mu-xs-play" size={18} />
        {overlay}
      </div>
    );
  }

  // 横に細い・小さいタイル：1行のミニプレイヤー
  if (size.height < 190) {
    return (
      <div className="mu-tile is-row" style={bg}>
        <button type="button" className="mu-row-jacket-btn" aria-label="ライブラリを開く" onClick={openLib}>
          <Jacket cover={t?.cover} title={t?.album || t?.title} px={256} />
        </button>
        <div className="mu-row-body">
          <TrackTitle t={t} />
          {size.width > 280 && size.height > 90 && <SeekBar compact />}
          <Controls size={size.height > 90 ? 18 : 15} extras={size.width > 360} music={music} />
        </div>
        {overlay}
      </div>
    );
  }

  const player = (
    <div className="mu-now">
      <button type="button" className="mu-now-jacket-btn" aria-label="ライブラリを開く" onClick={openLib}>
        <Jacket cover={t?.cover} title={t?.album || t?.title} className="mu-now-jacket" px={size.height > 420 || size.width > 420 ? 512 : 384} />
      </button>
      <TrackTitle t={t} center />
      <SeekBar />
      <Controls size={atLeast(size.size, 'l') ? 26 : 20} extras={size.width > 250 || inline} music={music} />
      <div className="mu-now-links">
        {!inline && (
          <button type="button" className="mu-btn" onClick={openLib}>
            <Icon name="grid" size={15} /> ライブラリ
          </button>
        )}
        <button type="button" className={`mu-btn ${showQueue ? 'is-on' : ''}`} aria-pressed={showQueue} onClick={() => (inline ? setShowQueue((q) => !q) : setOpen('queue'))}>
          <Icon name="list" size={15} /> キュー
        </button>
      </div>
    </div>
  );

  if (!inline) {
    return (
      <div className="mu-tile" style={bg}>
        {player}
        {music.lib && !music.lib.folders?.length && <div className="mu-hint">設定 → 音楽 でフォルダを登録</div>}
        {overlay}
      </div>
    );
  }

  // 大きいタイル：左に再生中、右にライブラリ
  return (
    <div className="mu-tile is-wide" style={bg}>
      {player}
      <div className="mu-side">{showQueue ? <div className="mu-scroll"><QueueList /></div> : <LibraryView music={music} initialTab={startTab} compact />}</div>
      {overlay}
    </div>
  );
}
