import { useMemo, useState } from 'react';
import { atLeast, useTileSize } from '../../components/tileKit';
import { ALPHA_LOWER, ALPHA_UPPER, DIGITS, HIRAGANA, HIRAGANA_DAKU, KANJI_BY_GRADE, KANKEN_LEVELS, KATAKANA, KATAKANA_DAKU } from '../../data/moji';
import { seededShuffle } from '../../lib/utils';
import { sounds, unlockAudio } from '../../lib/sound';
import type { TileComponentProps } from '../types';
import { speak } from './common';
import './more.css';

export interface MojiItem {
  char: string;
  kind: string;
  /** 読み上げの言語 */
  lang: 'ja-JP' | 'en-US';
}

/** タイル設定から、出題する文字の一覧を作る */
export function mojiPool(props: Record<string, unknown>): MojiItem[] {
  const out: MojiItem[] = [];
  const add = (chars: string, kind: string, lang: MojiItem['lang'] = 'ja-JP') => {
    for (const c of chars) out.push({ char: c, kind, lang });
  };
  const daku = props.dakuten === true;
  if (props.hiragana !== false) add(HIRAGANA + (daku ? HIRAGANA_DAKU : ''), 'ひらがな');
  if (props.katakana === true) add(KATAKANA + (daku ? KATAKANA_DAKU : ''), 'カタカナ');
  if (props.upper === true) add(ALPHA_UPPER, 'ABC（大文字）', 'en-US');
  if (props.lower === true) add(ALPHA_LOWER, 'abc（小文字）', 'en-US');
  if (props.digits === true) add(DIGITS, 'すうじ');
  const level = KANKEN_LEVELS.find((l) => l.value === String(props.kanji ?? ''));
  if (level) {
    // 選んだ級までの漢字（下の級もふくむ）
    const only = props.kanjiOnly === true;
    for (let g = only ? level.grade : 1; g <= level.grade; g++) add(KANJI_BY_GRADE[g - 1], `かんじ ${KANKEN_LEVELS[g - 1].label}`);
  }
  return out;
}

const COLORS = ['#ef476f', '#f78c6b', '#e0a800', '#06d6a0', '#118ab2', '#7b2cbf', '#ff70a6', '#2a9d8f'];

/**
 * もじカード：文字を1つずつ大きく表示し、「つぎへ」でランダムに次の文字へ。
 * 一巡するまで同じ文字は出さない（シャッフルした山札を順にめくる）。
 */
export function MojiCardTile({ props }: TileComponentProps) {
  const size = useTileSize();
  const pool = useMemo(() => mojiPool(props), [props]);
  const signature = pool.map((p) => p.char).join('');
  const [state, setState] = useState(() => ({ sig: signature, seed: Math.floor(Math.random() * 1e9), pos: 0 }));
  // 設定が変わったら山札を作り直す
  const cur = state.sig === signature ? state : { sig: signature, seed: state.seed + 1, pos: 0 };
  const deck = useMemo(() => seededShuffle(pool, cur.seed), [pool, cur.seed]);

  if (!pool.length) return <div className="mt-center mt-sub">タイルの設定で、出す文字の種類を選んでください</div>;

  const item = deck[cur.pos % deck.length];
  const color = COLORS[(cur.seed + cur.pos) % COLORS.length];
  const say = (it: MojiItem) => speak(it.char, it.lang, 0.8);
  const next = () => {
    unlockAudio();
    sounds.tap();
    const pos = cur.pos + 1;
    // 山札を一巡したら新しくシャッフル
    const nextState = pos >= deck.length ? { sig: signature, seed: cur.seed + 7, pos: 0 } : { ...cur, pos };
    setState(nextState);
    if (props.autoSpeak === true) {
      const nextDeck = nextState.seed === cur.seed ? deck : seededShuffle(pool, nextState.seed);
      say(nextDeck[nextState.pos % nextDeck.length]);
    }
  };
  const isKanji = item.kind.startsWith('かんじ');
  const showButtons = atLeast(size.size, 's') && size.height > 150;
  const charSize = showButtons ? 'clamp(40px, 52cqmin, 420px)' : 'clamp(40px, 70cqmin, 420px)';

  return (
    <div className="mt">
      {atLeast(size.size, 'm') && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="chip">{item.kind}</span>
          <span className="mt-faint">
            {cur.pos + 1} / {deck.length}
          </span>
        </div>
      )}
      <button
        type="button"
        key={`${cur.seed}-${cur.pos}`}
        className="mt-center mt-pop"
        aria-label={`${item.char}（${props.speak === false ? 'つぎへ' : 'よみあげ'}）`}
        onClick={() => (showButtons && props.speak !== false ? say(item) : next())}
        style={{ all: 'unset', cursor: 'pointer', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <span
          style={{
            fontSize: charSize,
            lineHeight: 1,
            fontWeight: isKanji ? 700 : 800,
            color,
            fontFamily: isKanji ? '"Klee One", "UD Digi Kyokasho N-R", "UD デジタル 教科書体 N-R", "Hiragino Mincho ProN", serif' : undefined,
          }}
        >
          {item.char}
        </span>
      </button>
      {showButtons && (
        <div className="mt-btns">
          {props.speak !== false && atLeast(size.size, 'm') && (
            <button type="button" className="mt-btn" onClick={() => say(item)}>
              🔊 よむ
            </button>
          )}
          <button type="button" className="mt-btn is-primary is-big" onClick={next}>
            つぎへ ▶
          </button>
        </div>
      )}
    </div>
  );
}
