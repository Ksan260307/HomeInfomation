/**
 * 音楽ライブラリ：登録したフォルダの曲を読み込み、タグ（曲名・アーティスト・アルバム）とジャケットを取り出す。
 * - 読み込み結果は data/music/index.json に保存し、次回は「変更された曲」だけを読み直す
 * - ジャケット（曲に埋め込まれた画像、またはフォルダの cover.jpg など）は data/music/covers に保存する
 */
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { MusicFolder, MusicFolderStatus, MusicLibrary, MusicTrack } from '../../shared/types';

/** ジャケットのサムネイルの大きさ（一辺のピクセル数） */
export const THUMB_SIZES = [128, 256, 384, 512] as const;

export const AUDIO_EXT = /\.(mp3|m4a|aac|flac|wav|ogg|oga|opus)$/i;
const COVER_NAMES = /^(cover|folder|front|album|albumart|jacket)\.(jpe?g|png|webp)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const MAX_TRACKS = 30_000;
const MAX_DEPTH = 20;

export const sha1 = (s: string | Uint8Array) => createHash('sha1').update(s).digest('hex');
const folderSig = (folders: MusicFolder[]) => folders.map((f) => `${f.id}=${f.path}`).join('|');

/** 曲 ID（フォルダ ID と相対パスから作る。フォルダの場所が変わっても同じ曲は同じ ID） */
export const trackId = (folderId: string, rel: string) => sha1(`${folderId}\n${rel.replace(/\\/g, '/')}`).slice(0, 16);

/** アルバムのまとまり（アルバムアーティスト＋アルバム名。タグが無ければフォルダ） */
export function albumKeyOf(t: Pick<MusicTrack, 'album' | 'albumArtist' | 'artist' | 'folderId' | 'rel'>): string {
  if (t.album) return sha1(`${(t.albumArtist || '').toLowerCase()}\n${t.album.toLowerCase()}`).slice(0, 16);
  return sha1(`dir\n${t.folderId}\n${path.posix.dirname(t.rel.replace(/\\/g, '/'))}`).slice(0, 16);
}

/** 読み取る項目を変えたら上げる（古い読み込み結果を使わず読み直す） */
const INDEX_VERSION = 2;

interface IndexFile {
  version: number;
  scannedAt: number;
  /** 読み込んだときのフォルダ設定（変わったら読み直す） */
  folders?: string;
  tracks: (MusicTrack & { mtime: number })[];
}

type Parser = (file: string) => Promise<{
  common: {
    title?: string;
    artist?: string;
    album?: string;
    year?: number;
    picture?: { format: string; data: Uint8Array }[];
    /** music-metadata v13 以降の名前 */
    albumArtist?: string;
    trackNumber?: number;
    discNumber?: number;
    genres?: string[];
    /** 以前の版の名前（どちらでも読めるように） */
    albumartist?: string;
    track?: { no: number | null };
    disk?: { no: number | null };
    genre?: string[];
  };
  format: { duration?: number };
}>;

async function defaultParser(file: string) {
  const mm = await import('music-metadata');
  return mm.parseFile(file, { duration: false, skipCovers: false });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export class MusicLibraryService {
  private index: IndexFile | null = null;
  private scanning: Promise<void> | null = null;
  private progress = { done: 0, total: 0 };
  private folderStatus = new Map<string, MusicFolderStatus>();
  private lastError = '';

  constructor(
    private readonly dir: string,
    private readonly folders: () => Promise<MusicFolder[]>,
    private readonly parse: Parser = defaultParser,
  ) {}

  get coversDir() {
    return path.join(this.dir, 'covers');
  }

  private get indexFile() {
    return path.join(this.dir, 'index.json');
  }

  private async load(): Promise<IndexFile> {
    if (this.index) return this.index;
    try {
      const raw = JSON.parse(await fs.readFile(this.indexFile, 'utf8')) as IndexFile;
      if (raw?.version === INDEX_VERSION && Array.isArray(raw.tracks)) this.index = raw;
    } catch {
      /* まだ読み込んでいない */
    }
    this.index ??= { version: INDEX_VERSION, scannedAt: 0, tracks: [] };
    return this.index;
  }

  /** 一覧を返す。まだ一度も読み込んでいなければ、裏で読み込みを始める */
  async library(): Promise<MusicLibrary> {
    const idx = await this.load();
    const folders = await this.folders();
    const ids = new Set(folders.map((f) => f.id));
    if (idx.folders !== folderSig(folders) && !this.scanning) void this.scan();
    return {
      folders: folders.map((f) => this.folderStatus.get(f.id) ?? { id: f.id, name: f.name, path: f.path, ok: true, count: idx.tracks.filter((t) => t.folderId === f.id).length }),
      tracks: idx.tracks.filter((t) => ids.has(t.folderId)).map(({ mtime: _m, ...t }) => t),
      scannedAt: idx.scannedAt,
      scanning: !!this.scanning,
      progress: { ...this.progress },
      error: this.lastError || undefined,
    };
  }

  /** フォルダを読み直す（変更のない曲はタグを読み直さない） */
  scan(): Promise<void> {
    this.scanning ??= this.doScan()
      .catch((e: Error) => {
        this.lastError = e.message;
      })
      .finally(() => {
        this.scanning = null;
      });
    return this.scanning;
  }

  private async doScan() {
    this.lastError = '';
    const idx = await this.load();
    const folders = await this.folders();
    const prev = new Map(idx.tracks.map((t) => [t.id, t]));
    await fs.mkdir(this.coversDir, { recursive: true });

    // 1. ファイルの一覧を集める
    const found: { folder: MusicFolder; abs: string; rel: string; mtime: number; size: number; dirCover: string | null }[] = [];
    for (const folder of folders) {
      const root = path.resolve(folder.path);
      const st = await fs.stat(root).catch(() => null);
      if (!st?.isDirectory()) {
        this.folderStatus.set(folder.id, { id: folder.id, name: folder.name, path: folder.path, ok: false, count: 0, error: 'フォルダが見つかりません' });
        continue;
      }
      const before = found.length;
      await this.walk(root, root, folder, found, 0);
      this.folderStatus.set(folder.id, { id: folder.id, name: folder.name, path: folder.path, ok: true, count: found.length - before });
    }

    // 2. 変更された曲だけタグを読む
    this.progress = { done: 0, total: found.length };
    const coverCache = new Map<string, string | null>();
    const tracks = await mapLimit(found, 4, async (f) => {
      const id = trackId(f.folder.id, f.rel);
      const old = prev.get(id);
      let t: MusicTrack & { mtime: number };
      if (old && old.mtime === f.mtime && old.size === f.size && (!old.cover || existsSync(path.join(this.coversDir, old.cover)))) {
        t = old;
      } else {
        t = await this.readTrack(id, f, coverCache);
      }
      this.progress.done++;
      return t;
    });

    tracks.sort((a, b) => a.rel.localeCompare(b.rel, 'ja', { numeric: true }));
    this.index = { version: INDEX_VERSION, scannedAt: Date.now(), folders: folderSig(folders), tracks };
    const tmp = `${this.indexFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.index));
    await fs.rename(tmp, this.indexFile);
    await this.pruneCovers(tracks);
  }

  private async walk(root: string, dir: string, folder: MusicFolder, out: { folder: MusicFolder; abs: string; rel: string; mtime: number; size: number; dirCover: string | null }[], depth: number) {
    if (depth > MAX_DEPTH || out.length >= MAX_TRACKS) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const dirCover = entries.find((e) => e.isFile() && COVER_NAMES.test(e.name))?.name ?? entries.find((e) => e.isFile() && IMAGE_EXT.test(e.name))?.name ?? null;
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('$')) continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        await this.walk(root, abs, folder, out, depth + 1);
      } else if (e.isFile() && AUDIO_EXT.test(e.name)) {
        const st = await fs.stat(abs).catch(() => null);
        if (!st) continue;
        out.push({ folder, abs, rel: path.relative(root, abs).replace(/\\/g, '/'), mtime: Math.round(st.mtimeMs), size: st.size, dirCover: dirCover ? path.join(dir, dirCover) : null });
        if (out.length >= MAX_TRACKS) return;
      }
    }
  }

  private async readTrack(id: string, f: { folder: MusicFolder; abs: string; rel: string; mtime: number; size: number; dirCover: string | null }, coverCache: Map<string, string | null>) {
    const base = path.basename(f.rel).replace(AUDIO_EXT, '');
    let meta: Awaited<ReturnType<Parser>> | null = null;
    try {
      meta = await this.parse(f.abs);
    } catch {
      meta = null;
    }
    const c = meta?.common ?? {};
    // 「01 曲名」のようなファイル名から番号を取り出す（タグが無いとき）
    const m = base.match(/^(\d{1,3})[\s._-]+(.+)$/);
    let cover: string | undefined;
    const pic = c.picture?.[0];
    if (pic?.data?.length) cover = await this.saveCover(pic.data, pic.format);
    else if (f.dirCover) {
      if (!coverCache.has(f.dirCover)) {
        const data = await fs.readFile(f.dirCover).catch(() => null);
        coverCache.set(f.dirCover, data ? await this.saveCover(data, path.extname(f.dirCover)) : null);
      }
      cover = coverCache.get(f.dirCover) ?? undefined;
    }
    const dirName = path.posix.basename(path.posix.dirname(f.rel));
    const t: MusicTrack & { mtime: number } = {
      id,
      folderId: f.folder.id,
      rel: f.rel,
      title: c.title?.trim() || (m ? m[2] : base),
      artist: c.artist?.trim() || '',
      albumArtist: (c.albumArtist ?? c.albumartist)?.trim() || '',
      album: c.album?.trim() || '',
      track: c.trackNumber ?? c.track?.no ?? (m ? Number(m[1]) : null),
      disc: c.discNumber ?? c.disk?.no ?? null,
      year: c.year ?? null,
      genre: (c.genres ?? c.genre)?.[0]?.trim() || '',
      duration: meta?.format.duration ? Math.round(meta.format.duration) : null,
      cover,
      dir: dirName === '.' ? '' : dirName,
      addedAt: f.mtime,
      size: f.size,
      mtime: f.mtime,
      albumKey: '',
    };
    t.albumKey = albumKeyOf(t);
    return t;
  }

  /** ジャケット画像を内容のハッシュ名で保存する（同じ画像は1つだけ） */
  private async saveCover(data: Uint8Array, format: string): Promise<string> {
    const ext = /png/i.test(format) ? 'png' : /webp/i.test(format) ? 'webp' : 'jpg';
    const name = `${sha1(data)}.${ext}`;
    const file = path.join(this.coversDir, name);
    if (!existsSync(file)) await fs.writeFile(file, data);
    return name;
  }

  /** 使われなくなったジャケット画像（とサムネイル）を消し、新しいジャケットのサムネイルを先に作っておく */
  private async pruneCovers(tracks: MusicTrack[]) {
    const used = new Set(tracks.map((t) => t.cover).filter((c): c is string => !!c));
    for (const name of await fs.readdir(this.coversDir).catch(() => [] as string[])) {
      if (!used.has(name)) await fs.unlink(path.join(this.coversDir, name)).catch(() => {});
    }
    const bases = new Set([...used].map((n) => n.replace(/\.\w+$/, '')));
    for (const name of await fs.readdir(this.thumbsDir).catch(() => [] as string[])) {
      if (!bases.has(name.split('-')[0])) await fs.unlink(path.join(this.thumbsDir, name)).catch(() => {});
    }
    // 一覧でよく使う大きさは裏で作っておく（最初に開いたときも軽く表示できるように）
    void this.warmThumbs([...used]);
  }

  // ---------------------------------------------------------------- サムネイル

  get thumbsDir() {
    return path.join(this.dir, 'thumbs');
  }

  private thumbJobs = new Map<string, Promise<string>>();

  /**
   * ジャケットを指定の大きさ（正方形・WebP）に縮めた画像のパスを返す。作ったものは保存して使い回す。
   * 縮められないとき（画像が壊れているなど）は元の画像を返す。
   */
  async thumbnail(name: string, size: number): Promise<string> {
    const src = path.join(this.coversDir, name);
    const out = path.join(this.thumbsDir, `${name.replace(/\.\w+$/, '')}-${size}.webp`);
    if (existsSync(out)) return out;
    const key = `${name}@${size}`;
    let job = this.thumbJobs.get(key);
    if (!job) {
      job = (async () => {
        try {
          await fs.mkdir(this.thumbsDir, { recursive: true });
          const sharp = (await import('sharp')).default;
          // Windows では画像ファイルを開いたままにすると消せなくなるため、キャッシュを使わない
          sharp.cache(false);
          const tmp = `${out}.${process.pid}.tmp`;
          await sharp(src).rotate().resize(size, size, { fit: 'cover', withoutEnlargement: true }).webp({ quality: 78 }).toFile(tmp);
          await fs.rename(tmp, out);
          return out;
        } catch {
          return src;
        } finally {
          this.thumbJobs.delete(key);
        }
      })();
      this.thumbJobs.set(key, job);
    }
    return job;
  }

  private async warmThumbs(names: string[]) {
    await mapLimit(names, 2, async (n) => {
      for (const size of [128, 256]) await this.thumbnail(n, size);
    });
  }

  /** 曲 ID から実際のファイルを求める（登録したフォルダの中にある場合だけ） */
  async fileOf(id: string): Promise<string | null> {
    const idx = await this.load();
    const t = idx.tracks.find((x) => x.id === id);
    if (!t) return null;
    const folder = (await this.folders()).find((f) => f.id === t.folderId);
    if (!folder) return null;
    const root = path.resolve(folder.path);
    const abs = path.resolve(root, t.rel);
    if (abs !== root && !abs.startsWith(root + path.sep)) return null;
    return existsSync(abs) ? abs : null;
  }
}
