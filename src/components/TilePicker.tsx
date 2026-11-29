import { useState } from 'react';
import { CATEGORY_LABELS, type TileCategory } from '../tiles/types';
import { TILE_DEFINITIONS } from '../tiles/registry';
import { Sheet } from './ui';

/** ひらがな・カタカナの違いを無視して探せるようにする */
const fold = (s: string) => s.toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

export function TilePicker({ onPick, onClose }: { onPick(type: string): void; onClose(): void }) {
  const categories = Object.keys(CATEGORY_LABELS) as TileCategory[];
  const [query, setQuery] = useState('');
  const q = fold(query.trim());
  const match = (d: (typeof TILE_DEFINITIONS)[number]) => !q || fold(`${d.name} ${d.description} ${CATEGORY_LABELS[d.category]}`).includes(q);
  const hits = TILE_DEFINITIONS.filter(match);
  return (
    <Sheet title={`タイルを追加（${TILE_DEFINITIONS.length}種類）`} onClose={onClose} size="lg">
      <input className="input picker-search" type="search" value={query} placeholder="さがす（例: 天気、こども、タイマー）" onChange={(e) => setQuery(e.target.value)} aria-label="タイルをさがす" />
      {!hits.length && <p className="picker-empty">「{query}」に合うタイルはありません</p>}
      {categories.map((cat) => {
        const defs = hits.filter((d) => d.category === cat);
        if (!defs.length) return null;
        return (
          <section key={cat} className="picker-section">
            <h3>
              {CATEGORY_LABELS[cat]} <small>{defs.length}</small>
            </h3>
            <div className="picker-grid">
              {defs.map((d) => (
                <button key={d.type} type="button" className="picker-card" onClick={() => onPick(d.type)}>
                  <span className="picker-icon">{d.icon}</span>
                  <span className="picker-name">{d.name}</span>
                  <span className="picker-desc">{d.description}</span>
                  <span className="picker-size">
                    {d.defaultSize.w}×{d.defaultSize.h}
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </Sheet>
  );
}
