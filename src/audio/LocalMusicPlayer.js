// 歌单播放器：内置默认歌曲（public/audio/all-i-want-for-christmas.mp3）为第一首，
// 用户上传的本地歌曲追加其后，只在本机浏览器播放与保存，不上传服务器。
export const BUILTIN_SONG = {
  id: 'builtin-all-i-want-for-christmas',
  name: 'All I Want for Christmas Is You',
  artist: 'Mariah Carey',
  url: './audio/all-i-want-for-christmas.mp3',
  builtin: true,
};
const DB_NAME = 'GalaxyTreeMusicDB';
const STORE_NAME = 'songs';
const DB_VERSION = 1;
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i;

export function isAudioFile(file) {
  return Boolean(file) && ((file.type || '').startsWith('audio/') || AUDIO_EXT.test(file.name || ''));
}

function displayName(name) {
  return String(name || '本地歌曲').replace(/\.[^.]+$/, '') || '本地歌曲';
}

export class LocalMusicPlayer {
  constructor({ onChange } = {}) {
    this.onChange = onChange || (() => {});
    this.tracks = [{ ...BUILTIN_SONG }]; // { id, name, blob?, url, builtin? }
    this.index = 0;
    this.active = true; // 默认歌单模式：点音乐图标优先播内置歌曲，替代合成曲
    this.db = null;
    this._wasPlayingBeforeHidden = false;

    this.audio = new Audio();
    this.audio.preload = 'metadata'; // 不预下载整首，点播放才流式加载，省移动流量
    this.audio.src = BUILTIN_SONG.url;
    this.audio.playsInline = true;
    this.audio.setAttribute?.('playsinline', '');
    this.audio.addEventListener('ended', () => this.next({ autoplay: true }));
    this.audio.addEventListener('play', () => this._emit());
    this.audio.addEventListener('pause', () => this._emit());
    this.audio.addEventListener('error', () => this._emit());
  }

  get hasTracks() {
    return this.tracks.length > 0;
  }

  get currentTrack() {
    return this.tracks[this.index] || null;
  }

  get isPlaying() {
    return Boolean(this.active && this.currentTrack && !this.audio.paused && !this.audio.ended);
  }

  get isPendingUnlock() {
    return Boolean(this.active && this.currentTrack && this.audio.paused);
  }

  _emit() {
    this.onChange(this);
  }

  async _openDb() {
    if (this.db || !('indexedDB' in window)) return this.db;
    try {
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('本地歌曲存储不可用，仅本次会话播放:', err);
      this.db = null;
    }
    return this.db;
  }

  async _saveToDb(item) {
    const db = await this._openDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({
          id: item.id,
          name: item.name,
          type: item.blob.type || 'audio/mpeg',
          blob: item.blob,
          addedAt: item.addedAt,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  /** 刷新后恢复播放列表；不自动出声，等用户点击播放（浏览器/iOS 解锁规则）。 */
  async restore() {
    const db = await this._openDb();
    if (!db) return 0;
    const rows = await new Promise((resolve) => {
      try {
        const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    rows.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
    let restored = 0;
    for (const row of rows) {
      if (!row?.blob) continue;
      this.tracks.push({
        id: row.id,
        name: displayName(row.name),
        blob: row.blob,
        url: URL.createObjectURL(row.blob),
        addedAt: row.addedAt || 0,
      });
      restored++;
    }
    // 内置歌曲始终排第一首并为默认曲目，本地歌曲追加其后轮播
    this.active = true;
    this.index = 0;
    if (!this.audio.src.endsWith(BUILTIN_SONG.url.replace('./', '')) && this.audio.paused) {
      this.audio.src = this.currentTrack.url;
    }
    this._emit();
    return restored;
  }

  /** 添加本地歌曲并立即播放第一首新歌；返回添加数量。 */
  async addFiles(fileList) {
    const files = Array.from(fileList || []).filter(isAudioFile);
    if (!files.length) return 0;
    const firstNewIndex = this.tracks.length;
    for (const file of files) {
      const item = {
        id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: displayName(file.name),
        blob: file,
        url: URL.createObjectURL(file),
        addedAt: Date.now(),
      };
      this.tracks.push(item);
      this._saveToDb(item);
    }
    this.active = true;
    await this.playAt(firstNewIndex);
    return files.length;
  }

  async playAt(index) {
    if (!this.hasTracks) return false;
    this.index = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    this.active = true;
    const track = this.currentTrack;
    if (this.audio.src !== track.url) this.audio.src = track.url;
    try {
      await this.audio.play();
    } catch {
      // 等待用户手势解锁，状态保持待播放
    }
    this._emit();
    return this.isPlaying;
  }

  /**
   * 自动播放尝试：同步调用 audio.play()（保住首次手势/微信回调的解锁资格），
   * 被浏览器政策拒绝时静默返回 false，等首次交互再试，不报错不弹窗。
   */
  tryAutoplay() {
    if (!this.active || !this.currentTrack) return Promise.resolve(false);
    if (this.isPlaying) return Promise.resolve(true);
    if (!this.audio.src) this.audio.src = this.currentTrack.url;
    let result;
    try {
      result = this.audio.play();
    } catch {
      return Promise.resolve(false);
    }
    return Promise.resolve(result)
      .then(() => {
        this._emit();
        return this.isPlaying;
      })
      .catch(() => {
        this._emit();
        return false;
      });
  }

  async toggle() {
    if (!this.currentTrack) return false;
    this.active = true;
    if (this.isPlaying) {
      this.audio.pause();
      this._emit();
      return false;
    }
    if (!this.audio.src) this.audio.src = this.currentTrack.url;
    try {
      await this.audio.play();
    } catch {}
    this._emit();
    return this.isPlaying;
  }

  async next({ autoplay = true } = {}) {
    if (!this.hasTracks) return null;
    const nextIndex = (this.index + 1) % this.tracks.length;
    if (autoplay || this.isPlaying) {
      await this.playAt(nextIndex);
    } else {
      this.index = nextIndex;
      this.audio.src = this.currentTrack.url;
      this._emit();
    }
    return this.currentTrack;
  }

  /** 切回内置音乐：暂停本地歌曲并退出本地模式（列表保留）。 */
  deactivate() {
    this.audio.pause();
    this.active = false;
    this._emit();
  }

  setPageHidden(hidden) {
    if (hidden) {
      this._wasPlayingBeforeHidden = this.isPlaying;
      if (this.isPlaying) this.audio.pause();
    } else if (this._wasPlayingBeforeHidden && this.active) {
      this._wasPlayingBeforeHidden = false;
      this.audio.play().catch(() => {});
    }
    this._emit();
  }
}
