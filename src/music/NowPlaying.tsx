import type { CSSProperties } from 'react';
import type { MusicTrack } from '../../shared/types';
import { Icon } from '../components/icons';
import { unlockAudio } from '../lib/sound';
import { formatDuration, trackArtist } from './library';
import { coverUrl, setupMediaSession, usePlayer, type CoverSize } from './player';
import type { MusicApi } from './useMusic';

/**
 * ジャケット（無ければ曲名から色を決めた音符のカード）。
 * px は取り寄せるサムネイルの大きさ。表示する大きさ（高解像度の画面では約2倍）に合わせて選ぶ
 */
export function Jacket({ cover, title = '', className = '', style, px = 256 }: { cover?: string; title?: string; className?: string; style?: CSSProperties; px?: CoverSize }) {
  if (cover) return <img className={`mu-jacket ${className}`} style={style} src={coverUrl(cover, px)} alt="" loading="lazy" decoding="async" draggable={false} />;
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <div className={`mu-jacket mu-jacket--empty ${className}`} style={{ ...style, '--h': h } as CSSProperties} aria-hidden="true">
      <Icon name="music" size={28} />
    </div>
  );
}

export const useCurrentTrack = () => usePlayer((s) => s.queue[s.index] ?? null);

export function PlayButton({ size = 22, className = 'mu-play' }: { size?: number; className?: string }) {
  const playing = usePlayer((s) => s.playing);
  const toggle = usePlayer((s) => s.toggle);
  const has = usePlayer((s) => s.queue.length > 0);
  return (
    <button
      type="button"
      className={className}
      aria-label={playing ? '一時停止' : '再生'}
      disabled={!has}
      onClick={() => {
        unlockAudio();
        setupMediaSession();
        toggle();
      }}
    >
      <Icon name={playing ? 'pause' : 'play'} size={size} fill="currentColor" />
    </button>
  );
}

export function Controls({ size = 20, extras = false, music }: { size?: number; extras?: boolean; music?: MusicApi }) {
  const { prev, next, shuffle, setShuffle, repeat, cycleRepeat } = usePlayer();
  const t = useCurrentTrack();
  const fav = t && music ? music.isFavTrack(t.id) : false;
  return (
    <div className="mu-controls">
      {extras && (
        <button type="button" className={`mu-ctl ${shuffle ? 'is-on' : ''}`} aria-label="シャッフル" aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)}>
          <Icon name="shuffle" size={size * 0.8} />
        </button>
      )}
      <button type="button" className="mu-ctl" aria-label="前の曲" onClick={prev} disabled={!t}>
        <Icon name="skipBack" size={size} fill="currentColor" />
      </button>
      <PlayButton size={size * 1.15} />
      <button type="button" className="mu-ctl" aria-label="次の曲" onClick={() => next()} disabled={!t}>
        <Icon name="skipForward" size={size} fill="currentColor" />
      </button>
      {extras && (
        <button type="button" className={`mu-ctl ${repeat !== 'off' ? 'is-on' : ''}`} aria-label={`リピート（${repeat === 'one' ? '1曲' : repeat === 'all' ? 'すべて' : 'オフ'}）`} onClick={cycleRepeat}>
          <Icon name="repeat" size={size * 0.8} />
          {repeat === 'one' && <span className="mu-badge">1</span>}
        </button>
      )}
      {extras && music && t && (
        <button type="button" className={`mu-ctl ${fav ? 'is-fav' : ''}`} aria-label={fav ? 'お気に入りから外す' : 'お気に入りに追加'} aria-pressed={fav} onClick={() => music.toggleFavTrack(t.id)}>
          <Icon name="heart" size={size * 0.8} fill={fav ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  );
}

export function SeekBar({ compact = false }: { compact?: boolean }) {
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const seek = usePlayer((s) => s.seek);
  const max = duration || 1;
  return (
    <div className={`mu-seek ${compact ? 'is-compact' : ''}`}>
      <input
        type="range"
        min={0}
        max={max}
        step={1}
        value={Math.min(position, max)}
        aria-label="再生位置"
        style={{ '--p': `${(Math.min(position, max) / max) * 100}%` } as CSSProperties}
        onChange={(e) => seek(Number(e.target.value))}
      />
      {!compact && (
        <div className="mu-times">
          <span>{formatDuration(position)}</span>
          <span>-{formatDuration(Math.max(0, duration - position))}</span>
        </div>
      )}
    </div>
  );
}

export function TrackTitle({ t, center = false }: { t: MusicTrack | null; center?: boolean }) {
  return (
    <div className={`mu-title ${center ? 'is-center' : ''}`}>
      <div className="mu-title-main">{t ? t.title : '曲が選ばれていません'}</div>
      <div className="mu-title-sub">{t ? [trackArtist(t), t.album].filter(Boolean).join(' — ') : 'ライブラリから選んでください'}</div>
    </div>
  );
}

/** 再生キュー（タップでその曲へ、✕で外す） */
export function QueueList({ onPick }: { onPick?: () => void }) {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const jump = usePlayer((s) => s.jump);
  const removeAt = usePlayer((s) => s.removeAt);
  if (!queue.length) return <div className="mu-empty">再生キューは空です</div>;
  return (
    <ol className="mu-list">
      {queue.slice(0, 500).map((t, i) => (
        <li key={`${t.id}-${i}`} className={`mu-row ${i === index ? 'is-current' : ''}`}>
          <button
            type="button"
            className="mu-row-main"
            onClick={() => {
              jump(i);
              onPick?.();
            }}
          >
            <Jacket cover={t.cover} title={t.album || t.title} className="mu-row-jacket" px={128} />
            <span className="mu-row-text">
              <span className="mu-row-title">{t.title}</span>
              <span className="mu-row-sub">{trackArtist(t)}</span>
            </span>
            <span className="mu-row-time">{i === index ? '♪' : formatDuration(t.duration)}</span>
          </button>
          {i !== index && (
            <button type="button" className="mu-icon-btn" aria-label={`${t.title}をキューから外す`} onClick={() => removeAt(i)}>
              <Icon name="x" size={16} />
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
