import type { CSSProperties } from 'react';
import type { QuakeResponse } from '../../../shared/types';
import { Skeleton, atLeast, useTileSize } from '../../components/tileKit';
import { useNow } from '../../hooks/useNow';
import { useRemote } from '../../hooks/useRemote';
import { toYmd } from '../../lib/holidays';
import { WEEKDAYS, formatTime, relativeTime } from '../../lib/utils';
import { weatherInfo } from '../../lib/weatherCodes';
import { Head, hourIndex, round, useWeather, type WeatherData } from './common';
import './more.css';

const lv = (color: string) => ({ '--lv': color }) as CSSProperties;

function Loading() {
  return <Skeleton lines={3} />;
}

// ---------------------------------------------------------------------------
// 紫外線
// ---------------------------------------------------------------------------

export function uvLevel(uv: number) {
  if (uv < 3) return { label: '弱い', color: '#3a9d23', advice: '特に対策はいりません' };
  if (uv < 6) return { label: '中程度', color: '#e0a800', advice: '日中は帽子や日焼け止めを' };
  if (uv < 8) return { label: '強い', color: '#f28c28', advice: '日焼け止め・帽子・日陰を活用' };
  if (uv < 11) return { label: '非常に強い', color: '#d7263d', advice: '日中の外出はなるべく控えめに' };
  return { label: '極端に強い', color: '#8e44ad', advice: '日中の外出はできるだけ避けて' };
}

interface AirData {
  current?: { pm2_5?: number; pm10?: number; dust?: number; uv_index?: number };
  hourly?: { time: string[]; pm2_5: (number | null)[]; dust: (number | null)[] };
}

export function UvTile() {
  const size = useTileSize();
  const { data } = useWeather();
  const { data: air } = useRemote<AirData>('/air', 30 * 60_000);
  if (!data) return <Loading />;
  const max = data.daily.uv_index_max?.[0] ?? 0;
  const now = air?.current?.uv_index;
  const l = uvLevel(max);
  return (
    <div className="mt">
      <Head icon="🧴" title="紫外線" sub="今日の最大" />
      <div className="mt-center">
        <div className="mt-big" style={{ color: l.color }}>
          {round(max)}
        </div>
        <span className="mt-level" style={lv(l.color)}>
          {l.label}
        </span>
        {atLeast(size.size, 'm') && <div className="mt-sub">{l.advice}</div>}
        {atLeast(size.size, 'm') && now != null && <div className="mt-faint">いまの UV {now.toFixed(1)}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 大気の状態（PM2.5・黄砂）
// ---------------------------------------------------------------------------

export function pm25Level(v: number) {
  if (v <= 15) return { label: '良い', color: '#3a9d23' };
  if (v <= 35) return { label: 'ふつう', color: '#2a9d8f' };
  if (v <= 70) return { label: 'やや多い', color: '#f28c28' };
  return { label: '多い（外出注意）', color: '#d7263d' };
}

export function AirTile() {
  const size = useTileSize();
  const now = useNow(10 * 60_000);
  const { data, error } = useRemote<AirData>('/air', 30 * 60_000);
  if (!data) return error ? <div className="mt-center mt-sub">取得できません</div> : <Loading />;
  const pm = data.current?.pm2_5 ?? 0;
  const dust = data.current?.dust ?? 0;
  const l = pm25Level(pm);
  const nd = new Date(now);
  const nowKey = `${toYmd(nd)}T${String(nd.getHours()).padStart(2, '0')}`;
  const start = Math.max(0, data.hourly?.time.findIndex((t) => t >= nowKey) ?? 0);
  const next = (data.hourly?.pm2_5 ?? []).slice(start, start + 24).filter((x): x is number => x != null);
  const peak = next.length ? Math.max(...next) : pm;
  const dustLabel = dust >= 50 ? '黄砂 多め' : dust >= 20 ? '黄砂 少し' : '黄砂 なし';
  return (
    <div className="mt">
      <Head icon="😷" title="PM2.5・黄砂" />
      <div className="mt-center">
        <div>
          <span className="mt-big" style={{ color: l.color }}>
            {round(pm)}
          </span>
          <span className="mt-faint"> μg/m³</span>
        </div>
        <span className="mt-level" style={lv(l.color)}>
          PM2.5 {l.label}
        </span>
        {atLeast(size.size, 'm') && (
          <div className="mt-btns">
            <span className={`chip ${dust >= 20 ? 'chip--sun' : ''}`}>{dustLabel}</span>
            <span className="chip">24時間の最大 {round(peak)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 洗濯指数
// ---------------------------------------------------------------------------

/** 日中（9〜15時）の天気から洗濯物の乾きやすさ（0〜100）を求める */
export function laundryScore(data: WeatherData, dayOffset: number): number | null {
  const h = data.hourly;
  const day = data.daily.time[dayOffset];
  if (!day) return null;
  const idx = h.time.map((t, i) => [t, i] as const).filter(([t]) => t.startsWith(day) && Number(t.slice(11, 13)) >= 9 && Number(t.slice(11, 13)) <= 15).map(([, i]) => i);
  if (!idx.length) return null;
  const avg = (arr: number[] | undefined) => (arr ? idx.reduce((s, i) => s + (arr[i] ?? 0), 0) / idx.length : 0);
  const pop = avg(h.precipitation_probability);
  const rh = avg(h.relative_humidity_2m) || 60;
  const wind = avg(h.wind_speed_10m);
  const temp = avg(h.temperature_2m);
  const maxPop = Math.max(...idx.map((i) => h.precipitation_probability[i] ?? 0));
  let score = 100 - pop * 1.1 - Math.max(0, rh - 45) * 0.9 + Math.min(wind, 6) * 3 + (temp - 15) * 1.3;
  if (maxPop >= 50) score = Math.min(score, 22);
  return Math.round(Math.min(100, Math.max(0, score)));
}

export function laundryLevel(score: number) {
  if (score >= 80) return { emoji: '👕☀️', label: '大変よく乾く', color: '#3a9d23' };
  if (score >= 60) return { emoji: '👕', label: 'よく乾く', color: '#2a9d8f' };
  if (score >= 40) return { emoji: '🧺', label: '乾く（厚手は部屋干し）', color: '#e0a800' };
  if (score >= 20) return { emoji: '🌥️', label: '乾きにくい', color: '#f28c28' };
  return { emoji: '🏠', label: '部屋干しがおすすめ', color: '#6c757d' };
}

export function LaundryTile() {
  const size = useTileSize();
  const now = new Date(useNow(10 * 60_000));
  const { data } = useWeather();
  if (!data) return <Loading />;
  const tomorrow = now.getHours() >= 15;
  const score = laundryScore(data, tomorrow ? 1 : 0);
  if (score == null) return <div className="mt-center mt-sub">データがありません</div>;
  const l = laundryLevel(score);
  return (
    <div className="mt">
      <Head icon="👕" title="洗濯指数" sub={tomorrow ? '明日' : '今日'} />
      <div className="mt-center">
        <div className="mt-emoji" style={{ fontSize: 'clamp(24px, 20cqmin, 110px)' }}>
          {l.emoji}
        </div>
        <span className="mt-level" style={lv(l.color)}>
          {l.label}
        </span>
        {atLeast(size.size, 'm') && <div className="mt-faint">指数 {score}（9〜15時の天気から計算）</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 服装アドバイス
// ---------------------------------------------------------------------------

export function clothingFor(maxTemp: number) {
  if (maxTemp >= 28) return { emoji: '🎽', text: '半袖・通気性のよい服で' };
  if (maxTemp >= 24) return { emoji: '👕', text: '半袖でOK。朝晩は薄手の長袖を' };
  if (maxTemp >= 20) return { emoji: '👔', text: '長袖シャツや薄手のカーディガン' };
  if (maxTemp >= 16) return { emoji: '🧶', text: 'セーターや薄手の上着を' };
  if (maxTemp >= 12) return { emoji: '🧥', text: 'ジャケットやトレンチコート' };
  if (maxTemp >= 8) return { emoji: '🧥', text: 'しっかりめのコートを' };
  return { emoji: '🧣', text: 'ダウン・マフラー・手袋で防寒を' };
}

export function ClothingTile() {
  const size = useTileSize();
  const { data } = useWeather();
  if (!data) return <Loading />;
  const max = data.daily.temperature_2m_max[0];
  const min = data.daily.temperature_2m_min[0];
  const pop = data.daily.precipitation_probability_max[0] ?? 0;
  const c = clothingFor(max);
  const notes: string[] = [];
  if (max - min >= 10) notes.push('寒暖差が大きいので脱ぎ着しやすい服で');
  if (pop >= 50) notes.push('雨の予報。傘を忘れずに');
  return (
    <div className="mt">
      <Head icon="👚" title="今日の服装" sub={`${round(max)}° / ${round(min)}°`} />
      <div className="mt-center">
        <div className="mt-emoji" style={{ fontSize: 'clamp(24px, 22cqmin, 110px)' }}>
          {c.emoji}
        </div>
        <div className="mt-strong">{c.text}</div>
        {atLeast(size.size, 'm') && notes.map((n) => <div key={n} className="mt-faint">{n}</div>)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 傘予報（これから12時間の降水確率）
// ---------------------------------------------------------------------------

export function umbrellaVerdict(maxPop: number) {
  if (maxPop >= 60) return { emoji: '☔', label: '傘を持っていこう' };
  if (maxPop >= 30) return { emoji: '🌂', label: '折りたたみ傘があると安心' };
  return { emoji: '😊', label: '傘はいらなそう' };
}

export function UmbrellaTile() {
  const size = useTileSize();
  const now = useNow(10 * 60_000);
  const { data } = useWeather();
  if (!data) return <Loading />;
  const i0 = hourIndex(data, now);
  const hours = Array.from({ length: 12 }, (_, k) => i0 + k).filter((i) => i < data.hourly.time.length);
  const pops = hours.map((i) => data.hourly.precipitation_probability[i] ?? 0);
  const maxPop = Math.max(0, ...pops);
  const v = umbrellaVerdict(maxPop);
  const firstRain = hours.find((i) => (data.hourly.precipitation_probability[i] ?? 0) >= 50);
  const showBars = atLeast(size.size, 's') && size.height > 150;
  return (
    <div className="mt">
      <Head icon="☂️" title="傘予報" sub={`最大 ${maxPop}%`} />
      <div className="mt-center" style={{ flex: showBars ? '0 1 auto' : undefined }}>
        <div className="mt-emoji" style={{ fontSize: 'clamp(22px, 16cqmin, 80px)' }}>
          {v.emoji}
        </div>
        <div className="mt-strong">{v.label}</div>
        {firstRain !== undefined && atLeast(size.size, 'm') && <div className="mt-faint">{Number(data.hourly.time[firstRain].slice(11, 13))}時ごろから雨の可能性</div>}
      </div>
      {showBars && (
        <div style={{ flex: '1 1 auto', minHeight: 40, display: 'grid', gridTemplateColumns: `repeat(${hours.length}, 1fr)`, gap: 3, alignItems: 'end' }}>
          {hours.map((i, k) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: 2 }}>
              <div style={{ width: '100%', height: `${Math.max(4, pops[k])}%`, borderRadius: 4, background: pops[k] >= 50 ? '#4895ef' : 'color-mix(in srgb, #4895ef 45%, transparent)' }} />
              <span className="mt-faint" style={{ fontSize: '0.65em' }}>
                {Number(data.hourly.time[i].slice(11, 13))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 暑さ・寒さ（熱中症・乾燥・ヒートショック）
// ---------------------------------------------------------------------------

/** 暑さ指数（WBGT）の室内推定式（環境省の簡易式） */
export const wbgt = (t: number, rh: number) => 0.725 * t + 0.0368 * rh + 0.00364 * t * rh - 3.246;
/** 不快指数 */
export const discomfort = (t: number, rh: number) => 0.81 * t + 0.01 * rh * (0.99 * t - 14.3) + 46.3;

export function wbgtLevel(v: number) {
  if (v >= 31) return { label: '危険', color: '#9b2226', advice: '外出はなるべく避け、涼しい室内で' };
  if (v >= 28) return { label: '厳重警戒', color: '#d7263d', advice: '激しい運動は中止。こまめに水分を' };
  if (v >= 25) return { label: '警戒', color: '#f28c28', advice: '休けいと水分補給をこまめに' };
  if (v >= 21) return { label: '注意', color: '#e0a800', advice: '運動するときは水分補給を' };
  return { label: 'ほぼ安全', color: '#2a9d8f', advice: '適度に水分をとりましょう' };
}

export function HeatTile() {
  const size = useTileSize();
  const now = useNow(10 * 60_000);
  const { data } = useWeather();
  if (!data) return <Loading />;
  const t = data.current.temperature_2m;
  const rh = data.current.relative_humidity_2m;
  const di = discomfort(t, rh);
  const summer = data.daily.temperature_2m_max[0] >= 22;
  if (summer) {
    const i0 = hourIndex(data, now);
    const todayKey = data.daily.time[0];
    const peak = Math.max(
      wbgt(t, rh),
      ...data.hourly.time.map((tm, i) => (tm.startsWith(todayKey) && i >= i0 ? wbgt(data.hourly.temperature_2m[i], data.hourly.relative_humidity_2m?.[i] ?? rh) : -99)),
    );
    const l = wbgtLevel(peak);
    return (
      <div className="mt">
        <Head icon="🥵" title="熱中症の目安" sub={`いま ${round(t)}° / ${round(rh)}%`} />
        <div className="mt-center">
          <div className="mt-faint">今日の暑さ指数（推定）</div>
          <div className="mt-big" style={{ color: l.color }}>
            {peak.toFixed(0)}
          </div>
          <span className="mt-level" style={lv(l.color)}>
            {l.label}
          </span>
          {atLeast(size.size, 'm') && <div className="mt-sub">{l.advice}</div>}
        </div>
      </div>
    );
  }
  const min = data.daily.temperature_2m_min[0];
  const notes: { emoji: string; text: string }[] = [];
  if (rh < 40) notes.push({ emoji: '💧', text: `空気が乾燥（湿度${round(rh)}%）。加湿とのどのケアを` });
  if (min <= 5) notes.push({ emoji: '🛁', text: 'ヒートショックに注意。脱衣所と浴室を暖かく' });
  if (t <= 3) notes.push({ emoji: '🧊', text: '路面の凍結に注意' });
  if (!notes.length) notes.push({ emoji: '😊', text: '過ごしやすい空気です' });
  return (
    <div className="mt">
      <Head icon="🌡️" title="寒さ・乾燥" sub={`いま ${round(t)}° / ${round(rh)}%`} />
      <div className="mt-list" style={{ justifyContent: 'center' }}>
        {notes.slice(0, atLeast(size.size, 'm') ? 3 : 1).map((n) => (
          <div key={n.text} className="mt-row">
            <span>{n.emoji}</span>
            <span style={{ minWidth: 0 }}>{n.text}</span>
          </div>
        ))}
        {atLeast(size.size, 'm') && <div className="mt-faint">不快指数 {di.toFixed(0)}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 気温グラフ / 気圧の変化（折れ線）
// ---------------------------------------------------------------------------

function LineChart({ values, labels, color, unit, bars, reserve = 40 }: { values: number[]; labels: string[]; color: string; unit: string; bars?: number[]; reserve?: number }) {
  // タイルの実寸に合わせた座標系にして、文字が伸び縮みしないようにする
  const size = useTileSize();
  const w = Math.max(120, Math.round(size.width - 32));
  const h = Math.max(60, Math.round(size.height - 32 - reserve));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const x = (i: number) => 14 + (i * (w - 28)) / Math.max(1, values.length - 1);
  const y = (v: number) => 18 + (1 - (v - min) / span) * (h - 44);
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const iMax = values.indexOf(max);
  const iMin = values.indexOf(min);
  const step = Math.ceil(values.length / Math.max(2, Math.floor(w / 60)));
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-svg">
      {bars?.map((b, i) => (
        <rect key={`b${i}`} x={x(i) - 4} y={h - 14 - (b / 100) * 30} width="8" height={(b / 100) * 30} fill="#4895ef" opacity="0.35" rx="2" />
      ))}
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <text x={x(iMax)} y={y(max) - 6} textAnchor="middle" style={{ fill: color, fontWeight: 700 }}>
        {max.toFixed(unit === 'hPa' ? 0 : 0)}
        {unit === '°' ? '°' : ''}
      </text>
      {iMin !== iMax && (
        <text x={x(iMin)} y={y(min) + 14} textAnchor="middle">
          {min.toFixed(0)}
          {unit === '°' ? '°' : ''}
        </text>
      )}
      {labels.map((l, i) =>
        i % step === 0 ? (
          <text key={`l${i}`} x={x(i)} y={h - 2} textAnchor="middle" style={{ fontSize: 10 }}>
            {l}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function TempGraphTile() {
  const now = useNow(10 * 60_000);
  const { data } = useWeather();
  if (!data) return <Loading />;
  const i0 = hourIndex(data, now);
  const idx = Array.from({ length: 24 }, (_, k) => i0 + k).filter((i) => i < data.hourly.time.length);
  return (
    <div className="mt">
      <Head icon="📈" title="気温の変化" sub="これから24時間" />
      <LineChart
        values={idx.map((i) => data.hourly.temperature_2m[i])}
        labels={idx.map((i) => `${Number(data.hourly.time[i].slice(11, 13))}時`)}
        bars={idx.map((i) => data.hourly.precipitation_probability[i] ?? 0)}
        color="#f28c28"
        unit="°"
      />
    </div>
  );
}

export function pressureTrend(values: number[], i0: number) {
  const nowV = values[i0];
  const ahead = values.slice(i0, i0 + 7);
  const minAhead = Math.min(...ahead);
  const drop = nowV - minAhead;
  const past = values[Math.max(0, i0 - 3)];
  return { now: nowV, drop, change3h: nowV - past };
}

export function PressureTile() {
  const size = useTileSize();
  const now = useNow(10 * 60_000);
  const { data } = useWeather();
  if (!data) return <Loading />;
  const p = data.hourly.pressure_msl;
  if (!p?.length) return <div className="mt-center mt-sub">気圧データを取得中です（サーバー再起動後に表示）</div>;
  const i0 = hourIndex(data, now);
  const tr = pressureTrend(p, i0);
  const warn = tr.drop >= 2.5;
  const idx = Array.from({ length: 24 }, (_, k) => i0 - 6 + k).filter((i) => i >= 0 && i < p.length);
  return (
    <div className="mt">
      <Head icon="🌀" title="気圧の変化" sub={`${Math.round(tr.now)} hPa`} />
      <div style={{ textAlign: 'center' }}>
        <span className="mt-level" style={lv(warn ? '#d7263d' : '#2a9d8f')}>
          {warn ? `6時間で${tr.drop.toFixed(1)}hPa低下` : '大きな変化なし'}
        </span>
        {warn && atLeast(size.size, 'm') && <div className="mt-faint">頭痛やだるさに注意</div>}
      </div>
      {atLeast(size.size, 's') && size.height > 140 && <LineChart reserve={warn && atLeast(size.size, 'm') ? 90 : 70} values={idx.map((i) => p[i])} labels={idx.map((i) => `${Number(data.hourly.time[i].slice(11, 13))}時`)} color="#7b2cbf" unit="hPa" />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 週末の天気
// ---------------------------------------------------------------------------

export function WeekendTile() {
  const { data } = useWeather();
  if (!data) return <Loading />;
  const days = data.daily.time
    .map((t, i) => ({ t, i, dow: new Date(`${t}T00:00`).getDay() }))
    .filter((d) => d.dow === 6 || d.dow === 0)
    .slice(0, 2);
  if (!days.length) return <div className="mt-center mt-sub">週末の予報はまだありません</div>;
  return (
    <div className="mt">
      <Head icon="🏖️" title="週末の天気" />
      <div className="mt-grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
        {days.map((d) => {
          const w = weatherInfo(data.daily.weather_code[d.i]);
          return (
            <div key={d.t} className="mt-cell" style={{ gap: '0.2em' }}>
              <div className="mt-strong" style={{ color: d.dow === 0 ? '#ef476f' : '#4cc9f0' }}>
                {Number(d.t.slice(5, 7))}/{Number(d.t.slice(8, 10))}（{WEEKDAYS[d.dow]}）
              </div>
              <div className="mt-emoji" style={{ fontSize: 'clamp(22px, 16cqmin, 80px)' }}>
                {w.icon}
              </div>
              <div className="mt-sub">{w.label}</div>
              <div>
                <b style={{ color: '#ef476f' }}>{round(data.daily.temperature_2m_max[d.i])}°</b> / <span style={{ color: '#4cc9f0' }}>{round(data.daily.temperature_2m_min[d.i])}°</span>
              </div>
              <div className="mt-faint">☔ {data.daily.precipitation_probability_max[d.i] ?? 0}%</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 地震情報
// ---------------------------------------------------------------------------

const INTENSITY_COLOR: Record<string, string> = {
  '1': '#6c8ebf',
  '2': '#4a7ab0',
  '3': '#2a9d8f',
  '4': '#e0a800',
  '5-': '#f28c28',
  '5+': '#e76f51',
  '6-': '#d7263d',
  '6+': '#b5179e',
  '7': '#7b2cbf',
};

const intensityLabel = (v: string) => `震度${v.replace('-', '弱').replace('+', '強')}`;

export function QuakeTile() {
  const size = useTileSize();
  const now = useNow(60_000);
  const { data, error } = useRemote<QuakeResponse>('/jma/quakes', 3 * 60_000);
  if (!data) return error ? <div className="mt-center mt-sub">取得できません</div> : <Loading />;
  const count = size.size === 'xs' ? 1 : Math.max(1, Math.floor((size.height - 50) / 44));
  const items = (data.items ?? []).slice(0, count);
  return (
    <div className="mt">
      <Head icon="🫨" title="地震情報" sub="気象庁" />
      <div className="mt-list">
        {items.map((q) => (
          <div key={q.id} className="mt-row">
            <span className="mt-level" style={{ ...lv(INTENSITY_COLOR[q.maxIntensity] ?? '#6c8ebf'), fontSize: '0.8em', flex: 'none' }}>
              {intensityLabel(q.maxIntensity)}
            </span>
            <span className="mt-grow">
              {q.place}
              {q.localIntensity && <b style={{ color: '#ef476f' }}> 地元{intensityLabel(q.localIntensity)}</b>}
            </span>
            {atLeast(size.size, 'm') && (
              <span className="mt-faint" style={{ flex: 'none' }}>
                {q.magnitude != null ? `M${q.magnitude.toFixed(1)} ` : ''}
                {now - q.at < 86400_000 ? relativeTime(q.at, now) : `${new Date(q.at).getMonth() + 1}/${new Date(q.at).getDate()} ${formatTime(q.at)}`}
              </span>
            )}
          </div>
        ))}
        {!items.length && <div className="mt-sub">最近の地震情報はありません</div>}
      </div>
    </div>
  );
}
