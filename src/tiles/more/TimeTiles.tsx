import { useEffect, useRef, useState } from 'react';
import { atLeast, useTileSize } from '../../components/tileKit';
import { SEKKI, WORLD_CITIES } from '../../data/moreData';
import { useNow } from '../../hooks/useNow';
import { daysBetween, holidayName, toYmd } from '../../lib/holidays';
import { sounds, unlockAudio } from '../../lib/sound';
import { WEEKDAYS, formatTime } from '../../lib/utils';
import type { TileComponentProps } from '../types';
import { AnalogClock, Head, splitList, useCalendarEvents, useWeather } from './common';
import './more.css';

const pad = (n: number) => String(n).padStart(2, '0');

// ---------------------------------------------------------------------------
// 世界時計
// ---------------------------------------------------------------------------

export function WorldClockTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = useNow(1000);
  const zones = splitList(props.zones, 'America/New_York,Europe/London,Asia/Shanghai')
    .map((z) => WORLD_CITIES.find((c) => c.value === z || c.label === z))
    .filter((c): c is (typeof WORLD_CITIES)[number] => !!c)
    .slice(0, 6);
  const tokyoOffset = offsetMinutes(now, 'Asia/Tokyo');
  const fmt = (tz: string) => new Intl.DateTimeFormat('ja-JP', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: false }).format(now);
  const dayNo = (offsetMin: number) => Math.floor((now + offsetMin * 60_000) / 86400_000);

  return (
    <div className="mt">
      <Head icon="🌏" title="世界時計" />
      <div className="mt-list" style={{ justifyContent: 'center' }}>
        {zones.map((c) => {
          const off = offsetMinutes(now, c.value);
          const diff = (off - tokyoOffset) / 60;
          const dd = dayNo(off) - dayNo(tokyoOffset);
          const dayLabel = dd > 0 ? '翌日' : dd < 0 ? '前日' : '';
          return (
            <div key={c.value} className="mt-row">
              <span>{c.flag}</span>
              <span className="mt-grow mt-strong">{c.label}</span>
              {atLeast(size.size, 'm') && (
                <span className="mt-faint">
                  {dayLabel} {diff === 0 ? '同じ' : `${diff > 0 ? '+' : ''}${diff}時間`}
                </span>
              )}
              <span className="mt-mid" style={{ fontSize: 'clamp(15px, 8cqmin, 36px)' }}>
                {fmt(c.value)}
              </span>
            </div>
          );
        })}
        {!zones.length && <div className="mt-sub">タイルの設定で都市を選んでください</div>}
      </div>
    </div>
  );
}

/** タイムゾーンの UTC からのずれ（分） */
function offsetMinutes(now: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(now / 60_000) * 60_000) / 60_000);
}

// ---------------------------------------------------------------------------
// アナログ時計
// ---------------------------------------------------------------------------

export function AnalogClockTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(1000));
  return (
    <div className="mt" style={{ alignItems: 'center' }}>
      <AnalogClock date={now} seconds={props.seconds !== false} numbers={props.numbers !== false && atLeast(size.size, 's')} />
      {props.date !== false && atLeast(size.size, 'm') && (
        <div className="mt-sub">
          {now.getMonth() + 1}月{now.getDate()}日（{WEEKDAYS[now.getDay()]}）
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// カウントダウン
// ---------------------------------------------------------------------------

/** "MM-DD" や "YYYY-MM-DD" から次の日付を求める（空ならお正月） */
export function nextDate(spec: string, today: Date): string {
  const t = toYmd(today);
  const full = spec.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (full) return `${full[1]}-${pad(Number(full[2]))}-${pad(Number(full[3]))}`;
  const md = spec.match(/^(\d{1,2})[-/](\d{1,2})$/);
  const [m, d] = md ? [Number(md[1]), Number(md[2])] : [1, 1];
  let y = today.getFullYear();
  let date = `${y}-${pad(m)}-${pad(d)}`;
  if (date < t) date = `${++y}-${pad(m)}-${pad(d)}`;
  return date;
}

export function CountdownTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const target = nextDate(String(props.date ?? '').trim(), now);
  const left = daysBetween(toYmd(now), target);
  const label = String(props.label || (props.date ? 'その日' : 'お正月'));
  const emoji = String(props.emoji || (props.date ? '🎉' : '🎍'));
  const [y, m, d] = target.split('-').map(Number);
  return (
    <div className="mt">
      <div className="mt-center">
        {atLeast(size.size, 's') && <div className="mt-emoji" style={{ fontSize: 'clamp(22px, 16cqmin, 90px)' }}>{emoji}</div>}
        <div className="mt-strong">{label}まで</div>
        {left === 0 ? (
          <div className="mt-big mt-pop">きょう！</div>
        ) : left < 0 ? (
          <div className="mt-sub">終わりました</div>
        ) : (
          <div>
            <span className="mt-big">あと{left}</span>
            <span className="mt-mid">日</span>
          </div>
        )}
        {atLeast(size.size, 'm') && (
          <div className="mt-faint">
            {y}年{m}月{d}日（{WEEKDAYS[new Date(y, m - 1, d).getDay()]}）
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 今年の進みぐあい
// ---------------------------------------------------------------------------

export function YearProgressTile() {
  const size = useTileSize();
  const now = useNow(60_000);
  const d = new Date(now);
  const frac = (a: Date, b: Date) => Math.min(1, Math.max(0, (now - a.getTime()) / (b.getTime() - a.getTime())));
  const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const weekStart = new Date(dayStart.getTime() - ((d.getDay() + 6) % 7) * 86400_000);
  const rows = [
    { label: '今日', v: frac(dayStart, new Date(dayStart.getTime() + 86400_000)), color: '#4cc9f0' },
    { label: '今週', v: frac(weekStart, new Date(weekStart.getTime() + 7 * 86400_000)), color: '#80ed99' },
    { label: '今月', v: frac(new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 1)), color: '#ffd166' },
    { label: '今年', v: frac(new Date(d.getFullYear(), 0, 1), new Date(d.getFullYear() + 1, 0, 1)), color: '#ef476f' },
  ];
  const yearLeft = daysBetween(toYmd(d), `${d.getFullYear()}-12-31`);
  if (!atLeast(size.size, 's')) {
    return (
      <div className="mt-center">
        <div className="mt-faint">今年</div>
        <div className="mt-big">{Math.floor(rows[3].v * 100)}%</div>
      </div>
    );
  }
  return (
    <div className="mt">
      <Head icon="⏳" title="進みぐあい" sub={`今年はあと${yearLeft}日`} />
      <div className="mt-list" style={{ justifyContent: 'space-evenly' }}>
        {rows.map((r) => (
          <div key={r.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="mt-strong">{r.label}</span>
              <span className="mt-sub">{(r.v * 100).toFixed(r.label === '今年' ? 1 : 0)}%</span>
            </div>
            <div className="mt-bar" style={{ ['--bar' as string]: r.color }}>
              <span style={{ width: `${r.v * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// こよみ（和暦・干支・二十四節気）
// ---------------------------------------------------------------------------

const JIKKAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const JUNISHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const JUNISHI_ANIMAL = ['ねずみ🐭', 'うし🐮', 'とら🐯', 'うさぎ🐰', 'たつ🐲', 'へび🐍', 'うま🐴', 'ひつじ🐑', 'さる🐵', 'とり🐔', 'いぬ🐶', 'いのしし🐗'];

export function eto(year: number) {
  const k = (((year - 4) % 10) + 10) % 10;
  const s = (((year - 4) % 12) + 12) % 12;
  return { name: `${JIKKAN[k]}${JUNISHI[s]}`, animal: JUNISHI_ANIMAL[s] };
}

/** 今日を含む二十四節気と、次の節気 */
export function sekkiOf(date: Date) {
  const y = date.getFullYear();
  const t = toYmd(date);
  const list = [...SEKKI.map((s) => ({ ...s, ymd: `${y - 1}-${pad(s.month)}-${pad(s.day)}` })), ...SEKKI.map((s) => ({ ...s, ymd: `${y}-${pad(s.month)}-${pad(s.day)}` })), ...SEKKI.map((s) => ({ ...s, ymd: `${y + 1}-${pad(s.month)}-${pad(s.day)}` }))];
  let cur = list[0];
  let next = list[1];
  for (let i = 0; i < list.length - 1; i++) {
    if (list[i].ymd <= t && list[i + 1].ymd > t) {
      cur = list[i];
      next = list[i + 1];
      break;
    }
  }
  return { current: cur, next, daysToNext: daysBetween(t, next.ymd) };
}

export function KoyomiTile() {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const y = now.getFullYear();
  const reiwa = y - 2018;
  const e = eto(y);
  const sk = sekkiOf(now);
  const dayOfYear = daysBetween(`${y}-01-01`, toYmd(now)) + 1;
  const hol = holidayName(now);
  return (
    <div className="mt">
      <Head icon="🎐" title="こよみ" sub={`令和${reiwa}年`} />
      <div className="mt-center" style={{ gap: '0.5em' }}>
        <div className="mt-mid">{sk.current.name}</div>
        {atLeast(size.size, 'm') && <div className="mt-sub">{sk.current.note}</div>}
        <div className="mt-faint">
          次は「{sk.next.name}」まで あと{sk.daysToNext}日
        </div>
        {atLeast(size.size, 's') && (
          <div className="mt-btns" style={{ marginTop: '0.3em' }}>
            <span className="chip">
              {e.name}（{e.animal}）年
            </span>
            <span className="chip">{dayOfYear}日目</span>
            {hol && <span className="chip chip--sun">{hol}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 月齢
// ---------------------------------------------------------------------------

const SYNODIC = 29.530588853;

/** 月齢（0〜29.5）。2000-01-06 18:14 UTC の新月を基準にした近似 */
export function moonAge(now: number): number {
  const base = Date.UTC(2000, 0, 6, 18, 14);
  const days = (now - base) / 86400_000;
  return ((days % SYNODIC) + SYNODIC) % SYNODIC;
}

export function moonName(age: number): string {
  if (age < 1.5 || age >= 28.5) return '新月';
  if (age < 4) return '三日月';
  if (age < 6.5) return '夕月';
  if (age < 8.5) return '上弦の月';
  if (age < 11.5) return '十日夜の月';
  if (age < 13.5) return '十三夜';
  if (age < 16) return '満月';
  if (age < 18) return '立待月';
  if (age < 21) return '寝待月';
  if (age < 23.5) return '下弦の月';
  return '有明月';
}

function MoonSvg({ age }: { age: number }) {
  const p = age / SYNODIC; // 0=新月, 0.5=満月
  const r = 46;
  const rx = Math.abs(Math.cos(p * 2 * Math.PI)) * r;
  const waxing = p < 0.5;
  // 光っている側の半円 + 楕円で欠けを表す
  const lit = waxing
    ? `M50 ${50 - r} A${r} ${r} 0 0 1 50 ${50 + r} A${rx} ${r} 0 0 ${p < 0.25 ? 0 : 1} 50 ${50 - r}`
    : `M50 ${50 - r} A${r} ${r} 0 0 0 50 ${50 + r} A${rx} ${r} 0 0 ${p < 0.75 ? 0 : 1} 50 ${50 - r}`;
  return (
    <svg viewBox="0 0 100 100" className="mt-svg" style={{ maxHeight: '60cqmin' }}>
      <circle cx="50" cy="50" r={r} fill="#2b2f45" />
      <path d={lit} fill="#ffe9a8" />
    </svg>
  );
}

export function MoonTile() {
  const size = useTileSize();
  const now = useNow(10 * 60_000);
  const age = moonAge(now);
  const toFull = (14.77 - age + SYNODIC) % SYNODIC;
  const toNew = SYNODIC - age;
  return (
    <div className="mt">
      <Head icon="🌙" title="月齢" sub={`${age.toFixed(1)}`} />
      <div className="mt-center">
        <MoonSvg age={age} />
        <div className="mt-strong">{moonName(age)}</div>
        {atLeast(size.size, 'm') && (
          <div className="mt-faint">
            満月まで{Math.round(toFull)}日・新月まで{Math.round(toNew)}日
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 日の出・日の入り
// ---------------------------------------------------------------------------

export function SunTile() {
  const size = useTileSize();
  const now = useNow(60_000);
  const { data } = useWeather();
  if (!data?.daily?.sunrise?.length) return <div className="mt-center mt-sub">読み込み中…</div>;
  const rise = Date.parse(data.daily.sunrise[0]);
  const set = Date.parse(data.daily.sunset[0]);
  const len = set - rise;
  const p = Math.min(1, Math.max(0, (now - rise) / len));
  const up = now >= rise && now <= set;
  const tomorrowRise = data.daily.sunrise[1] ? Date.parse(data.daily.sunrise[1]) : null;
  const angle = Math.PI * (1 - p);
  const sx = 50 + Math.cos(angle) * 40;
  const sy = 52 - Math.sin(angle) * 40;
  return (
    <div className="mt">
      <Head icon="🌅" title="日の出・日の入り" sub={`昼の長さ ${Math.floor(len / 3600_000)}時間${Math.round((len % 3600_000) / 60_000)}分`} />
      {atLeast(size.size, 's') && (
        <svg viewBox="0 0 100 58" className="mt-svg">
          <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="var(--line)" strokeWidth="1.5" strokeDasharray="3 3" />
          <line x1="4" y1="52" x2="96" y2="52" stroke="var(--line)" />
          {up && <circle cx={sx} cy={sy} r="5" fill="#ffb703" />}
        </svg>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
        <div>
          <div className="mt-faint">日の出</div>
          <div className="mt-mid" style={{ fontSize: 'clamp(15px, 9cqmin, 40px)' }}>
            {formatTime(rise)}
          </div>
        </div>
        <div>
          <div className="mt-faint">日の入り</div>
          <div className="mt-mid" style={{ fontSize: 'clamp(15px, 9cqmin, 40px)' }}>
            {formatTime(set)}
          </div>
        </div>
      </div>
      {!up && atLeast(size.size, 'm') && tomorrowRise && now > set && <div className="mt-faint" style={{ textAlign: 'center' }}>明日の日の出 {formatTime(tomorrowRise)}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ストップウォッチ
// ---------------------------------------------------------------------------

const fmtMs = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return `${m > 0 ? `${m}:${pad(s)}` : s}.${pad(cs)}`;
};

export function StopwatchTile() {
  const size = useTileSize();
  const [startAt, setStartAt] = useState<number | null>(null);
  const [acc, setAcc] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const now = useNow(startAt ? 50 : 60_000);
  const elapsed = acc + (startAt ? Math.max(0, now - startAt) : 0);
  const running = startAt !== null;
  const toggle = () => {
    unlockAudio();
    if (running) {
      setAcc(elapsed);
      setStartAt(null);
    } else setStartAt(Date.now());
  };
  const reset = () => {
    setAcc(0);
    setStartAt(running ? Date.now() : null);
    setLaps([]);
  };
  return (
    <div className="mt">
      <Head icon="⏱️" title="ストップウォッチ" />
      <div className="mt-center">
        <div className="mt-big">{fmtMs(elapsed)}</div>
      </div>
      <div className="mt-btns">
        <button type="button" className={`mt-btn is-big ${running ? '' : 'is-primary'}`} onClick={toggle}>
          {running ? 'ストップ' : elapsed ? '再開' : 'スタート'}
        </button>
        {(elapsed > 0 || running) && (
          <button type="button" className="mt-btn is-big" onClick={running ? () => setLaps((l) => [elapsed, ...l].slice(0, 20)) : reset}>
            {running ? 'ラップ' : 'リセット'}
          </button>
        )}
      </div>
      {laps.length > 0 && atLeast(size.size, 'm') && size.height > 260 && (
        <div className="mt-list" style={{ flex: '0 1 auto', maxHeight: '35%' }}>
          {laps.map((l, i) => (
            <div key={i} className="mt-row">
              <span className="mt-grow mt-faint">ラップ {laps.length - i}</span>
              <span>{fmtMs(l - (laps[i + 1] ?? 0))}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 集中タイマー（ポモドーロ）
// ---------------------------------------------------------------------------

export function PomodoroTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const workMin = Math.min(120, Math.max(1, Number(props.work) || 25));
  const breakMin = Math.min(60, Math.max(1, Number(props.rest) || 5));
  const [phase, setPhase] = useState<'work' | 'break'>('work');
  const [endAt, setEndAt] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const now = useNow(endAt ? 250 : 60_000);
  const total = (phase === 'work' ? workMin : breakMin) * 60_000;
  const left = endAt ? Math.max(0, endAt - now) : total;
  const notified = useRef<number | null>(null);

  // 時間になったら音を鳴らして次のフェーズへ
  useEffect(() => {
    if (!endAt || now < endAt || notified.current === endAt) return;
    notified.current = endAt;
    sounds.alarm();
    const next = phase === 'work' ? 'break' : 'work';
    if (phase === 'work') setRound((r) => r + 1);
    setPhase(next);
    setEndAt(Date.now() + (next === 'work' ? workMin : breakMin) * 60_000);
  }, [now, endAt, phase, workMin, breakMin]);

  const p = 1 - left / total;
  const r = 44;
  const c = 2 * Math.PI * r;
  const color = phase === 'work' ? '#ef476f' : '#06d6a0';
  return (
    <div className="mt">
      <Head icon="🍅" title="集中タイマー" sub={round ? `${round}回 完了` : undefined} />
      <div className="mt-center" style={{ position: 'relative' }}>
        <svg viewBox="0 0 100 100" className="mt-svg" style={{ maxHeight: '100%' }}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--chip-bg)" strokeWidth="7" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 50 50)" />
          <text x="50" y="47" textAnchor="middle" style={{ fill: 'var(--text-1)', fontSize: 20, fontWeight: 800 }}>
            {Math.floor(left / 60_000)}:{pad(Math.floor((left % 60_000) / 1000))}
          </text>
          <text x="50" y="64" textAnchor="middle" style={{ fontSize: 9 }}>
            {phase === 'work' ? '集中' : '休けい'}
          </text>
        </svg>
      </div>
      {atLeast(size.size, 's') && (
        <div className="mt-btns">
          <button
            type="button"
            className={`mt-btn ${endAt ? '' : 'is-primary'}`}
            onClick={() => {
              unlockAudio();
              setEndAt(endAt ? null : Date.now() + left);
            }}
          >
            {endAt ? '一時停止' : left < total ? '再開' : 'スタート'}
          </button>
          {(endAt || left < total) && (
            <button
              type="button"
              className="mt-btn"
              onClick={() => {
                setEndAt(null);
                setPhase('work');
              }}
            >
              リセット
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1週間の予定
// ---------------------------------------------------------------------------

export function WeekEventsTile() {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const { configured, data } = useCalendarEvents();
  if (!configured) return <div className="mt-center mt-sub">設定 → カレンダー で TimeTree か iCal を登録すると表示されます</div>;
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
  const columns = size.width > size.height * 1.3;
  const eventsOf = (d: Date) => {
    const s = d.getTime();
    const e = s + 86400_000;
    return (data?.events ?? []).filter((ev) => ev.start < e && ev.end > s).sort((a, b) => a.start - b.start);
  };
  return (
    <div className="mt">
      <Head icon="🗓️" title="1週間の予定" />
      <div className="mt-grid" style={columns ? { gridTemplateColumns: 'repeat(7, 1fr)' } : { gridTemplateRows: 'repeat(7, auto)', overflowY: 'auto' }}>
        {days.map((d, i) => {
          const evs = eventsOf(d);
          const hol = holidayName(d);
          const dow = d.getDay();
          const color = hol || dow === 0 ? 'var(--sun, #ef476f)' : dow === 6 ? '#4cc9f0' : undefined;
          return (
            <div key={i} className="mt-cell" style={{ justifyContent: 'flex-start', alignItems: columns ? 'stretch' : 'flex-start', flexDirection: columns ? 'column' : 'row', gap: '0.4em', ...(i === 0 ? { outline: '2px solid var(--accent)' } : {}) }}>
              <div className="mt-strong" style={{ color, flex: 'none', minWidth: columns ? undefined : '4.2em', textAlign: columns ? 'center' : 'left' }}>
                {d.getDate()}
                <small>（{WEEKDAYS[dow]}）</small>
              </div>
              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.2em', fontSize: '0.8em', textAlign: 'left' }}>
                {evs.slice(0, columns ? 4 : 3).map((ev) => (
                  <div key={ev.id} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', borderLeft: `3px solid ${ev.color || 'var(--accent)'}`, paddingLeft: '0.3em' }}>
                    {!ev.allDay && <span className="mt-faint">{formatTime(ev.start)} </span>}
                    {ev.title}
                  </div>
                ))}
                {evs.length > (columns ? 4 : 3) && <div className="mt-faint">ほか{evs.length - (columns ? 4 : 3)}件</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
