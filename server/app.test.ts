import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BoardsState, ExportBundle, MusicLibrary, PublicSettings } from '../shared/types';
import { createApp } from './app';

let server: Server;
let base = '';
let dir = '';

const call = async <T>(method: string, p: string, body?: unknown): Promise<T> => {
  const res = await fetch(`${base}/api${p}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as T;
};

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'home-info-test-'));
  const { app } = createApp({ dataDir: dir });
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('settings API (PC ローカル保存)', () => {
  it('never returns the TimeTree password and keeps it when not re-entered', async () => {
    const s = await call<PublicSettings>('GET', '/settings');
    s.calendar.timetreeEmail = 'me@example.com';
    s.calendar.timetreePassword = 'secret';
    s.wifi.ssid = 'HomeNet';
    const saved = await call<PublicSettings>('PUT', '/settings', s);
    expect(saved.calendar.timetreePassword).toBe('');
    expect(saved.calendar.timetreePasswordSet).toBe(true);

    // パスワード欄が空のまま保存しても消えない
    saved.location.name = '西宮市';
    const again = await call<PublicSettings>('PUT', '/settings', saved);
    expect(again.calendar.timetreePasswordSet).toBe(true);
    expect(again.location.name).toBe('西宮市');

    // 明示的に削除
    again.calendar.timetreePasswordSet = false;
    const cleared = await call<PublicSettings>('PUT', '/settings', again);
    expect(cleared.calendar.timetreePasswordSet).toBe(false);
  });
});

describe('shared boards', () => {
  it('adds, toggles and deletes list items and memos', async () => {
    let b = await call<BoardsState>('POST', '/lists/tasks/items', { text: '牛乳を買う' });
    const id = b.lists.tasks[0].id;
    b = await call<BoardsState>('PATCH', `/lists/tasks/items/${id}`, { done: true });
    expect(b.lists.tasks[0].done).toBe(true);
    b = await call<BoardsState>('POST', '/lists/tasks/clear-done');
    expect(b.lists.tasks).toHaveLength(0);

    b = await call<BoardsState>('POST', '/memos', { text: '19時に帰ります', color: '#ffd166' });
    expect(b.memos[0].text).toBe('19時に帰ります');
    b = await call<BoardsState>('DELETE', `/memos/${b.memos[0].id}`);
    expect(b.memos).toHaveLength(0);
  });

  it('prunes daily check lists older than 7 days', async () => {
    await call('POST', '/lists/codmon-20200101/items', { text: '連絡帳を提出' });
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const b = await call<BoardsState>('POST', `/lists/codmon-${today}/items`, { text: '検温' });
    expect(b.lists['codmon-20200101']).toBeUndefined();
    expect(b.lists[`codmon-${today}`][0].text).toBe('検温');
  });

  it('rejects empty text and bad list ids', async () => {
    await expect(call('POST', '/lists/tasks/items', { text: '  ' })).rejects.toThrow('400');
    await expect(call('POST', '/lists/bad%20id/items', { text: 'x' })).rejects.toThrow('400');
  });
});

describe('shared tile data (kv)', () => {
  it('saves, replaces and deletes values, and rejects bad keys or huge values', async () => {
    let b = await call<BoardsState>('PUT', '/kv/mealPlan', { value: { '2026-11-29': 'カレー' } });
    expect(b.kv.mealPlan).toEqual({ '2026-11-29': 'カレー' });
    b = await call<BoardsState>('PUT', '/kv/counter.kids', { value: 3 });
    expect(b.kv['counter.kids']).toBe(3);
    b = await call<BoardsState>('PUT', '/kv/counter.kids', { value: null });
    expect('counter.kids' in b.kv).toBe(false);
    await expect(call('PUT', '/kv/bad key!', { value: 1 })).rejects.toThrow('400');
    await expect(call('PUT', '/kv/big', { value: 'x'.repeat(70 * 1024) })).rejects.toThrow('413');
    const exported = await call<ExportBundle>('GET', '/export');
    expect(exported.boards.kv.mealPlan).toEqual({ '2026-11-29': 'カレー' });
  });
});

describe('home album (HomeAlbumServer) relay', () => {
  it('lists albums and photos and relays resized images', async () => {
    const seen: string[] = [];
    const album = createServer((req, res) => {
      seen.push(req.url ?? '');
      const u = new URL(req.url ?? '/', 'http://x');
      if (u.pathname === '/api/albums') return res.end(JSON.stringify([{ id: 'a1', name: '20261103_運動会', allowUpload: true }, { id: 'b2', name: '20261028_ユニバ' }]));
      if (u.pathname === '/api/gallery')
        return res.end(
          JSON.stringify({
            albums: { a1: '20261103_運動会', b2: '20261028_ユニバ' },
            items: [
              { album: 'a1', path: 'day1/IMG_1.jpg', type: 'image', mtime: 1, size: 10 },
              { album: 'a1', path: 'movie.mp4', type: 'video', mtime: 2, size: 20 },
              { album: 'b2', path: 'P 2.heic', type: 'image', mtime: 3, size: 30 },
            ],
          }),
        );
      if (u.pathname === '/api/preview') {
        res.setHeader('Content-Type', 'image/jpeg');
        return res.end(Buffer.from(`JPEG:${u.searchParams.get('album')}:${u.searchParams.get('path')}:${u.searchParams.get('w')}`));
      }
      res.statusCode = 404;
      res.end();
    });
    await new Promise<void>((r) => album.listen(0, '127.0.0.1', () => r()));
    try {
      const s = await call<PublicSettings>('GET', '/settings');
      s.photos.homeAlbumUrl = `http://127.0.0.1:${(album.address() as AddressInfo).port}/`;
      await call('PUT', '/settings', s);

      const albums = await call<{ albums: { id: string; name: string }[] }>('GET', '/homealbum/albums');
      expect(albums.albums).toEqual([
        { id: 'a1', name: '20261103_運動会' },
        { id: 'b2', name: '20261028_ユニバ' },
      ]);

      const all = await call<{ files: { name: string; url: string }[]; total: number }>('GET', '/homealbum/photos');
      expect(all.total).toBe(2); // 動画は除く
      const some = await call<{ files: { name: string; url: string }[] }>('GET', `/homealbum/photos?albums=${encodeURIComponent('ユニバ')}`);
      expect(some.files.map((f) => f.name)).toEqual(['20261028_ユニバ/P 2.heic']);

      const img = await fetch(`${base}${some.files[0].url}`);
      expect(img.headers.get('content-type')).toBe('image/jpeg');
      expect(img.headers.get('cache-control')).toContain('immutable');
      expect(await img.text()).toBe('JPEG:b2:P 2.heic:1920');

      expect((await fetch(`${base}/api/homealbum/image?album=../x&path=a.jpg`)).status).toBe(400);
    } finally {
      album.close();
    }
  });

  it('reports when the home album server is not running', async () => {
    const s = await call<PublicSettings>('GET', '/settings');
    s.photos.homeAlbumUrl = 'http://127.0.0.1:1';
    await call('PUT', '/settings', s);
    const res = await fetch(`${base}/api/homealbum/photos?albums=none`);
    expect(res.status).toBe(502);
  });
});

describe('music player', () => {
  it('registers folders, lists songs and streams them with range support', async () => {
    const root = path.join(dir, 'songs');
    mkdirSync(path.join(root, 'Album'), { recursive: true });
    writeFileSync(path.join(root, 'Album', '01 はじめの曲.mp3'), Buffer.alloc(1000, 7));
    const s = await call<PublicSettings>('GET', '/settings');
    s.music.folders = [
      { id: '', name: '', path: ` ${root} ` },
      { id: 'dup', name: 'dup', path: root },
    ] as PublicSettings['music']['folders'];
    const saved = await call<PublicSettings>('PUT', '/settings', s);
    expect(saved.music.folders).toHaveLength(1); // 同じパスは1つに、ID と表示名は自動
    expect(saved.music.folders[0]).toMatchObject({ name: 'songs', path: root });

    let lib = await call<MusicLibrary>('POST', '/music/rescan');
    for (let i = 0; i < 50 && (lib.scanning || !lib.scannedAt); i++) {
      await new Promise((r) => setTimeout(r, 50));
      lib = await call<MusicLibrary>('GET', '/music/library');
    }
    expect(lib.tracks).toHaveLength(1);
    expect(lib.tracks[0]).toMatchObject({ title: 'はじめの曲', track: 1, dir: 'Album' });
    expect(lib.folders[0]).toMatchObject({ ok: true, count: 1 });

    const part = await fetch(`${base}/api/music/stream/${lib.tracks[0].id}`, { headers: { Range: 'bytes=100-199' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-type')).toBe('audio/mpeg');
    expect((await part.arrayBuffer()).byteLength).toBe(100);

    expect((await fetch(`${base}/api/music/stream/../../etc`)).status).toBe(404);
    expect((await fetch(`${base}/api/music/stream/zzzz`)).status).toBe(400);
    expect((await fetch(`${base}/api/music/cover/..%2Fsettings.json`)).status).toBe(400);
    expect((await fetch(`${base}/api/music/cover/${'c'.repeat(40)}.jpg?w=128`)).status).toBe(404);
  });
});

describe('export / import', () => {
  it('exports without secrets by default and keeps current secrets on import', async () => {
    const s = await call<PublicSettings>('GET', '/settings');
    s.wifi.password = 'wifi-pass';
    s.calendar.timetreePassword = 'tt-pass';
    await call('PUT', '/settings', s);
    await call('PUT', '/layout', { profiles: { phone: { cols: 4, rows: 7, pages: [{ id: 'p', tiles: [{ id: 't', type: 'clock', x: 0, y: 0, w: 2, h: 2 }] }] } }, updatedAt: 0 });
    await call('POST', '/memos', { text: 'バックアップ' });

    const plain = await call<ExportBundle>('GET', '/export');
    expect(plain.includesSecrets).toBe(false);
    expect(plain.settings.wifi.password).toBe('');
    expect(plain.settings.calendar.timetreePassword).toBe('');
    expect(plain.layout.profiles.phone?.pages[0].tiles[0].type).toBe('clock');
    expect(plain.boards.memos[0].text).toBe('バックアップ');

    const full = await call<ExportBundle>('GET', '/export?secrets=1');
    expect(full.settings.wifi.password).toBe('wifi-pass');

    // 別の内容で上書きインポート（パスワードなしのファイル → 現在のパスワードを維持）
    plain.settings.location.name = 'インポート市';
    plain.boards.memos = [];
    const r = await call<{ imported: string[] }>('POST', '/import', { bundle: plain, sections: ['settings', 'boards'] });
    expect(r.imported).toEqual(['settings', 'boards']);
    const after = await call<PublicSettings>('GET', '/settings');
    expect(after.location.name).toBe('インポート市');
    expect(after.wifi.password).toBe('wifi-pass');
    expect(after.calendar.timetreePasswordSet).toBe(true);
    expect((await call<BoardsState>('GET', '/boards')).memos).toHaveLength(0);
  });

  it('rejects files that are not Home Information exports', async () => {
    await expect(call('POST', '/import', { bundle: { app: 'other' } })).rejects.toThrow('400');
  });
});

describe('remote control', () => {
  it('registers displays and delivers commands over SSE', async () => {
    const id = 'd-test-1234';
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/remote/stream?id=${id}`, { signal: ctrl.signal });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    await call('POST', '/remote/heartbeat', { id, name: 'リビングのiPad', profile: 'tablet-landscape', page: 1, pageCount: 4, pages: ['🕐⛅', '📝', '🧸', '🛒'] });
    const list = await call<{ displays: { id: string; name: string; connected: boolean; page: number }[] }>('GET', '/remote/displays');
    expect(list.displays.find((d) => d.id === id)).toMatchObject({ name: 'リビングのiPad', connected: true, page: 1 });

    const sent = await call<{ delivered: number }>('POST', '/remote/command', { target: id, command: { type: 'goto', page: 2 } });
    expect(sent.delivered).toBe(1);

    let text = '';
    while (!text.includes('"goto"')) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    expect(text).toContain('{"type":"goto","page":2}');
    ctrl.abort();
  });

  it('locks the main screen only through the lock API', async () => {
    await call('PUT', '/lock', { enabled: true });
    let s = await call<PublicSettings>('GET', '/settings');
    expect(s.lock.enabled).toBe(true);
    // 設定画面からの保存ではロック状態は変わらない
    s.lock.enabled = false;
    s = await call<PublicSettings>('PUT', '/settings', s);
    expect(s.lock.enabled).toBe(true);
    await call('PUT', '/lock', { enabled: false });
    expect((await call<PublicSettings>('GET', '/settings')).lock.enabled).toBe(false);
  });

  it('rejects unknown commands', async () => {
    await expect(call('POST', '/remote/command', { target: 'all', command: { type: 'format-disk' } })).rejects.toThrow('400');
  });
});

describe('photos', () => {
  it('blocks path traversal', async () => {
    const res = await fetch(`${base}/api/photos/file/..%2F..%2Fsettings.json`);
    expect(res.status).toBe(404);
  });
});
