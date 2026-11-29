// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
// アプリと同じく、先にタイル全体の一覧を読み込む（store ⇄ registry の循環参照の順番をそろえる）
import { TILE_DEFINITIONS } from '../registry';
import { ENGLISH_WORDS, KOTOWAZA, MENU_IDEAS, SEASONAL, SEKKI } from '../../data/moreData';
import { MORE_TILES } from './registry';
import { KANJI_BY_GRADE } from '../../data/moji';
import { mojiPool } from './MojiCardTile';
import { breathPhase, drawOmikuji } from './FunTiles';
import { kidsTimeReading, makeKukuQuestion, makeMathQuestion } from './KidsTiles';
import { choreAssignments, parseContacts, streakOf } from './LifeTiles';
import { eto, moonAge, moonName, nextDate, sekkiOf } from './TimeTiles';
import { clothingFor, laundryLevel, pm25Level, pressureTrend, umbrellaVerdict, uvLevel, wbgt, wbgtLevel } from './WeatherPlusTiles';

describe('more tiles registry', () => {
  it('adds 51 tiles with unique types and sane sizes', () => {
    expect(MORE_TILES).toHaveLength(51);
    const types = TILE_DEFINITIONS.map((d) => d.type);
    expect(new Set(types).size).toBe(types.length);
    for (const d of MORE_TILES) {
      expect(d.minSize.w).toBeLessThanOrEqual(d.defaultSize.w);
      expect(d.minSize.h).toBeLessThanOrEqual(d.defaultSize.h);
    }
  });
});

describe('time helpers', () => {
  it('finds the next date for countdowns', () => {
    const today = new Date(2026, 10, 29);
    expect(nextDate('', today)).toBe('2027-01-01');
    expect(nextDate('12-25', today)).toBe('2026-12-25');
    expect(nextDate('03-01', today)).toBe('2027-03-01');
    expect(nextDate('2027-3-20', today)).toBe('2027-03-20');
  });

  it('computes eto, 二十四節気 and moon phases', () => {
    expect(eto(2026)).toEqual({ name: '丙午', animal: 'うま🐴' });
    expect(eto(2024).name).toBe('甲辰');
    const s = sekkiOf(new Date(2026, 10, 29));
    expect(s.current.name).toBe('小雪');
    expect(s.next.name).toBe('大雪');
    expect(s.daysToNext).toBe(8);
    expect(sekkiOf(new Date(2026, 0, 2)).current.name).toBe('冬至');
    expect(SEKKI).toHaveLength(24);
    // 2026-01-03 は満月（月齢 14〜15 前後）
    const age = moonAge(Date.UTC(2026, 0, 3, 10));
    expect(age).toBeGreaterThan(13);
    expect(age).toBeLessThan(16.5);
    expect(moonName(age)).toBe('満月');
    expect(moonName(0.5)).toBe('新月');
  });
});

describe('weather helpers', () => {
  it('maps values to levels', () => {
    expect(uvLevel(2).label).toBe('弱い');
    expect(uvLevel(9).label).toBe('非常に強い');
    expect(pm25Level(50).label).toBe('やや多い');
    expect(laundryLevel(85).label).toBe('大変よく乾く');
    expect(laundryLevel(10).label).toBe('部屋干しがおすすめ');
    expect(umbrellaVerdict(70).emoji).toBe('☔');
    expect(umbrellaVerdict(10).emoji).toBe('😊');
    expect(clothingFor(30).emoji).toBe('🎽');
    expect(clothingFor(5).emoji).toBe('🧣');
    expect(wbgtLevel(wbgt(35, 70)).label).toBe('危険');
    expect(wbgtLevel(wbgt(22, 50)).label).toBe('ほぼ安全');
  });

  it('detects falling pressure', () => {
    const p = [1015, 1015, 1014, 1014, 1013, 1012, 1011, 1010, 1010];
    const t = pressureTrend(p, 2);
    expect(t.drop).toBe(4);
    expect(t.change3h).toBe(-1);
  });
});

describe('life helpers', () => {
  it('counts habit streaks including yesterday', () => {
    const today = new Date(2026, 10, 29);
    expect(streakOf(['2026-11-29', '2026-11-28', '2026-11-27'], today)).toBe(3);
    expect(streakOf(['2026-11-28', '2026-11-27'], today)).toBe(2);
    expect(streakOf(['2026-11-26'], today)).toBe(0);
  });

  it('rotates chores day by day', () => {
    const a = choreAssignments(['皿洗い', '洗濯'], ['パパ', 'ママ'], new Date(2026, 10, 29));
    const b = choreAssignments(['皿洗い', '洗濯'], ['パパ', 'ママ'], new Date(2026, 10, 30));
    expect(a[0].member).not.toBe(a[1].member);
    expect(b[0].member).toBe(a[1].member);
  });

  it('parses contacts and keeps short numbers', () => {
    expect(parseContacts('')).toContainEqual({ name: '👶 こども医療相談', tel: '#8000' });
    expect(parseContacts('小児科:06-1234-5678, いいかげん')).toEqual([{ name: '小児科', tel: '06-1234-5678' }]);
  });
});

describe('kids helpers', () => {
  it('reads the time in hiragana', () => {
    expect(kidsTimeReading(8, 0)).toBe('ごぜん 8じ');
    expect(kidsTimeReading(15, 30)).toBe('ごご 3じはん');
    expect(kidsTimeReading(9, 10)).toBe('ごぜん 9じ 10ぷん');
    expect(kidsTimeReading(0, 25)).toBe('ごぜん 12じ 25ふん');
  });

  it('makes valid arithmetic questions with the answer among 3 choices', () => {
    for (let seed = 1; seed < 300; seed++) {
      for (const level of ['easy', 'add', 'sub', 'mix']) {
        const q = makeMathQuestion(level, seed);
        expect(q.choices).toHaveLength(3);
        expect(new Set(q.choices).size).toBe(3);
        expect(q.choices).toContain(q.answer);
        expect(q.answer).toBeGreaterThanOrEqual(0);
        if (level === 'easy') expect(q.answer).toBeLessThanOrEqual(10);
      }
      const k = makeKukuQuestion(7, seed);
      expect(k.text.startsWith('7 ×')).toBe(true);
      expect(k.choices).toContain(k.answer);
      expect(new Set(k.choices).size).toBe(3);
    }
  });
});

describe('fun helpers', () => {
  it('cycles breathing phases', () => {
    expect(breathPhase(0).label).toBe('すって');
    expect(breathPhase(5).label).toBe('とめて');
    expect(breathPhase(9).label).toBe('はいて');
    expect(breathPhase(14).label).toBe('すって');
  });

  it('draws the same omikuji for the same seed', () => {
    expect(drawOmikuji(42)).toEqual(drawOmikuji(42));
  });
});

describe('more data', () => {
  it('has enough unique entries', () => {
    expect(new Set(KOTOWAZA.map(([w]) => w)).size).toBe(KOTOWAZA.length);
    expect(KOTOWAZA.length).toBeGreaterThanOrEqual(100);
    expect(new Set(ENGLISH_WORDS.map(([, en]) => en)).size).toBe(ENGLISH_WORDS.length);
    expect(new Set(MENU_IDEAS.map(([, n]) => n)).size).toBe(MENU_IDEAS.length);
    expect(Object.keys(SEASONAL)).toHaveLength(12);
  });
});

describe('moji card', () => {
  it('has the official number of kanji per grade (1,026 in total, no duplicates)', () => {
    expect(KANJI_BY_GRADE.map((g) => [...g].length)).toEqual([80, 160, 200, 202, 193, 191]);
    const all = KANJI_BY_GRADE.flatMap((g) => [...g]);
    expect(new Set(all).size).toBe(1026);
  });

  it('builds the pool from the tile options', () => {
    expect(mojiPool({})).toHaveLength(46);
    expect(mojiPool({ hiragana: true, dakuten: true })).toHaveLength(71);
    expect(mojiPool({ hiragana: false, katakana: true, upper: true, lower: true, digits: true })).toHaveLength(46 + 26 + 26 + 10);
    expect(mojiPool({ hiragana: false, kanji: '9' })).toHaveLength(240);
    expect(mojiPool({ hiragana: false, kanji: '9', kanjiOnly: true })).toHaveLength(160);
    expect(mojiPool({ hiragana: false, kanji: '5' })).toHaveLength(1026);
    expect(mojiPool({ hiragana: false })).toHaveLength(0);
    const abc = mojiPool({ hiragana: false, upper: true });
    expect(abc.every((m) => m.lang === 'en-US')).toBe(true);
  });
});
