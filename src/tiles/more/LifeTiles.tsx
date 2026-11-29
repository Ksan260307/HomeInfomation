import { useState, type FormEvent } from 'react';
import { atLeast, useTileSize } from '../../components/tileKit';
import { BOUSAI_ITEMS, BOUSAI_TIPS, MENU_IDEAS, SEASONAL } from '../../data/moreData';
import { useNow } from '../../hooks/useNow';
import { sharedKey, useDailyShared, useShared } from '../../hooks/useShared';
import { daysBetween, holidayName, toYmd } from '../../lib/holidays';
import { sounds, unlockAudio } from '../../lib/sound';
import { WEEKDAYS, formatTime, garbageOn, upcomingAnniversaries } from '../../lib/utils';
import { weatherInfo } from '../../lib/weatherCodes';
import { useApp } from '../../state/store';
import type { TileComponentProps } from '../types';
import { Head, hashString, round, splitList, useCalendarEvents, useWeather } from './common';
import './more.css';

const uid = () => Math.random().toString(36).slice(2, 10);
const dayNumber = (d: Date) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400_000 + 0.5);

// ---------------------------------------------------------------------------
// 今日のまとめ
// ---------------------------------------------------------------------------

export function TodaySummaryTile() {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const { data: wx } = useWeather();
  const rules = useApp((s) => s.settings.garbage.rules);
  const annivs = useApp((s) => s.settings.anniversaries.items);
  const { configured, data: cal } = useCalendarEvents();
  const garbage = garbageOn(now, rules);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const events = (cal?.events ?? []).filter((e) => e.start < start + 86400_000 && e.end > start).sort((a, b) => a.start - b.start);
  const anniv = upcomingAnniversaries(annivs, now)[0];
  const hol = holidayName(now);
  const w = wx ? weatherInfo(wx.current.weather_code, wx.current.is_day === 1) : null;
  const rows: { icon: string; text: string }[] = [];
  if (w && wx) rows.push({ icon: w.icon, text: `${w.label} ${round(wx.current.temperature_2m)}°（${round(wx.daily.temperature_2m_max[0])}° / ${round(wx.daily.temperature_2m_min[0])}°）☔${wx.daily.precipitation_probability_max[0] ?? 0}%` });
  if (garbage.length) rows.push({ icon: '🗑️', text: `今日は ${garbage.map((g) => `${g.icon}${g.name}`).join('・')} の日` });
  if (configured) rows.push({ icon: '📅', text: events.length ? `予定 ${events.length}件：${events[0].allDay ? '' : `${formatTime(events[0].start)} `}${events[0].title}` : '今日の予定はありません' });
  if (anniv && anniv.daysLeft <= 30) rows.push({ icon: anniv.item.icon || '🎉', text: anniv.daysLeft === 0 ? `今日は ${anniv.item.name}！` : `${anniv.item.name}まで あと${anniv.daysLeft}日` });
  return (
    <div className="mt">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5em', flexWrap: 'wrap' }}>
        <span className="mt-mid" style={{ fontSize: 'clamp(18px, 9cqmin, 40px)' }}>
          {now.getMonth() + 1}月{now.getDate()}日（{WEEKDAYS[now.getDay()]}）
        </span>
        {hol && <span className="chip chip--sun">{hol}</span>}
      </div>
      <div className="mt-list">
        {rows.slice(0, atLeast(size.size, 'm') ? 6 : 2).map((r) => (
          <div key={r.text} className="mt-row">
            <span>{r.icon}</span>
            <span className="mt-grow" style={{ whiteSpace: 'normal' }}>
              {r.text}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 旬の食材
// ---------------------------------------------------------------------------

export function SeasonalTile() {
  const size = useTileSize();
  const now = new Date(useNow(3600_000));
  const m = now.getMonth() + 1;
  const s = SEASONAL[m];
  const groups = [
    { icon: '🥬', label: '野菜', items: s.veg },
    { icon: '🍎', label: '果物', items: s.fruit },
    { icon: '🐟', label: '魚介', items: s.fish },
  ];
  const max = atLeast(size.size, 'l') ? 6 : atLeast(size.size, 'm') ? 4 : 2;
  return (
    <div className="mt">
      <Head icon="🧺" title={`${m}月が旬の食材`} />
      <div className="mt-list" style={{ justifyContent: 'center' }}>
        {groups.map((g) => (
          <div key={g.label} style={{ display: 'flex', gap: '0.4em', alignItems: 'center', flexWrap: 'wrap' }}>
            <span title={g.label}>{g.icon}</span>
            {g.items.slice(0, max).map((x) => (
              <span key={x} className="chip">
                {x}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 献立アイデア
// ---------------------------------------------------------------------------

export function MenuIdeaTile() {
  const size = useTileSize();
  const now = new Date(useNow(3600_000));
  const [shift, setShift] = useState(0);
  const base = hashString(toYmd(now)) + shift * 7919;
  const count = atLeast(size.size, 'm') ? 3 : 1;
  const picks = Array.from({ length: count }, (_, i) => MENU_IDEAS[(base + i * 37) % MENU_IDEAS.length]);
  return (
    <div className="mt">
      <Head icon="🍳" title="今日の献立アイデア" />
      <div className="mt-list" style={{ justifyContent: 'center' }}>
        {picks.map(([emoji, name, kind], i) => (
          <div key={`${name}${i}`} className="mt-row mt-pop" style={count === 1 ? { flexDirection: 'column', background: 'none' } : undefined}>
            <span style={{ fontSize: count === 1 ? 'clamp(24px, 22cqmin, 90px)' : '1.4em' }}>{emoji}</span>
            <span className="mt-grow mt-strong">{name}</span>
            {count > 1 && <span className="mt-faint">{kind}</span>}
          </div>
        ))}
      </div>
      {atLeast(size.size, 's') && (
        <div className="mt-btns">
          <button type="button" className="mt-btn" onClick={() => setShift((s) => s + 1)}>
            🔄 ほかの案
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 今週の献立（家族で共有）
// ---------------------------------------------------------------------------

export function MealPlanTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const [plan, setPlan] = useShared<Record<string, string>>(sharedKey('mealPlan', props.shareId), {});
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const days = Array.from({ length: atLeast(size.size, 'm') ? 7 : 3 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
  const save = (key: string, value: string) => {
    const limit = toYmd(new Date(now.getTime() - 14 * 86400_000));
    setPlan((cur) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(cur)) if (k >= limit && v) next[k] = v;
      if (value.trim()) next[key] = value.trim().slice(0, 60);
      else delete next[key];
      return next;
    });
    setEditing(null);
  };
  return (
    <div className="mt">
      <Head icon="🍽️" title="今週の献立" sub="タップで入力" />
      <div className="mt-list">
        {days.map((d) => {
          const key = toYmd(d);
          const isToday = key === toYmd(now);
          return (
            <div key={key} className="mt-row" style={isToday ? { outline: '2px solid var(--accent)' } : undefined}>
              <span className="mt-strong" style={{ flex: 'none', minWidth: '3.6em', color: d.getDay() === 0 ? '#ef476f' : d.getDay() === 6 ? '#4cc9f0' : undefined }}>
                {isToday ? '今日' : `${d.getDate()}日`}
                <small>（{WEEKDAYS[d.getDay()]}）</small>
              </span>
              {editing === key ? (
                <form
                  className="mt-form"
                  style={{ flex: 1 }}
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    save(key, text);
                  }}
                >
                  <input className="input" autoFocus value={text} placeholder="例: カレーライス" onChange={(e) => setText(e.target.value)} onBlur={() => save(key, text)} />
                </form>
              ) : (
                <button
                  type="button"
                  className="mt-grow"
                  style={{ all: 'unset', flex: 1, minWidth: 0, cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  onClick={() => {
                    setText(plan[key] ?? '');
                    setEditing(key);
                  }}
                >
                  {plan[key] || <span className="mt-faint">未定</span>}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 習慣トラッカー
// ---------------------------------------------------------------------------

export function streakOf(days: string[], today: Date): number {
  const set = new Set(days);
  let n = 0;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!set.has(toYmd(d))) d.setDate(d.getDate() - 1); // 今日まだでも昨日までの連続は数える
  while (set.has(toYmd(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function HabitTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const habits = splitList(props.habits, '🏃 運動, 📖 読書, 💤 早寝');
  const [log, setLog] = useShared<Record<string, string[]>>(sharedKey('habit', props.shareId), {});
  const days = Array.from({ length: atLeast(size.size, 'm') && size.width > 300 ? 7 : 3 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (atLeast(size.size, 'm') && size.width > 300 ? 6 : 2) + i));
  const toggle = (h: string, key: string) => {
    unlockAudio();
    const limit = toYmd(new Date(now.getTime() - 60 * 86400_000));
    if (!(log[h] ?? []).includes(key)) sounds.tap();
    setLog((cur) => {
      const list = (cur[h] ?? []).filter((d) => d >= limit);
      const on = list.includes(key);
      return { ...cur, [h]: on ? list.filter((d) => d !== key) : [...list, key] };
    });
  };
  return (
    <div className="mt">
      <Head icon="🔥" title="習慣トラッカー" />
      <div className="mt-list">
        {habits.map((h) => (
          <div key={h} className="mt-row">
            <span className="mt-grow mt-strong">{h}</span>
            {atLeast(size.size, 'm') && <span className="mt-faint">🔥{streakOf(log[h] ?? [], now)}</span>}
            {days.map((d) => {
              const key = toYmd(d);
              const on = (log[h] ?? []).includes(key);
              const isToday = key === toYmd(now);
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`${h} ${d.getDate()}日`}
                  aria-pressed={on}
                  onClick={() => toggle(h, key)}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    width: '1.7em',
                    height: '1.7em',
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: '0.8em',
                    background: on ? 'var(--accent)' : 'transparent',
                    color: on ? 'var(--accent-contrast)' : 'var(--text-3)',
                    border: `2px solid ${isToday ? 'var(--accent)' : 'var(--line)'}`,
                  }}
                >
                  {on ? '✓' : WEEKDAYS[d.getDay()]}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 前回からの日数（フィルター掃除・シーツ交換など）
// ---------------------------------------------------------------------------

interface LastDoneItem {
  id: string;
  name: string;
  last: number;
  /** 目安の間隔（日）。0 なら目安なし */
  cycle: number;
}

export function LastDoneTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = useNow(60_000);
  const [items, setItems] = useShared<LastDoneItem[]>(sharedKey('lastDone', props.shareId), [
    { id: 'a', name: '🛏️ シーツ交換', last: Date.now() - 5 * 86400_000, cycle: 7 },
    { id: 'b', name: '🌬️ エアコンのフィルター', last: Date.now() - 20 * 86400_000, cycle: 14 },
    { id: 'c', name: '🪥 歯ブラシ交換', last: Date.now() - 10 * 86400_000, cycle: 30 },
  ]);
  const [name, setName] = useState('');
  const [cycle, setCycle] = useState('');
  const today = toYmd(new Date(now));
  const daysSince = (t: number) => daysBetween(toYmd(new Date(t)), today);
  const sorted = [...items].sort((a, b) => (b.cycle ? daysSince(b.last) / b.cycle : 0) - (a.cycle ? daysSince(a.last) / a.cycle : 0));
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setItems((cur) => [...cur, { id: uid(), name: name.trim().slice(0, 30), last: Date.now(), cycle: Math.max(0, Math.min(365, Number(cycle) || 0)) }].slice(0, 30));
    setName('');
    setCycle('');
  };
  return (
    <div className="mt">
      <Head icon="🔁" title="前回からの日数" sub="タップで「今日やった」" />
      <div className="mt-list">
        {sorted.map((it) => {
          const d = daysSince(it.last);
          const over = it.cycle > 0 && d >= it.cycle;
          return (
            <div key={it.id} className="mt-row" style={over ? { background: 'color-mix(in srgb, #ef476f 22%, transparent)' } : undefined}>
              <button type="button" style={{ all: 'unset', cursor: 'pointer', flex: 1, minWidth: 0, display: 'flex', gap: '0.5em', alignItems: 'center' }} onClick={() => setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, last: Date.now() } : x)))}>
                <span className="mt-grow">{it.name}</span>
                <span className="mt-strong" style={{ color: over ? '#ef476f' : undefined }}>
                  {d === 0 ? '今日' : `${d}日前`}
                </span>
              </button>
              {atLeast(size.size, 'm') && (
                <button type="button" aria-label={`${it.name}を削除`} style={{ all: 'unset', cursor: 'pointer', color: 'var(--text-3)' }} onClick={() => setItems((cur) => cur.filter((x) => x.id !== it.id))}>
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>
      {atLeast(size.size, 'm') && size.height > 260 && (
        <form className="mt-form" onSubmit={add}>
          <input className="input" style={{ flex: 2 }} value={name} placeholder="追加（例: 換気扇そうじ）" onChange={(e) => setName(e.target.value)} />
          <input className="input" style={{ flex: 1 }} value={cycle} inputMode="numeric" placeholder="目安日数" onChange={(e) => setCycle(e.target.value.replace(/\D/g, ''))} />
          <button type="submit" className="mt-btn is-primary">
            追加
          </button>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// お薬チェック / 水分補給 / カウンター
// ---------------------------------------------------------------------------

export function MedicineTile({ props }: TileComponentProps) {
  const now = useNow(60_000);
  const slots = splitList(props.slots, '🌅 朝, ☀️ 昼, 🌙 夜');
  const [taken, setTaken] = useDailyShared<Record<string, number>>(sharedKey('medicine', props.shareId), {}, now);
  const doneCount = slots.filter((s) => taken[s]).length;
  return (
    <div className="mt">
      <Head icon="💊" title={String(props.title || 'お薬チェック')} sub={`${doneCount}/${slots.length}`} />
      <div className="mt-grid" style={{ gridTemplateColumns: `repeat(${Math.min(slots.length, 4)}, 1fr)` }}>
        {slots.map((s) => {
          const t = taken[s];
          return (
            <button
              key={s}
              type="button"
              className={`mt-cell ${t ? 'mt-pop' : ''}`}
              style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', borderRadius: 'var(--radius-sm)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.2em', background: t ? 'color-mix(in srgb, var(--accent) 30%, transparent)' : 'var(--chip-bg)' }}
              aria-pressed={!!t}
              onClick={() => {
                unlockAudio();
                if (!t) sounds.tap();
                setTaken((cur) => {
                  const next = { ...cur };
                  if (next[s]) delete next[s];
                  else next[s] = Date.now();
                  return next;
                });
              }}
            >
              <span className="mt-strong">{s}</span>
              <span style={{ fontSize: '1.4em' }}>{t ? '✅' : '⬜'}</span>
              {t && <span className="mt-faint">{formatTime(t)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function WaterTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = useNow(60_000);
  const goal = Math.min(20, Math.max(1, Number(props.goal) || 8));
  const [count, setCount] = useDailyShared<number>(sharedKey('water', props.shareId), 0, now);
  const done = count >= goal;
  return (
    <div className="mt">
      <Head icon="💧" title="水分補給" sub={`目標 ${goal}杯`} />
      <div className="mt-center">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.15em', fontSize: atLeast(size.size, 'm') ? '1.5em' : '1em', maxWidth: '100%' }}>
          {Array.from({ length: goal }, (_, i) => (
            <span key={i} style={{ opacity: i < count ? 1 : 0.2 }}>
              🥛
            </span>
          ))}
        </div>
        <div className="mt-mid">
          {count}
          <small className="mt-faint"> / {goal}杯</small>
        </div>
        {done && <div className="mt-strong mt-pop">🎉 達成！</div>}
      </div>
      <div className="mt-btns">
        <button type="button" className="mt-btn" disabled={count === 0} onClick={() => setCount((c) => Math.max(0, c - 1))}>
          −
        </button>
        <button
          type="button"
          className="mt-btn is-primary"
          onClick={() => {
            unlockAudio();
            sounds.tap();
            setCount((c) => Math.min(99, c + 1));
          }}
        >
          ＋1杯
        </button>
      </div>
    </div>
  );
}

export function CounterTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const step = Math.max(1, Number(props.step) || 1);
  const [n, setN] = useShared<number>(sharedKey('counter', props.shareId), 0);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="mt">
      <Head icon="🔢" title={String(props.title || 'カウンター')} />
      <div className="mt-center">
        <div className="mt-big">{n}</div>
      </div>
      <div className="mt-btns">
        <button type="button" className="mt-btn is-big" onClick={() => setN((v) => v - step)}>
          −
        </button>
        <button
          type="button"
          className="mt-btn is-big is-primary"
          onClick={() => {
            unlockAudio();
            sounds.tap();
            setN((v) => v + step);
          }}
        >
          ＋
        </button>
        {atLeast(size.size, 's') &&
          (confirm ? (
            <button
              type="button"
              className="mt-btn"
              style={{ color: '#ef476f' }}
              onClick={() => {
                setN(0);
                setConfirm(false);
              }}
            >
              0にする？
            </button>
          ) : (
            <button type="button" className="mt-btn" onClick={() => setConfirm(true)}>
              リセット
            </button>
          ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 期限リスト（賞味期限・提出物など）
// ---------------------------------------------------------------------------

interface ExpiryItem {
  id: string;
  name: string;
  date: string;
}

export function ExpiryTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const [items, setItems] = useShared<ExpiryItem[]>(sharedKey('expiry', props.shareId), []);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const today = toYmd(now);
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    setItems((cur) => [...cur, { id: uid(), name: name.trim().slice(0, 30), date }].slice(-50));
    setName('');
    setDate('');
  };
  return (
    <div className="mt">
      <Head icon="⏰" title={String(props.title || '期限リスト')} sub={`${items.length}件`} />
      <div className="mt-list">
        {sorted.map((it) => {
          const left = daysBetween(today, it.date);
          const color = left < 0 ? '#9b2226' : left <= 1 ? '#ef476f' : left <= 3 ? '#f28c28' : undefined;
          return (
            <div key={it.id} className="mt-row">
              <span className="mt-grow">{it.name}</span>
              <span className="mt-strong" style={{ color }}>
                {left < 0 ? `${-left}日過ぎ` : left === 0 ? '今日まで' : `あと${left}日`}
              </span>
              <button type="button" aria-label={`${it.name}を削除`} style={{ all: 'unset', cursor: 'pointer', color: 'var(--text-3)' }} onClick={() => setItems((cur) => cur.filter((x) => x.id !== it.id))}>
                ✕
              </button>
            </div>
          );
        })}
        {!items.length && <div className="mt-sub">賞味期限や提出物の期限を登録できます</div>}
      </div>
      {atLeast(size.size, 'm') && size.height > 220 && (
        <form className="mt-form" onSubmit={add}>
          <input className="input" style={{ flex: 2 }} value={name} placeholder="例: 牛乳" onChange={(e) => setName(e.target.value)} />
          <input className="input" style={{ flex: 2 }} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="submit" className="mt-btn is-primary">
            追加
          </button>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 在宅ボード
// ---------------------------------------------------------------------------

export const PRESENCE = [
  { icon: '🏠', label: '家' },
  { icon: '🏢', label: '仕事' },
  { icon: '🏫', label: '学校・園' },
  { icon: '🚶', label: 'おでかけ' },
  { icon: '🌙', label: 'おやすみ' },
];

export function PresenceTile({ props }: TileComponentProps) {
  const now = useNow(60_000);
  const members = splitList(props.members, 'パパ, ママ, こども');
  const [state, setState] = useShared<Record<string, { s: number; at: number }>>(sharedKey('presence', props.shareId), {});
  return (
    <div className="mt">
      <Head icon="🏡" title="いまどこ？" sub="タップで切り替え" />
      <div className="mt-grid" style={{ gridTemplateColumns: `repeat(${Math.min(members.length, 4)}, 1fr)` }}>
        {members.map((m) => {
          const cur = state[m] ?? { s: 0, at: 0 };
          const p = PRESENCE[cur.s % PRESENCE.length];
          return (
            <button
              key={m}
              type="button"
              className="mt-cell"
              style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', borderRadius: 'var(--radius-sm)', background: 'var(--chip-bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.15em', minWidth: 0 }}
              onClick={() => setState((all) => ({ ...all, [m]: { s: ((all[m]?.s ?? 0) + 1) % PRESENCE.length, at: Date.now() } }))}
            >
              <span style={{ fontSize: 'clamp(20px, 12cqmin, 60px)' }}>{p.icon}</span>
              <span className="mt-strong" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m}
              </span>
              <span className="mt-faint">{p.label}</span>
              {cur.at > 0 && now - cur.at < 12 * 3600_000 && <span className="mt-faint" style={{ fontSize: '0.65em' }}>{formatTime(cur.at)}〜</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 家事当番（日替わりローテーション）
// ---------------------------------------------------------------------------

export function choreAssignments(chores: string[], members: string[], date: Date) {
  const n = dayNumber(date);
  return chores.map((c, i) => ({ chore: c, member: members.length ? members[(i + n) % members.length] : '' }));
}

export function ChoresTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(60_000));
  const chores = splitList(props.chores, '🍽️ 皿洗い, 🧺 洗濯, 🗑️ ゴミ出し, 🛁 お風呂そうじ');
  const members = splitList(props.members, 'パパ, ママ');
  const today = choreAssignments(chores, members, now);
  const tomorrow = choreAssignments(chores, members, new Date(now.getTime() + 86400_000));
  const showTomorrow = atLeast(size.size, 'm') && size.width > 320;
  return (
    <div className="mt">
      <Head icon="🧹" title="家事当番" sub={showTomorrow ? '今日 / 明日' : '今日'} />
      <div className="mt-list">
        {today.map((a, i) => (
          <div key={a.chore} className="mt-row">
            <span className="mt-grow">{a.chore}</span>
            <span className="mt-strong">{a.member}</span>
            {showTomorrow && <span className="mt-faint">→ {tomorrow[i].member}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 緊急連絡先
// ---------------------------------------------------------------------------

export const DEFAULT_CONTACTS = '🚓 警察:110, 🚒 救急・消防:119, 👶 こども医療相談:#8000, 🏥 救急安心センター:#7119, 📞 災害用伝言ダイヤル:171';

export function parseContacts(v: unknown): { name: string; tel: string }[] {
  return splitList(v, DEFAULT_CONTACTS)
    .map((s) => {
      const m = s.match(/^(.*?)[:：]\s*([#+\d][\d\s-]*)$/);
      return m ? { name: m[1].trim(), tel: m[2].replace(/\s/g, '') } : null;
    })
    .filter((x): x is { name: string; tel: string } => !!x);
}

export function ContactsTile({ props }: TileComponentProps) {
  const list = parseContacts(props.contacts);
  return (
    <div className="mt">
      <Head icon="🆘" title="緊急連絡先" />
      <div className="mt-list">
        {list.map((c) => (
          <a key={c.name + c.tel} className="mt-row" href={`tel:${c.tel.replace('#', '%23')}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className="mt-grow">{c.name}</span>
            <span className="mt-strong" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {c.tel}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 防災チェック
// ---------------------------------------------------------------------------

export function BousaiTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const now = new Date(useNow(3600_000));
  const items = splitList(props.items, BOUSAI_ITEMS.join(','));
  const [state, setState] = useShared<{ checked: string[]; at: number }>(sharedKey('bousai', props.shareId), { checked: [], at: 0 });
  const done = items.filter((i) => state.checked.includes(i)).length;
  const tip = BOUSAI_TIPS[dayNumber(now) % BOUSAI_TIPS.length];
  const stale = state.at > 0 && now.getTime() - state.at > 180 * 86400_000;
  return (
    <div className="mt">
      <Head icon="⛑️" title="防災チェック" sub={`${done}/${items.length}`} />
      <div className="mt-bar" style={{ flex: 'none' }}>
        <span style={{ width: `${(done / Math.max(1, items.length)) * 100}%` }} />
      </div>
      {stale && <div className="mt-faint" style={{ color: '#f28c28' }}>最後の点検から半年以上たちました。中身を見直しましょう</div>}
      {atLeast(size.size, 'm') ? (
        <div className="mt-list">
          {items.map((it) => {
            const on = state.checked.includes(it);
            return (
              <button
                key={it}
                type="button"
                className={`mt-check ${on ? 'is-done' : ''}`}
                onClick={() => setState((cur) => ({ checked: on ? cur.checked.filter((x) => x !== it) : [...cur.checked, it], at: Date.now() }))}
              >
                <span className="mt-box">{on ? '✓' : ''}</span>
                <span className="mt-grow">{it}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-center mt-sub">{tip}</div>
      )}
      {atLeast(size.size, 'l') && <div className="mt-faint">💡 {tip}</div>}
    </div>
  );
}
