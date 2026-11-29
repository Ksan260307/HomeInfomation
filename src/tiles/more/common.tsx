import type { ReactNode } from 'react';
import { TileHeader, atLeast, useTileSize } from '../../components/tileKit';
import { useRemote } from '../../hooks/useRemote';
import type { CalendarResponse } from '../../../shared/types';
import { useApp } from '../../state/store';

/** タイルに余裕があるときだけ見出しを出す */
export function Head({ icon, title, sub, right, minHeight = 150 }: { icon: string; title: string; sub?: ReactNode; right?: ReactNode; minHeight?: number }) {
  const size = useTileSize();
  if (!atLeast(size.size, 's') || size.height < minHeight) return null;
  return <TileHeader icon={icon} title={title} sub={sub} right={right} />;
}

/** Open-Meteo の天気データ（天気タイルと同じ取得を共有する） */
export interface WeatherData {
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    weather_code: number;
    wind_speed_10m: number;
    is_day: number;
    precipitation?: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
    is_day: number[];
    precipitation?: number[];
    relative_humidity_2m?: number[];
    apparent_temperature?: number[];
    pressure_msl?: number[];
    wind_speed_10m?: number[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    sunrise: string[];
    sunset: string[];
    uv_index_max: number[];
  };
}

export function useWeather() {
  return useRemote<WeatherData>('/weather', 10 * 60_000);
}

/** いまの時刻に対応する hourly の位置（見つからなければ 0） */
export function hourIndex(data: WeatherData, now: number): number {
  const d = new Date(now);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:00`;
  const i = data.hourly.time.indexOf(key);
  return i >= 0 ? i : 0;
}

export const round = (n: number | undefined | null) => (n == null || Number.isNaN(n) ? '–' : Math.round(n));

/** 設定の地域名 */
export function usePlaceName() {
  return useApp((s) => s.settings.location.name);
}

/** 文字列の簡単なハッシュ（日替わりの選択などに使う） */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** カンマ・読点・改行で区切られた文字列を配列にする */
export function splitList(v: unknown, fallback: string): string[] {
  const s = typeof v === 'string' && v.trim() ? v : fallback;
  return s
    .split(/[,、，\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 30);
}

/** 読み上げ（ブラウザ標準の音声合成。通信不要） */
export function speak(text: string, lang = 'ja-JP', rate = 0.9) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    synth.speak(u);
  } catch {
    /* 音声合成が使えない環境では何もしない */
  }
}

/** アナログ時計（こどもとけい・アナログ時計タイルで共用） */
export function AnalogClock({
  date,
  seconds = true,
  numbers = true,
  minuteNumbers = false,
  colorful = false,
}: {
  date: Date;
  seconds?: boolean;
  numbers?: boolean;
  minuteNumbers?: boolean;
  colorful?: boolean;
}) {
  const h = date.getHours() % 12;
  const m = date.getMinutes();
  const s = date.getSeconds();
  const hourDeg = (h + m / 60) * 30;
  const minDeg = (m + s / 60) * 6;
  const secDeg = s * 6;
  const hand = (deg: number, len: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x2: 100 + Math.cos(rad) * len, y2: 100 + Math.sin(rad) * len };
  };
  const pos = (i: number, r: number) => {
    const rad = ((i * 30 - 90) * Math.PI) / 180;
    return { x: 100 + Math.cos(rad) * r, y: 100 + Math.sin(rad) * r };
  };
  return (
    <svg className="mt-clock" viewBox={minuteNumbers ? '-14 -14 228 228' : '0 0 200 200'} role="img" aria-label={`${date.getHours()}時${m}分`}>
      <circle className="face" cx="100" cy="100" r="96" />
      {colorful &&
        Array.from({ length: 12 }, (_, i) => {
          const a1 = ((i * 30 - 90) * Math.PI) / 180;
          const a2 = (((i + 1) * 30 - 90) * Math.PI) / 180;
          const r = 96;
          return (
            <path
              key={`seg${i}`}
              d={`M100 100 L${100 + Math.cos(a1) * r} ${100 + Math.sin(a1) * r} A${r} ${r} 0 0 1 ${100 + Math.cos(a2) * r} ${100 + Math.sin(a2) * r} Z`}
              fill={`hsl(${i * 30}, 80%, 65%)`}
              opacity="0.22"
            />
          );
        })}
      {Array.from({ length: 60 }, (_, i) => {
        const hour = i % 5 === 0;
        const rad = ((i * 6 - 90) * Math.PI) / 180;
        const r1 = hour ? 84 : 89;
        return (
          <line
            key={i}
            className={`tick ${hour ? 'is-hour' : ''}`}
            x1={100 + Math.cos(rad) * r1}
            y1={100 + Math.sin(rad) * r1}
            x2={100 + Math.cos(rad) * 93}
            y2={100 + Math.sin(rad) * 93}
          />
        );
      })}
      {numbers &&
        Array.from({ length: 12 }, (_, i) => {
          const p = pos(i === 0 ? 12 : i, 71);
          return (
            <text key={`n${i}`} className="num" x={p.x} y={p.y} fontSize="17">
              {i === 0 ? 12 : i}
            </text>
          );
        })}
      {minuteNumbers &&
        Array.from({ length: 12 }, (_, i) => {
          const p = pos(i, 104);
          return (
            <text key={`m${i}`} className="num" x={p.x} y={p.y} fontSize="8" style={{ fill: 'var(--accent)' }}>
              {i * 5}
            </text>
          );
        })}
      <line className="hand" x1="100" y1="100" {...hand(hourDeg, 48)} strokeWidth="7" />
      <line className="hand is-min" x1="100" y1="100" {...hand(minDeg, 70)} strokeWidth="4.5" />
      {seconds && <line className="hand is-sec" x1="100" y1="100" {...hand(secDeg, 78)} strokeWidth="2" />}
      <circle cx="100" cy="100" r="5" fill="var(--accent)" />
    </svg>
  );
}

/** カレンダー（TimeTree / iCal）の予定。カレンダータイルと同じ取得を共有する */
export function useCalendarEvents() {
  const cal = useApp((s) => s.settings.calendar);
  const configured = !!(cal.timetreeEmail && cal.timetreePasswordSet) || cal.icsUrls.length > 0;
  const remote = useRemote<CalendarResponse>(configured ? `/calendar/events?days=${cal.days || 31}` : null, 15 * 60_000);
  return { configured, ...remote };
}
