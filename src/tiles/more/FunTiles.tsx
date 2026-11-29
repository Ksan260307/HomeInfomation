import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import { atLeast, useTileSize } from '../../components/tileKit';
import { KOTOWAZA, OMIKUJI_COLORS, OMIKUJI_ITEMS, OMIKUJI_LUCK, OMIKUJI_MESSAGES } from '../../data/moreData';
import { useNow } from '../../hooks/useNow';
import { sharedKey, useShared } from '../../hooks/useShared';
import { toYmd } from '../../lib/holidays';
import { mulberry32 } from '../../lib/utils';
import { sounds, unlockAudio } from '../../lib/sound';
import type { TileComponentProps } from '../types';
import { Head, hashString, splitList } from './common';
import './more.css';

// ---------------------------------------------------------------------------
// ルーレット（だれにする？・なににする？）
// ---------------------------------------------------------------------------

const WHEEL_COLORS = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#f78c6b', '#7b2cbf', '#4cc9f0', '#80ed99'];

export function RouletteTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const items = splitList(props.items, 'パパ, ママ, おにいちゃん, いもうと').slice(0, 12);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const n = items.length || 1;
  const seg = 360 / n;
  const spin = () => {
    if (spinning || !items.length) return;
    unlockAudio();
    sounds.tap();
    const pick = Math.floor(Math.random() * n);
    // 針は上（0度）。pick 番目の区切りの中央が上に来るよう回す
    const target = 360 * 5 + (360 - (pick * seg + seg / 2));
    const next = angle - (angle % 360) + target;
    setAngle(next);
    setSpinning(true);
    setResult(null);
    window.setTimeout(() => {
      setSpinning(false);
      setResult(items[pick]);
      sounds.correct();
    }, 3200);
  };
  const r = 46;
  const slice = (i: number) => {
    const a1 = ((i * seg - 90) * Math.PI) / 180;
    const a2 = (((i + 1) * seg - 90) * Math.PI) / 180;
    return `M50 50 L${50 + Math.cos(a1) * r} ${50 + Math.sin(a1) * r} A${r} ${r} 0 ${seg > 180 ? 1 : 0} 1 ${50 + Math.cos(a2) * r} ${50 + Math.sin(a2) * r} Z`;
  };
  return (
    <div className="mt">
      <Head icon="🎡" title={String(props.title || 'ルーレット')} sub={result ? `→ ${result}` : undefined} />
      <button type="button" onClick={spin} aria-label="ルーレットを回す" style={{ all: 'unset', cursor: 'pointer', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <svg viewBox="0 0 100 100" className="mt-svg" style={{ maxHeight: '100%' }}>
          <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: '50px 50px', transition: spinning ? 'transform 3.1s cubic-bezier(0.12, 0.7, 0.1, 1)' : 'none' }}>
            {items.map((it, i) => {
              const mid = ((i + 0.5) * seg - 90) * (Math.PI / 180);
              return (
                <g key={it + i}>
                  <path d={slice(i)} fill={WHEEL_COLORS[i % WHEEL_COLORS.length]} stroke="#fff" strokeWidth="0.6" />
                  <text x={50 + Math.cos(mid) * 30} y={50 + Math.sin(mid) * 30} textAnchor="middle" dominantBaseline="central" transform={`rotate(${(i + 0.5) * seg} ${50 + Math.cos(mid) * 30} ${50 + Math.sin(mid) * 30})`} style={{ fill: '#fff', fontSize: n > 8 ? 4.5 : 6, fontWeight: 800 }}>
                    {it.length > 6 ? `${it.slice(0, 6)}…` : it}
                  </text>
                </g>
              );
            })}
          </g>
          <circle cx="50" cy="50" r="6" fill="#fff" />
          <path d="M50 1 L55 10 L45 10 Z" fill="var(--text-1)" />
        </svg>
      </button>
      {atLeast(size.size, 's') && (
        <div style={{ textAlign: 'center', minHeight: '1.5em' }} className={result ? 'mt-strong mt-pop' : 'mt-faint'}>
          {result ? `🎉 ${result}` : spinning ? 'くるくる…' : 'タップで回す'}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// サイコロ
// ---------------------------------------------------------------------------

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ value, rolling }: { value: number; rolling: boolean }) {
  return (
    <div className={`mt-die ${rolling ? 'is-rolling' : ''} ${value === 1 ? 'is-one' : ''}`} aria-label={`${value}`}>
      {Array.from({ length: 9 }, (_, i) => (PIPS[value].includes(i) ? <i key={i} /> : <span key={i} />))}
    </div>
  );
}

export function DiceTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const count = Math.min(3, Math.max(1, Number(props.count) || 2));
  const [values, setValues] = useState<number[]>(() => Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6)));
  const [rolling, setRolling] = useState(false);
  const shown = values.length === count ? values : Array.from({ length: count }, (_, i) => values[i] ?? 1);
  const roll = () => {
    if (rolling) return;
    unlockAudio();
    setRolling(true);
    let k = 0;
    const t = window.setInterval(() => {
      setValues(Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6)));
      sounds.tap();
      if (++k >= 8) {
        window.clearInterval(t);
        setRolling(false);
      }
    }, 90);
  };
  return (
    <button type="button" className="mt" onClick={roll} style={{ all: 'unset', cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="mt-center" style={{ flexDirection: 'row', gap: '6%' }}>
        {shown.map((v, i) => (
          <Die key={i} value={v} rolling={rolling} />
        ))}
      </div>
      {atLeast(size.size, 's') && (
        <div style={{ textAlign: 'center' }} className={rolling ? 'mt-faint' : 'mt-strong'}>
          {rolling ? 'ころころ…' : count > 1 ? `ごうけい ${shown.reduce((a, b) => a + b, 0)}` : 'タップでふる'}
        </div>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// QRコード作成（URL やメモをスマホに渡す）
// ---------------------------------------------------------------------------

export function QrMakerTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const [text, setText] = useShared<string>(sharedKey('qr', props.shareId), '');
  const [draft, setDraft] = useState('');
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) {
      setSvg('');
      return;
    }
    QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b0d14', light: '#ffffff' } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(''));
    return () => {
      alive = false;
    };
  }, [text]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setText(draft.trim().slice(0, 500));
    setDraft('');
  };
  const canEdit = atLeast(size.size, 'm') && size.height > 230;
  return (
    <div className="mt">
      <Head icon="🔳" title="QRコード" sub={text ? undefined : 'URLやメモを入れてね'} />
      <div className="mt-center">
        {svg ? (
          <div style={{ height: '100%', aspectRatio: '1', maxWidth: '100%', background: '#fff', borderRadius: 12, padding: 6, boxSizing: 'border-box' }} dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <div className="mt-sub">{canEdit ? '下の欄に URL や文字を入れると QR コードになります' : 'タイルを大きくすると入力できます'}</div>
        )}
      </div>
      {text && atLeast(size.size, 'm') && (
        <div className="mt-faint" style={{ textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {text}
        </div>
      )}
      {canEdit && (
        <form className="mt-form" onSubmit={submit}>
          <input className="input" value={draft} placeholder="https://… や メモ" onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" className="mt-btn is-primary">
            作る
          </button>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 今日のことわざ
// ---------------------------------------------------------------------------

export function KotowazaTile() {
  const size = useTileSize();
  const now = new Date(useNow(3600_000));
  const [shift, setShift] = useState(0);
  const i = (hashString(`k${toYmd(now)}`) + shift) % KOTOWAZA.length;
  const [word, meaning] = KOTOWAZA[i];
  return (
    <button type="button" className="mt" onClick={() => setShift((s) => s + 1)} style={{ all: 'unset', cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Head icon="📜" title="今日のことわざ" />
      <div className="mt-center mt-pop" key={i}>
        <div className="mt-mid" style={{ fontSize: `clamp(16px, ${word.length > 10 ? 8 : 11}cqmin, 52px)` }}>
          {word}
        </div>
        {atLeast(size.size, 's') && <div className="mt-sub">{meaning}</div>}
      </div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// おみくじ
// ---------------------------------------------------------------------------

export function drawOmikuji(seed: number) {
  const rnd = mulberry32(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  return { luck: pick(OMIKUJI_LUCK), color: pick(OMIKUJI_COLORS), item: pick(OMIKUJI_ITEMS), message: pick(OMIKUJI_MESSAGES) };
}

export function OmikujiTile() {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const [drawn, setDrawn] = useState<{ day: string; seed: number } | null>(null);
  const [shaking, setShaking] = useState(false);
  const day = toYmd(now);
  const result = drawn && drawn.day === day ? drawOmikuji(drawn.seed) : null;
  const draw = () => {
    if (shaking) return;
    unlockAudio();
    setShaking(true);
    window.setTimeout(() => {
      setShaking(false);
      setDrawn({ day, seed: Math.floor(Math.random() * 1e9) });
      sounds.correct();
    }, 900);
  };
  return (
    <div className="mt">
      <Head icon="⛩️" title="おみくじ" />
      {result ? (
        <div className="mt-center mt-pop">
          <div className="mt-big" style={{ color: result.luck === '大吉' ? '#ef476f' : undefined, fontSize: 'clamp(22px, 18cqmin, 100px)' }}>
            {result.luck}
          </div>
          {atLeast(size.size, 's') && <div className="mt-sub">{result.message}</div>}
          {atLeast(size.size, 'm') && (
            <div className="mt-btns">
              <span className="chip">ラッキーカラー：{result.color}</span>
              <span className="chip">ラッキーアイテム：{result.item}</span>
            </div>
          )}
        </div>
      ) : (
        <button type="button" onClick={draw} style={{ all: 'unset', cursor: 'pointer', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.3em' }}>
          <span className="mt-emoji" style={{ display: 'inline-block', animation: shaking ? 'mt-shake 0.15s linear infinite' : undefined }}>
            🎋
          </span>
          <span className="mt-strong">{shaking ? 'がらがら…' : 'タップしてひく'}</span>
        </button>
      )}
      {result && atLeast(size.size, 's') && (
        <div className="mt-btns">
          <button type="button" className="mt-btn" onClick={draw}>
            もう一度ひく
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 深呼吸
// ---------------------------------------------------------------------------

/** 吸う4秒・止める4秒・吐く6秒 のサイクル */
const BREATH = [
  { label: 'すって', sec: 4, scale: 1 },
  { label: 'とめて', sec: 4, scale: 1 },
  { label: 'はいて', sec: 6, scale: 0.55 },
];
const CYCLE = BREATH.reduce((s, b) => s + b.sec, 0);

export function breathPhase(elapsedSec: number) {
  let t = ((elapsedSec % CYCLE) + CYCLE) % CYCLE;
  for (const b of BREATH) {
    if (t < b.sec) return { ...b, left: Math.ceil(b.sec - t) };
    t -= b.sec;
  }
  return { ...BREATH[0], left: BREATH[0].sec };
}

export function BreathingTile() {
  const [startAt, setStartAt] = useState<number | null>(null);
  const now = useNow(startAt ? 250 : 60_000);
  const ph = startAt ? breathPhase((now - startAt) / 1000) : null;
  return (
    <button type="button" className="mt" onClick={() => setStartAt(startAt ? null : Date.now())} style={{ all: 'unset', cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Head icon="🫁" title="深呼吸" />
      <div className="mt-center">
        <div className="mt-breath" style={{ transform: `scale(${ph ? ph.scale : 0.7})`, transitionDuration: ph ? `${ph.sec}s` : '0.6s' }}>
          <span className="mt-mid" style={{ fontSize: 'clamp(14px, 9cqmin, 44px)' }}>
            {ph ? ph.label : 'タップで開始'}
          </span>
        </div>
        {ph && <div className="mt-faint">{ph.left}</div>}
      </div>
    </button>
  );
}
