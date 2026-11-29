import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { atLeast, useTileSize } from '../../components/tileKit';
import { ENGLISH_WORDS, GOJUON, KANA_WORDS } from '../../data/moreData';
import { useNow } from '../../hooks/useNow';
import { sharedKey, useDailyShared, useShared } from '../../hooks/useShared';
import { daysBetween, toYmd } from '../../lib/holidays';
import { mulberry32 } from '../../lib/utils';
import { sounds, unlockAudio } from '../../lib/sound';
import type { TileComponentProps } from '../types';
import { AnalogClock, Head, hashString, speak, splitList } from './common';
import { nextDate } from './TimeTiles';
import './more.css';

// ---------------------------------------------------------------------------
// とけいよみ（こども向けアナログ時計）
// ---------------------------------------------------------------------------

/** 「8じ30ぷん」のような読み方（5分きざみの読みは ふん/ぷん を出し分け） */
export function kidsTimeReading(h: number, m: number): string {
  const hh = h % 12 === 0 ? 12 : h % 12;
  const ampm = h < 12 ? 'ごぜん' : 'ごご';
  if (m === 0) return `${ampm} ${hh}じ`;
  if (m === 30) return `${ampm} ${hh}じはん`;
  const pun = [0, 1, 3, 4, 6, 8].includes(m % 10) ? 'ぷん' : 'ふん';
  return `${ampm} ${hh}じ ${m}${pun}`;
}

export function KidsClockTile() {
  const size = useTileSize();
  const now = new Date(useNow(1000));
  const reading = kidsTimeReading(now.getHours(), now.getMinutes());
  return (
    <div className="mt" style={{ alignItems: 'center' }}>
      <AnalogClock date={now} seconds={false} colorful minuteNumbers={atLeast(size.size, 'm')} />
      {atLeast(size.size, 's') && (
        <button
          type="button"
          className="mt-btn"
          onClick={() => speak(`いまは ${reading} です`)}
          style={{ fontSize: 'clamp(14px, 7cqmin, 30px)' }}
        >
          🔊 {reading}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// がんばりシール
// ---------------------------------------------------------------------------

const STAMPS = ['⭐', '🌸', '🍀', '🐣', '🌈', '🍓', '🚗', '🦄', '🎈', '🐬'];

export function StampCardTile({ props }: TileComponentProps) {
  const goal = Math.min(40, Math.max(3, Number(props.goal) || 20));
  const reward = String(props.reward || 'ごほうび');
  const [count, setCount] = useShared<number>(sharedKey('stamp', props.shareId), 0);
  const [confirm, setConfirm] = useState(false);
  const full = count >= goal;
  const cols = Math.ceil(Math.sqrt(goal * 1.6));
  return (
    <div className="mt">
      <Head icon="🏅" title={String(props.title || 'がんばりシール')} sub={`${Math.min(count, goal)}/${goal}`} />
      <div className="mt-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 4 }}>
        {Array.from({ length: goal }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${i + 1}こめ`}
            className={i === count - 1 ? 'mt-pop' : ''}
            style={{ all: 'unset', cursor: 'pointer', display: 'grid', placeItems: 'center', borderRadius: '50%', background: i < count ? 'transparent' : 'var(--chip-bg)', border: i < count ? 'none' : '2px dashed var(--line)', fontSize: 'clamp(12px, 7cqmin, 40px)', aspectRatio: '1', minWidth: 0, minHeight: 0 }}
            onClick={() => {
              if (i !== count || full) return;
              unlockAudio();
              sounds.correct();
              setCount((c) => Math.min(goal, c + 1));
            }}
          >
            {i < count ? STAMPS[i % STAMPS.length] : i === count ? '＋' : ''}
          </button>
        ))}
      </div>
      {full && <div className="mt-strong mt-pop" style={{ textAlign: 'center' }}>🎉 ぜんぶ たまった！ {reward}！</div>}
      <div className="mt-btns">
        {confirm ? (
          <button
            type="button"
            className="mt-btn"
            onClick={() => {
              setCount(0);
              setConfirm(false);
            }}
          >
            はじめから にする？
          </button>
        ) : (
          (full || count > 0) && (
            <button type="button" className="mt-btn" onClick={() => setConfirm(true)}>
              リセット
            </button>
          )
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// あいうえお表
// ---------------------------------------------------------------------------

export function HiraganaTile() {
  const size = useTileSize();
  const now = useNow(60_000);
  const [last, setLast] = useState<string | null>(null);
  const say = (k: string) => {
    setLast(k);
    const w = KANA_WORDS[k];
    speak(w && w !== k ? `${k}、${w}の ${k}` : k);
  };
  if (!atLeast(size.size, 'm')) {
    const flat = GOJUON.flat().filter(Boolean);
    const k = last ?? flat[Math.floor(now / 60_000) % flat.length];
    return (
      <button type="button" className="mt-center" style={{ all: 'unset', cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }} onClick={() => say(flat[Math.floor(Math.random() * flat.length)])}>
        <span className="mt-big">{k}</span>
        <span className="mt-faint">{KANA_WORDS[k]}</span>
      </button>
    );
  }
  return (
    <div className="mt">
      <Head icon="🔤" title="あいうえお" sub={last ? `${last} … ${KANA_WORDS[last] ?? ''}` : 'タップで よみあげ'} />
      <div className="mt-grid" style={{ gridTemplateColumns: 'repeat(10, 1fr)', gridTemplateRows: 'repeat(5, 1fr)', gridAutoFlow: 'column', direction: 'rtl', gap: 3 }}>
        {GOJUON.map((row, r) =>
          row.map((k, c) =>
            k ? (
              <button
                key={`${r}${c}`}
                type="button"
                onClick={() => say(k)}
                style={{ all: 'unset', cursor: 'pointer', direction: 'ltr', display: 'grid', placeItems: 'center', borderRadius: 8, background: last === k ? 'var(--accent)' : `hsl(${r * 36}, 70%, 60%, 0.22)`, color: last === k ? 'var(--accent-contrast)' : undefined, fontWeight: 800, fontSize: 'clamp(12px, 6cqmin, 34px)', minWidth: 0, minHeight: 0 }}
              >
                {k}
              </button>
            ) : (
              <span key={`${r}${c}`} />
            ),
          ),
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// さんすうクイズ / 九九
// ---------------------------------------------------------------------------

export interface MathQuestion {
  text: string;
  answer: number;
  choices: number[];
}

/** レベル: easy=10までのたし算, add=20までのたし算, sub=ひき算, mix=たし算ひき算 */
export function makeMathQuestion(level: string, seed: number): MathQuestion {
  const rnd = mulberry32(seed);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  let a: number;
  let b: number;
  let op: '+' | '-';
  const mode = level === 'mix' ? (rnd() < 0.5 ? 'add' : 'sub') : level;
  if (mode === 'sub') {
    a = int(2, 20);
    b = int(1, a - 1);
    op = '-';
  } else if (mode === 'add') {
    a = int(1, 12);
    b = int(1, 20 - a);
    op = '+';
  } else {
    a = int(1, 9);
    b = int(1, 10 - a);
    op = '+';
  }
  const answer = op === '+' ? a + b : a - b;
  return { text: `${a} ${op === '+' ? '＋' : 'ー'} ${b} ＝ ？`, answer, choices: choicesFor(answer, rnd, 0, 40) };
}

export function makeKukuQuestion(dan: number, seed: number): MathQuestion {
  const rnd = mulberry32(seed);
  const a = dan >= 1 && dan <= 9 ? dan : 1 + Math.floor(rnd() * 9);
  const b = 1 + Math.floor(rnd() * 9);
  const answer = a * b;
  return { text: `${a} × ${b} ＝ ？`, answer, choices: choicesFor(answer, rnd, 1, 81, [a * (b + 1), a * Math.max(1, b - 1), (a + 1) * b]) };
}

function choicesFor(answer: number, rnd: () => number, min: number, max: number, near: number[] = []): number[] {
  const set = new Set<number>([answer]);
  for (const n of near) if (set.size < 3 && n !== answer && n >= min && n <= max) set.add(n);
  while (set.size < 3) {
    const d = Math.floor(rnd() * 5) + 1;
    const c = rnd() < 0.5 ? answer + d : answer - d;
    if (c >= min && c <= max) set.add(c);
  }
  return [...set].sort(() => rnd() - 0.5);
}

function QuizCard({ q, onNext, title, icon }: { q: MathQuestion; onNext(): void; title: string; icon: string }) {
  const size = useTileSize();
  const [picked, setPicked] = useState<number | null>(null);
  const correct = picked === q.answer;
  const pick = (c: number) => {
    unlockAudio();
    if (picked === q.answer) return;
    setPicked(c);
    if (c === q.answer) {
      sounds.correct();
      window.setTimeout(() => {
        setPicked(null);
        onNext();
      }, 1400);
    } else sounds.wrong();
  };
  return (
    <div className="mt">
      <Head icon={icon} title={title} />
      <div className="mt-center">
        <div className="mt-mid" style={{ fontSize: 'clamp(20px, 15cqmin, 80px)' }}>
          {correct ? q.text.replace('？', String(q.answer)) : q.text}
        </div>
        {correct && <div className="mt-strong mt-pop">⭕ せいかい！</div>}
        {picked !== null && !correct && <div className="mt-faint">もういちど かんがえてみよう</div>}
      </div>
      <div className="mt-btns" style={{ flexWrap: 'nowrap' }}>
        {q.choices.map((c) => (
          <button
            key={c}
            type="button"
            className={`mt-btn ${atLeast(size.size, 'm') ? 'is-big' : ''} ${picked === c ? (c === q.answer ? 'is-primary' : 'is-on') : ''}`}
            style={{ flex: 1 }}
            onClick={() => pick(c)}
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SansuTile({ props }: TileComponentProps) {
  const [n, setN] = useState(() => Math.floor(Math.random() * 1e6));
  const level = String(props.level || 'easy');
  return <QuizCard key={n} q={makeMathQuestion(level, n)} onNext={() => setN((x) => x + 1)} title="さんすうクイズ" icon="➕" />;
}

export function KukuTile({ props }: TileComponentProps) {
  const [n, setN] = useState(() => Math.floor(Math.random() * 1e6));
  const dan = Number(props.dan) || 0;
  return <QuizCard key={n} q={makeKukuQuestion(dan, n)} onNext={() => setN((x) => x + 1)} title={dan ? `九九（${dan}のだん）` : '九九'} icon="✖️" />;
}

// ---------------------------------------------------------------------------
// あと なんかい ねたら
// ---------------------------------------------------------------------------

export function SleepsTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const target = nextDate(String(props.date ?? '').trim() || '12-25', now);
  const left = daysBetween(toYmd(now), target);
  const label = String(props.label || (props.date ? 'たのしみな ひ' : 'クリスマス'));
  const emoji = String(props.emoji || (props.date ? '🎁' : '🎄'));
  return (
    <div className="mt">
      <div className="mt-center">
        <div className="mt-emoji" style={{ fontSize: 'clamp(22px, 18cqmin, 100px)' }}>
          {emoji}
        </div>
        <div className="mt-strong">{label}まで</div>
        {left <= 0 ? (
          <div className="mt-big mt-pop">きょうだよ！</div>
        ) : (
          <div>
            <span className="mt-faint">あと </span>
            <span className="mt-big">{left}</span>
            <span className="mt-strong"> かい ねたら</span>
          </div>
        )}
        {atLeast(size.size, 'm') && left > 0 && left <= 14 && <div style={{ fontSize: '1.2em' }}>{'🌙'.repeat(left)}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// はみがきタイマー
// ---------------------------------------------------------------------------

const BRUSH_STEPS = ['みぎうえ', 'まえ うえ', 'ひだりうえ', 'ひだりした', 'まえ した', 'みぎした'];

export function HamigakiTile({ props }: TileComponentProps) {
  const total = Math.min(300, Math.max(60, (Number(props.minutes) || 3) * 60)) * 1000;
  const [endAt, setEndAt] = useState<number | null>(null);
  const now = useNow(endAt ? 250 : 60_000);
  const left = endAt ? Math.max(0, endAt - now) : total;
  const p = 1 - left / total;
  const step = Math.min(BRUSH_STEPS.length - 1, Math.floor(p * BRUSH_STEPS.length));
  const done = endAt !== null && left === 0;
  const doneRef = useRef(false);
  useEffect(() => {
    if (done && !doneRef.current) {
      doneRef.current = true;
      sounds.correct();
    }
    if (!done) doneRef.current = false;
  }, [done]);
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className="mt">
      <Head icon="🪥" title="はみがきタイマー" />
      <div className="mt-center" style={{ position: 'relative' }}>
        <svg viewBox="0 0 100 100" className="mt-svg" style={{ maxHeight: '100%' }}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--chip-bg)" strokeWidth="8" />
          <circle cx="50" cy="50" r={r} fill="none" stroke="#4cc9f0" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 50 50)" />
          <text x="50" y="46" textAnchor="middle" style={{ fontSize: 22 }}>
            {done ? '✨' : '🦷'}
          </text>
          <text x="50" y="66" textAnchor="middle" style={{ fill: 'var(--text-1)', fontSize: 10, fontWeight: 700 }}>
            {done ? 'ぴかぴか！' : endAt ? BRUSH_STEPS[step] : `${Math.round(total / 60_000)}ぷん`}
          </text>
        </svg>
      </div>
      <div className="mt-btns">
        <button
          type="button"
          className={`mt-btn ${endAt && !done ? '' : 'is-primary'}`}
          onClick={() => {
            unlockAudio();
            sounds.tap();
            setEndAt(endAt && !done ? null : Date.now() + total);
          }}
        >
          {endAt && !done ? 'やめる' : done ? 'もういちど' : 'スタート'}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// えいご たんご
// ---------------------------------------------------------------------------

export function EigoTile() {
  const size = useTileSize();
  const now = new Date(useNow(3600_000));
  const [shift, setShift] = useState(0);
  const i = (hashString(toYmd(now)) + shift) % ENGLISH_WORDS.length;
  const [emoji, en, ja] = ENGLISH_WORDS[i];
  return (
    <div className="mt">
      <Head icon="🔠" title="えいご たんご" />
      <button
        type="button"
        className="mt-center mt-pop"
        key={i}
        style={{ all: 'unset', cursor: 'pointer', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.2em', minHeight: 0 }}
        onClick={() => speak(en.replace(/\s*\(.*\)/, ''), 'en-US', 0.8)}
      >
        <span className="mt-emoji">{emoji}</span>
        <span className="mt-mid">{en}</span>
        {atLeast(size.size, 's') && <span className="mt-sub">{ja}</span>}
      </button>
      {atLeast(size.size, 's') && (
        <div className="mt-btns">
          <button type="button" className="mt-btn" onClick={() => speak(en.replace(/\s*\(.*\)/, ''), 'en-US', 0.8)}>
            🔊 きく
          </button>
          <button type="button" className="mt-btn" onClick={() => setShift((s) => s + 1)}>
            つぎ ▶
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// あさのしたく（毎日リセットされるチェック）
// ---------------------------------------------------------------------------

export function RoutineTile({ props }: TileComponentProps) {
  const now = useNow(60_000);
  const items = splitList(props.items, '👕 きがえ, 🍚 あさごはん, 🪥 はみがき, 🚽 トイレ, 🎒 もちもの');
  const [done, setDone] = useDailyShared<string[]>(sharedKey('routine', props.shareId), [], now);
  const all = items.length > 0 && items.every((i) => done.includes(i));
  const cols = items.length > 4 ? Math.ceil(items.length / 2) : items.length;
  return (
    <div className="mt">
      <Head icon="🌞" title={String(props.title || 'あさの したく')} sub={`${items.filter((i) => done.includes(i)).length}/${items.length}`} />
      {all ? (
        <div className="mt-center mt-pop">
          <div className="mt-emoji">🎉</div>
          <div className="mt-mid">ぜんぶ できた！</div>
        </div>
      ) : (
        <div className="mt-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {items.map((it) => {
            const on = done.includes(it);
            const [icon, ...rest] = it.split(/\s+/);
            const hasIcon = rest.length > 0;
            return (
              <button
                key={it}
                type="button"
                className={on ? 'mt-pop' : ''}
                style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.1em', minWidth: 0, minHeight: 0, background: on ? 'color-mix(in srgb, var(--accent) 35%, transparent)' : 'var(--chip-bg)' }}
                onClick={() => {
                  unlockAudio();
                  if (!on) sounds.correct();
                  setDone((cur) => (cur.includes(it) ? cur.filter((x) => x !== it) : [...cur, it]));
                }}
              >
                <span style={{ fontSize: 'clamp(18px, 11cqmin, 56px)' }}>{on ? '✅' : hasIcon ? icon : '⬜'}</span>
                <span className="mt-strong" style={{ fontSize: '0.85em', textAlign: 'center' }}>
                  {hasIcon ? rest.join(' ') : it}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {all && (
        <div className="mt-btns">
          <button type="button" className="mt-btn" onClick={() => setDone([])}>
            もどす
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// おえかき
// ---------------------------------------------------------------------------

const PEN_COLORS = ['#222222', '#ef476f', '#f78c6b', '#ffd166', '#06d6a0', '#118ab2', '#7b2cbf', '#ffffff'];

export function OekakiTile() {
  const size = useTileSize();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(PEN_COLORS[1]);
  /** 指（ペン）ごとの直前の位置。複数の指で同時に描けるよう pointerId ごとに持つ */
  const strokes = useRef(new Map<number, { x: number; y: number }>());

  // タイルの大きさに合わせてキャンバスの解像度をそろえる（描いた絵は保持）
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (cv.width === w && cv.height === h) return;
    let snapshot: HTMLCanvasElement | null = null;
    if (cv.width > 1 && cv.height > 1) {
      snapshot = document.createElement('canvas');
      snapshot.width = cv.width;
      snapshot.height = cv.height;
      snapshot.getContext('2d')?.drawImage(cv, 0, 0);
    }
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (ctx && snapshot) ctx.drawImage(snapshot, 0, 0, w, h);
  }, [size.width, size.height]);

  const point = (cv: HTMLCanvasElement, e: { clientX: number; clientY: number }) => {
    const rect = cv.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * cv.width, y: ((e.clientY - rect.top) / rect.height) * cv.height };
  };
  const draw = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const from = strokes.current.get(e.pointerId);
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx || !from) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = (color === '#ffffff' ? 22 : 6) * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 速く動かしたときに間引かれた点も使って、なめらかな線にする
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const points = (events.length ? events : [e]).map((ev) => point(e.currentTarget, ev));
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    strokes.current.set(e.pointerId, points[points.length - 1]);
  };
  const end = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    strokes.current.delete(e.pointerId);
  };
  const clear = () => {
    const cv = canvasRef.current;
    cv?.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
  };
  return (
    <div className="mt">
      <canvas
        ref={canvasRef}
        className="mt-canvas"
        onPointerDown={(e) => {
          // タイルの長押し（編集モード）やページのスワイプに伝えない
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = point(e.currentTarget, e);
          strokes.current.set(e.pointerId, { x: p.x - 0.01, y: p.y });
          draw(e);
        }}
        onPointerMove={(e) => {
          e.stopPropagation();
          draw(e);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className="mt-btns" style={{ flexWrap: 'nowrap', overflowX: 'auto' }}>
        {PEN_COLORS.slice(0, atLeast(size.size, 'm') ? PEN_COLORS.length : 4).map((c) => (
          <button key={c} type="button" aria-label={c === '#ffffff' ? 'けしごむ' : `いろ ${c}`} className={`mt-swatch ${color === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => setColor(c)}>
            {c === '#ffffff' ? '🧽' : ''}
          </button>
        ))}
        <button type="button" className="mt-btn" onClick={clear}>
          🗑️ けす
        </button>
      </div>
    </div>
  );
}
