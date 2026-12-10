import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { MusicLibraryService, albumKeyOf, trackId } from './music';

sharp.cache(false);

const tmp = mkdtempSync(path.join(os.tmpdir(), 'home-info-music-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

function makeLibrary() {
  const root = path.join(tmp, 'Music');
  mkdirSync(path.join(root, 'Band', 'Album A'), { recursive: true });
  mkdirSync(path.join(root, 'NoTags'), { recursive: true });
  writeFileSync(path.join(root, 'Band', 'Album A', '01 Intro.mp3'), 'a');
  writeFileSync(path.join(root, 'Band', 'Album A', '02 Song.m4a'), 'b');
  writeFileSync(path.join(root, 'NoTags', '03 ふつうの曲.flac'), 'c');
  writeFileSync(path.join(root, 'NoTags', 'cover.jpg'), 'jpeg-bytes');
  writeFileSync(path.join(root, 'NoTags', 'memo.txt'), 'not music');
  return root;
}

describe('music library', () => {
  it('scans folders, reads tags and jackets, and only re-reads changed files', async () => {
    const root = makeLibrary();
    const calls: string[] = [];
    const parser = async (file: string) => {
      calls.push(path.basename(file));
      if (file.includes('NoTags')) throw new Error('no tags');
      const n = file.includes('Intro') ? 1 : 2;
      return {
        common: { title: n === 1 ? 'Intro' : 'Song', artist: 'Band', album: 'Album A', albumArtist: 'Band', trackNumber: n, discNumber: 1, genres: ['Rock'], year: 2020, picture: [{ format: 'image/png', data: PNG }] },
        format: { duration: 200 + n },
      };
    };
    const folders = [
      { id: 'f1', name: 'Music', path: root },
      { id: 'f2', name: 'Missing', path: path.join(tmp, 'nope') },
    ];
    const svc = new MusicLibraryService(path.join(tmp, 'data'), async () => folders, parser);
    await svc.scan();
    const lib = await svc.library();

    expect(lib.tracks.map((t) => t.title)).toEqual(['Intro', 'Song', 'ふつうの曲']);
    const [intro, song, plain] = lib.tracks;
    expect(intro).toMatchObject({ artist: 'Band', albumArtist: 'Band', album: 'Album A', track: 1, disc: 1, genre: 'Rock', year: 2020, duration: 201, dir: 'Album A' });
    expect(intro.albumKey).toBe(song.albumKey);
    // 同じジャケットは1つのファイルにまとめる。タグが無い曲はフォルダの cover.jpg とファイル名の番号を使う
    expect(intro.cover).toBe(song.cover);
    expect(intro.cover).toMatch(/^[a-f0-9]{40}\.png$/);
    expect(plain).toMatchObject({ track: 3, album: '', artist: '' });
    expect(plain.cover).toMatch(/\.jpg$/);
    expect(plain.albumKey).not.toBe(intro.albumKey);
    expect(readdirSync(svc.coversDir)).toHaveLength(2);
    expect(lib.folders.find((f) => f.id === 'f1')).toMatchObject({ ok: true, count: 3 });
    expect(lib.folders.find((f) => f.id === 'f2')).toMatchObject({ ok: false });

    calls.length = 0;
    await svc.scan();
    expect(calls).toEqual([]); // 変更なし → タグを読み直さない
    writeFileSync(path.join(root, 'Band', 'Album A', '02 Song.m4a'), 'changed');
    await svc.scan();
    expect(calls).toEqual(['02 Song.m4a']);

    expect(await svc.fileOf(intro.id)).toBe(path.join(root, 'Band', 'Album A', '01 Intro.mp3'));
    expect(await svc.fileOf('0123456789abcdef')).toBeNull();
  });

  it('keeps ids stable and groups albums by album artist and title', () => {
    expect(trackId('f1', 'a\\b.mp3')).toBe(trackId('f1', 'a/b.mp3'));
    const base = { folderId: 'f', rel: 'x/1.mp3', artist: 'A' };
    expect(albumKeyOf({ ...base, album: 'Best', albumArtist: '' })).toBe(albumKeyOf({ ...base, album: 'best', albumArtist: '', rel: 'y/2.mp3' }));
    expect(albumKeyOf({ ...base, album: '', albumArtist: '' })).not.toBe(albumKeyOf({ ...base, album: '', albumArtist: '', rel: 'y/2.mp3' }));
  });
});

describe('jacket thumbnails', () => {
  it('makes small square WebP thumbnails once and falls back to the original for broken images', async () => {
    const dir = path.join(tmp, 'thumbs-test');
    const svc = new MusicLibraryService(dir, async () => []);
    mkdirSync(svc.coversDir, { recursive: true });
    const big = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#c33' } }).jpeg().toBuffer();
    writeFileSync(path.join(svc.coversDir, 'a'.repeat(40) + '.jpg'), big);
    writeFileSync(path.join(svc.coversDir, 'b'.repeat(40) + '.jpg'), 'not an image');

    const [t1, t2] = await Promise.all([svc.thumbnail('a'.repeat(40) + '.jpg', 128), svc.thumbnail('a'.repeat(40) + '.jpg', 128)]);
    expect(t1).toBe(t2); // 同時に頼まれても1回だけ作る
    expect(t1).toMatch(/-128\.webp$/);
    const meta = await sharp(t1).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 128, 128]);
    expect(readFileSync(t1).length).toBeLessThan(big.length / 5);

    const broken = await svc.thumbnail('b'.repeat(40) + '.jpg', 256);
    expect(broken).toBe(path.join(svc.coversDir, 'b'.repeat(40) + '.jpg'));
  });
});
