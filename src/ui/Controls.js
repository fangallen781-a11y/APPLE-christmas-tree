import { THEMES, THEME_ORDER } from '../config/themes.js';
import { normalizeImageFile } from '../storage/PhotoStore.js';
import { MAX_SHARE_PHOTOS, treeShareUrl } from '../storage/TreeShare.js';
import { TreeShareDialog } from './TreeShareDialog.js';
import { BlessingFinale } from './BlessingFinale.js';
import { LocalMusicPlayer, isAudioFile } from '../audio/LocalMusicPlayer.js';
import {
  installMusicAutoplay,
  readMusicAutoplayWanted,
  writeMusicAutoplayWanted,
} from '../audio/MusicAutoplay.js';
import {
  getFullscreenElement,
  isFullscreenSupported,
  enterFullscreen,
  exitFullscreen,
} from './MobileLandscape.js';

const GREETING_STORAGE_KEY = 'galaxy_tree_greeting';
const BLESSING_STORAGE_KEY = 'galaxy_tree_blessing';
const DEFAULT_GREETING = 'Merry Christmas';

const DEFAULT_BLESSING = {
  to: 'TO: 亲爱的你',
  lines: [
    '圣诞快乐！',
    '但愿这个冬天，爱与好运同在，',
    '在无法预料的未来里，',
    '我们平安就好。',
    '祝眉目舒展，顺问冬安。',
  ],
};

export class Controls {
  constructor({ experience, handController, photoStore, sharedTree, sound = null, onOpeningPlaybackChange }) {
    this.experience = experience;
    this.handController = handController;
    this.photoStore = photoStore;
    this.sound = sound;
    this.shared = Boolean(sharedTree);
    this.openingPlaying = false;
    this.onOpeningPlaybackChange = onOpeningPlaybackChange;

    this.greetingEl = document.getElementById('greeting');
    this.btnRotate = document.getElementById('btn-rotate');
    this.btnReplay = document.getElementById('btn-replay');
    this.btnMode = document.getElementById('btn-mode');
    this.btnPhotoFireworks = document.getElementById('btn-photo-fireworks');
    this.modeLabel = document.getElementById('mode-label');
    this.themeGroup = document.getElementById('theme-group');
    this.selectQuality = document.getElementById('select-quality');
    this.btnCam = document.getElementById('btn-cam');
    this.btnPhotos = document.getElementById('btn-photos');
    this.photoBadge = document.getElementById('photo-badge');
    this.btnBlessing = document.getElementById('btn-blessing');
    this.btnReset = document.getElementById('btn-reset');
    this.btnFull = document.getElementById('btn-full');
    this.btnToolbarHide = document.getElementById('btn-toolbar-hide');
    this.btnToolbarShow = document.getElementById('btn-toolbar-show');
    this.btnSound = document.getElementById('btn-sound');
    this.btnMusicNext = document.getElementById('btn-music-next');
    this.btnMusicUpload = document.getElementById('btn-music-upload');
    this.btnMusicBuiltin = document.getElementById('btn-music-builtin');
    this.musicInput = document.getElementById('music-input');
    this.localMusic = new LocalMusicPlayer({ onChange: () => this.syncSoundUI() });
    // 默认歌单模式（含内置歌曲 All I Want for Christmas Is You）：合成曲先停，歌单自动播放
    this.sound?.setLocalMusicActive?.(true);
    // 自动播放偏好：默认开；用户手动关过音乐则记住，不再自动开
    this.musicAutoplayWanted = readMusicAutoplayWanted();
    this._musicAutoplay = null;
    this.toolbarHidden = false;

    this.photoInput = document.getElementById('photo-input');
    this.photoModal = document.getElementById('photo-modal');
    this.photoModalTitle = document.getElementById('photo-modal-title');
    this.photoModalStatus = document.getElementById('photo-modal-status');
    this.btnPhotoClose = document.getElementById('btn-photo-close');
    this.btnPhotoUpload = document.getElementById('btn-photo-upload');
    this.btnPhotoClear = document.getElementById('btn-photo-clear');
    this.photoGrid = document.getElementById('photo-grid');

    this.camHud = document.getElementById('cam-hud');
    this.handReticle = document.getElementById('hand-reticle');
    this.btnCamCollapse = document.getElementById('btn-cam-collapse');
    this.btnCamClose = document.getElementById('btn-cam-close');
    this.camCollapsed = false;
    this._lastReticle = { visible: false, px: -1, py: -1, locked: false, pinching: false };
    this.gestureBadge = document.getElementById('gesture-badge');
    this.camProgress = document.getElementById('cam-progress');
    this.camProgressBar = document.getElementById('cam-progress-bar');
    this.camError = document.getElementById('cam-error');
    this.statusEl = document.getElementById('status');
    this.hintEl = document.getElementById('hint');

    this.introPoetry = document.getElementById('intro-poetry');
    this.poetryLetter = document.getElementById('poetry-letter');
    this.poetryToEl = document.getElementById('poetry-to');
    this.poetryLinesEl = document.getElementById('poetry-lines');
    this.poetryTimers = [];
    this.poetryRunId = 0;
    this.finale = new BlessingFinale(
      document.getElementById('blessing-finale'),
      () => this.experience.targetTheme,
      (type, detail) => this.sound?.playFireworkEvent(type, detail)
    );
    this.plainFireworksActive = false;
    this._fontPreloadKey = '';
    this._fontPreloadPromise = null;

    this.blessingModal = document.getElementById('blessing-modal');
    this.btnBlessingClose = document.getElementById('btn-blessing-close');
    this.inputBlessingTo = document.getElementById('input-blessing-to');
    this.inputBlessingBody = document.getElementById('input-blessing-body');
    this.inputBlessingSender = document.getElementById('input-blessing-sender');
    this.inputBlessingFirework = document.getElementById('input-blessing-firework');
    this.btnBlessingSave = document.getElementById('btn-blessing-save');
    this.btnBlessingReset = document.getElementById('btn-blessing-reset');
    this.btnBlessingCancel = document.getElementById('btn-blessing-cancel');

    this.blessing = sharedTree ? sharedTree.blessing : this._loadBlessing();
    this._preloadBlessingFonts(this.blessing);

    this.themeButtons = new Map();
    this.editingGreeting = false;
    this.savedGreeting = (sharedTree ? sharedTree.greeting : localStorage.getItem(GREETING_STORAGE_KEY)) || DEFAULT_GREETING;

    this._initGreeting();
    this._initThemeDots();
    this._initHintText();
    this._bindEvents();
    this._initBubbleLightbox();
    this.applyThemeUI(this.experience.themeId);
    this.syncRotateUI();
    this.syncModeUI();
    this.syncFullscreenUI();
    this.syncSoundUI();
    this.sound?.setOnChange?.(() => this.syncSoundUI());
    // 进去自动播放：立即尝试 + 微信桥回调 + 首次任意触摸/点击兜底（被拒静默等待）
    this._musicAutoplay = installMusicAutoplay({
      tryPlay: () => this._tryAutoplayMusic(),
      isPlaying: () => this._isMusicPlaying(),
      isWanted: () => this.musicAutoplayWanted,
    });
    this.localMusic.restore().then((count) => {
      if (count > 0) {
        this.sound?.setLocalMusicActive(true);
        this.syncSoundUI();
        this._showToast(`已恢复 ${count} 首本地歌曲 · 点击音乐按钮播放`, 3600);
      }
      // 恢复完成后再试一次（首试可能因资源未就绪被拒）
      this._musicAutoplay?.attempt();
    });
    if (sharedTree) {
      document.body.classList.add('shared-mode');
      this.experience.setTheme(sharedTree.themeId);
      this.applyThemeUI(this.experience.themeId);
      this.btnBlessing.classList.add('hidden');
      this.greetingEl.removeAttribute('title');
      this.greetingEl.removeAttribute('aria-label');
      this.poetryLetter.removeAttribute('title');
      document.getElementById('photo-edit-actions').classList.add('hidden');
      const makeTree = document.getElementById('make-own-tree');
      makeTree.href = treeShareUrl();
      makeTree.classList.remove('hidden');
      for (const photo of sharedTree.photos) {
        this.experience.photoWall.addPhoto({ id: photo.id, dataUrl: photo.url });
      }
      this.refreshPhotoUI();
    } else {
      this.storedPhotosReady = this._loadStoredPhotos();
      new TreeShareDialog(() => ({
        greeting: this.savedGreeting,
        blessing: this.blessing,
        themeId: this.experience.themeId,
        photos: [], // 隐私：照片不进云端分享，只存本机 IndexedDB
        captureTree: () => this.experience.captureTreePosterFrame(),
      }));
    }

    this._initMobileCoreDock();
    this.setToolbarHidden(true);
  }

  // 手机端核心 dock：手势/音乐/照片常显，三条杠收纳其余功能。
  // 移动的是原按钮节点（不复制），状态/监听不丢；切回桌面宽度时按占位注释归位，
  // 桌面端布局与行为完全不变。
  _initMobileCoreDock() {
    this.mobileCoreDock = document.getElementById('mobile-core-dock');
    this._mobileDockActive = false;
    if (!this.mobileCoreDock || typeof window.matchMedia !== 'function') return;
    const coreButtons = [this.btnCam, this.btnSound, this.btnPhotos, this.btnToolbarShow].filter(Boolean);
    const placeholders = coreButtons.map((btn) => {
      const mark = document.createComment('core-dock-slot');
      btn.parentNode?.insertBefore(mark, btn);
      return mark;
    });
    const mq = window.matchMedia('(max-width: 820px), (max-height: 500px) and (pointer: coarse)');
    const apply = () => {
      this._mobileDockActive = mq.matches;
      if (mq.matches) {
        for (const btn of coreButtons) this.mobileCoreDock.appendChild(btn);
      } else {
        coreButtons.forEach((btn, i) => placeholders[i].parentNode?.insertBefore(btn, placeholders[i].nextSibling));
      }
      // dock 内三条杠常显可开合；桌面仍是工具栏收起时才出现
      this.btnToolbarShow?.classList.toggle('hidden', !this.toolbarHidden && !this._mobileDockActive);
    };
    apply();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', apply);
    else if (typeof mq.addListener === 'function') mq.addListener(apply);

    // 首次进入一次性高亮引导：图标依次弹跳发光，之后不再打扰（本机记住）
    const GUIDE_KEY = 'galaxy_tree_core_dock_guide';
    let seen = true;
    try { seen = localStorage.getItem(GUIDE_KEY) === 'seen'; } catch { seen = true; }
    if (this._mobileDockActive && !seen) {
      const finishGuide = () => {
        this.mobileCoreDock.classList.remove('core-guide');
        try { localStorage.setItem(GUIDE_KEY, 'seen'); } catch { /* 忽略 */ }
      };
      // 等开场树形显现后再引导，避免动画在加载屏后播完
      setTimeout(() => {
        if (!this._mobileDockActive) return;
        this.mobileCoreDock.classList.add('core-guide');
        setTimeout(finishGuide, 5200);
      }, 1600);
      this.mobileCoreDock.addEventListener('pointerdown', finishGuide, { once: true, passive: true });
    }
  }

  _loadBlessing() {
    try {
      const raw = localStorage.getItem(BLESSING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const to = typeof parsed?.to === 'string' ? parsed.to : DEFAULT_BLESSING.to;
        const lines = Array.isArray(parsed?.lines)
          ? parsed.lines.filter((s) => typeof s === 'string')
          : DEFAULT_BLESSING.lines;
        if (to || lines.length) {
          return {
            to,
            lines,
            sender: typeof parsed.sender === 'string' ? parsed.sender : '',
            fireworkText: typeof parsed.fireworkText === 'string' ? parsed.fireworkText : '',
          };
        }
      }
    } catch {
      // 忽略损坏的本地缓存
    }
    return { to: DEFAULT_BLESSING.to, lines: [...DEFAULT_BLESSING.lines] };
  }

  _hasCustomBlessing() {
    const greeting = this.savedGreeting?.trim();
    const { to, lines, sender, fireworkText } = this.blessing;
    const recipient = to.trim();
    const message = lines.map(line => line.trim()).filter(Boolean).join('\n');
    return Boolean(
      sender?.trim() || fireworkText?.trim() ||
      (greeting && greeting !== DEFAULT_GREETING) ||
      (recipient && recipient !== DEFAULT_BLESSING.to) ||
      (message && message !== DEFAULT_BLESSING.lines.join('\n'))
    );
  }

  openBlessingModal() {
    if (this.shared) return;
    this.cancelIntroPoetry();
    this.inputBlessingTo.value = this.blessing.to;
    this.inputBlessingBody.value = this.blessing.lines.join('\n');
    this.inputBlessingSender.value = this.blessing.sender || '';
    this.inputBlessingFirework.value = this.blessing.fireworkText || '';
    this.blessingModal.classList.remove('hidden');
    this.inputBlessingBody.focus();
  }

  closeBlessingModal() {
    this.blessingModal.classList.add('hidden');
  }

  _getBlessingChars(blessing = this.blessing) {
    const text = [blessing?.to, ...(blessing?.lines || []), blessing?.sender, blessing?.fireworkText || '圣诞快乐']
      .join('').replace(/\s+/g, '');
    return Array.from(new Set(text));
  }

  _preloadBlessingFonts(blessing = this.blessing) {
    const chars = this._getBlessingChars(blessing);
    const key = chars.join('');
    if (!key || !document.fonts?.load) {
      return Promise.resolve(false);
    }
    if (this._fontPreloadKey === key && this._fontPreloadPromise) {
      return this._fontPreloadPromise;
    }

    const promise = Promise.all(chars.map((ch) => document.fonts.load('400 24px "Long Cang"', ch)))
      .then((results) => {
        const faces = new Set();
        for (const list of results) {
          for (const face of list || []) {
            faces.add(face);
          }
        }
        const allLoaded = faces.size > 0 && Array.from(faces).every((face) => face.status === 'loaded');
        if (!allLoaded && this._fontPreloadPromise === promise) {
          this._fontPreloadKey = '';
          this._fontPreloadPromise = null;
        }
        return allLoaded;
      })
      .catch(() => {
        if (this._fontPreloadPromise === promise) {
          this._fontPreloadKey = '';
          this._fontPreloadPromise = null;
        }
        return false;
      });

    this._fontPreloadKey = key;
    this._fontPreloadPromise = promise;
    return promise;
  }

  _waitForBlessingFonts(blessing, timeoutMs = 2200) {
    const preload = this._preloadBlessingFonts(blessing);
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }, timeoutMs);

      preload.then((ready) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(ready);
        }
      });
    });
  }

  cancelIntroPoetry() {
    if (!this.plainFireworksActive) this.finale.cancel();
    if (!this.experience.fireworkCountdown) this.experience.cancelCountdown();
    this._clearIntroPoetry();
    this._setOpeningPlaying(false);
  }

  _clearIntroPoetry() {
    this.poetryRunId += 1;
    for (const id of this.poetryTimers) {
      clearTimeout(id);
    }
    this.poetryTimers = [];
    if (!this.introPoetry) return;
    this.introPoetry.classList.add('hidden');
    this.introPoetry.classList.remove('is-visible', 'is-fading');
    this.poetryToEl.textContent = '';
    this.poetryLinesEl.innerHTML = '';
  }

  _setOpeningPlaying(playing) {
    if (Boolean(this.openingPlaying) === playing) return;
    this.openingPlaying = playing;
    this.onOpeningPlaybackChange?.();
  }

  async playIntroPoetry() {
    // Blessing poetry runs for timing/fireworks flow; its text layer is
    // hidden by CSS in the textless interface.
    if (
      !this.introPoetry || this.experience.mode !== 'TREE' || this.experience.photoFireworks.playing ||
      !this.blessingModal.classList.contains('hidden')
    ) return;
    this.cancelIntroPoetry();
    this._setOpeningPlaying(true);
    const runId = this.poetryRunId;

    const preloadPromise = this._preloadBlessingFonts(this.blessing);
    const fontReady = await this._waitForBlessingFonts(this.blessing, 2200);
    if (runId !== this.poetryRunId || !this.introPoetry) return;

    this.introPoetry.classList.toggle('poetry-font-ready', fontReady);
    if (!fontReady) {
      preloadPromise.then((ready) => {
        if (
          ready &&
          runId === this.poetryRunId &&
          this.introPoetry &&
          !this.introPoetry.classList.contains('hidden') &&
          !this.introPoetry.classList.contains('is-fading')
        ) {
          this.introPoetry.classList.add('poetry-font-ready');
        }
      });
    }

    const schedule = (fn, delay) => {
      const id = setTimeout(fn, delay);
      this.poetryTimers.push(id);
      return id;
    };

    this.introPoetry.classList.remove('hidden', 'is-fading');
    requestAnimationFrame(() => {
      if (runId === this.poetryRunId) this.introPoetry.classList.add('is-visible');
    });

    // 右侧祝福语逐字打印
    const cursor = document.createElement('span');
    cursor.className = 'typing-cursor';

    let t = 80;
    let lastCharacterAt = t;
    const toChars = Array.from(this.blessing.to || '');
    if (toChars.length) {
      toChars.forEach((_, i) => {
        schedule(() => {
          this.poetryToEl.textContent = toChars.slice(0, i + 1).join('');
          this.poetryToEl.appendChild(cursor);
        }, t);
        t += 36;
      });
      lastCharacterAt = t - 36;
      t += 160;
    }

    (this.blessing.lines || []).forEach((lineText) => {
      const lineDiv = document.createElement('div');
      lineDiv.className = 'poetry-line';
      this.poetryLinesEl.appendChild(lineDiv);

      const chars = Array.from(lineText);
      if (!chars.length) {
        t += 90;
        return;
      }
      chars.forEach((_, ci) => {
        schedule(() => {
          lineDiv.textContent = chars.slice(0, ci + 1).join('');
          lineDiv.appendChild(cursor);
        }, t);
        t += 38;
      });
      lastCharacterAt = t - 38;
      t += 120;
    });

    // 最后一个字出现后淡出 3 秒，再检查是否有内容可播放。
    schedule(() => {
      cursor.remove();
      this.introPoetry.classList.add('is-fading');
      this.introPoetry.classList.remove('is-visible');
      schedule(async () => {
        this._clearIntroPoetry();
        if (!this._hasCustomBlessing()) {
          const finaleRunId = this.poetryRunId;
          await this.storedPhotosReady;
          if (finaleRunId !== this.poetryRunId) return;
          if (this.experience.mode !== 'TREE' || !this.experience.photoWall.items.some(photo => photo.dataUrl)) {
            this._setOpeningPlaying(false);
            return;
          }
        }
        this.finale.play(this.blessing, () => {
          /* fireworks removed */
          this._setOpeningPlaying(false);
        });
      }, 3000);
    }, lastCharacterAt);
  }

  _initGreeting() {
    this.greetingEl.textContent = DEFAULT_GREETING;
  }

  _initThemeDots() {
    this.themeGroup.innerHTML = '';
    for (const id of THEME_ORDER) {
      const theme = THEMES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-dot';
      btn.style.background = theme.swatch;
      btn.title = theme.name;
      btn.setAttribute('aria-label', `切换${theme.name}主题`);
      btn.dataset.themeId = id;
      btn.addEventListener('click', () => {
        this.experience.setTheme(id);
        this.applyThemeUI(id);
        this.sound?.playSfx('theme');
      });
      this.themeGroup.appendChild(btn);
      this.themeButtons.set(id, btn);
    }
  }

  _initHintText() {
    this._hintTipTimer = 0;
    this._autoplayHintActive = false;
    this._updateHintText = () => {
      this.viewportW = this.experience.canvas.clientWidth || window.innerWidth;
      this.viewportH = this.experience.canvas.clientHeight || window.innerHeight;
      if (!this.hintEl || this.hintEl.classList.contains('is-toast')) return;
      const compact = this.experience.mobile || this.viewportW <= 820;
      if (compact) {
        this.hintEl.textContent = '';
      } else {
        this.hintEl.textContent = '';
      }
    };
    this._updateHintText();
    window.addEventListener('resize', this._updateHintText);
  }

  _showToast(message, durationMs = 2600) {
    // Textless interface: feedback is icon/state based, no visible toast text.
    if (!this.hintEl || !message) return;
    clearTimeout(this._hintTipTimer);
    this._autoplayHintActive = false;
    this.hintEl.textContent = '';
    this.hintEl.setAttribute('aria-label', message);
    this.hintEl.classList.add('is-toast');
    this._hintTipTimer = setTimeout(() => {
      this._autoplayHintActive = false;
      this.hintEl.classList.remove('is-toast');
      this._updateHintText?.();
    }, durationMs);
  }

  _isMusicPlaying() {
    return this.localMusic?.active && this.localMusic?.hasTracks
      ? this.localMusic.isPlaying
      : Boolean(this.sound?.isPlaying);
  }

  _setMusicAutoplayWanted(wanted) {
    this.musicAutoplayWanted = Boolean(wanted);
    writeMusicAutoplayWanted(this.musicAutoplayWanted);
  }

  /** 自动播放尝试：同步触发播放（保住手势/微信解锁资格），被拒静默返回 false。 */
  _tryAutoplayMusic() {
    if (!this.musicAutoplayWanted) return Promise.resolve(false);
    if (this.localMusic?.active && this.localMusic?.hasTracks) {
      return this.localMusic.tryAutoplay();
    }
    if (this.sound) {
      return Promise.resolve(this.sound.unlock({ fromGesture: true })).then(() =>
        Boolean(this.sound?.isPlaying)
      );
    }
    return Promise.resolve(false);
  }

  showAutoplayHint() {
    const pending =
      this.musicAutoplayWanted &&
      (this.localMusic?.active && this.localMusic?.hasTracks
        ? this.localMusic.isPendingUnlock
        : Boolean(this.sound?.isPendingUnlock));
    if (!pending) return;
    this._showToast('音乐已默认开启 · 点击任意处开始播放', 4200);
    this._autoplayHintActive = true;
  }

  _showFullscreenFallbackTip() {
    const ua = navigator?.userAgent || '';
    const message = /MicroMessenger/i.test(ua)
      ? '微信内不支持网页全屏，请点右上角「···」用浏览器打开'
      : /iPhone|iPod/i.test(ua)
        ? 'iPhone 浏览器不支持按钮全屏，可「添加到主屏幕」或隐藏工具栏'
        : '当前浏览器不支持网页全屏';
    this._showToast(message, 4500);
  }

  applyThemeUI(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;
    const root = document.documentElement.style;
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-soft', theme.accentSoft);
    root.setProperty('--greeting-color', theme.textColor);
    root.setProperty('--greeting-shadow', theme.textShadow);

    for (const [id, btn] of this.themeButtons) {
      btn.classList.toggle('active', id === themeId);
    }
  }

  syncRotateUI() {
    const auto = this.experience.autoRotate;
    this.btnRotate.textContent = auto ? '❚❚' : '▶';
    this.btnRotate.setAttribute('aria-label', auto ? '暂停自动旋转' : '继续自动旋转');
  }

  syncModeUI() {
    const isScatter = this.experience.mode === 'SCATTER';
    const isFocus = this.experience.mode === 'FOCUS';
    const hideGreeting = isScatter || isFocus;
    this._syncGreetingVisibility();
    if (hideGreeting && this.openingPlaying) {
      this.cancelIntroPoetry();
    }
    if (this.modeLabel) this.modeLabel.textContent = ''; this.btnMode.title = isScatter ? '聚合成树' : '星云散开'; this.btnMode.setAttribute('aria-label', this.btnMode.title);
    this.btnMode.classList.toggle('active', hideGreeting);
  }

  _syncGreetingVisibility() {
    const hidden = false;
    if (hidden && this.editingGreeting) this._finishEditGreeting(true);
    this.greetingEl.inert = hidden;
    this.greetingEl.classList.toggle('greeting-hidden', hidden);
  }

  updateStatus({ count, ms, mode, theme, fps }) {
    const modeText =
      mode === 'SCATTER' ? '星云态' : mode === 'FOCUS' ? '照片聚焦' : '圣诞树';
    const fpsPart = fps ? ` · ${fps} FPS` : '';
    const timePart = ms !== undefined ? ` · ${ms} ms` : '';
    this.statusEl.textContent = ''; this.statusEl.setAttribute('aria-label', `${count} ${theme} ${modeText}${fpsPart}${timePart}`);
  }

  syncPhotoFireworksUI(playing, failed) {
    this.btnPhotoFireworks?.classList.toggle('active', playing);
    this.btnPhotoFireworks?.setAttribute('aria-pressed', String(playing));
    
    this._syncGreetingVisibility();
    if (!playing && this.plainFireworksActive) {
      this.plainFireworksActive = false;
      this.finale.cancel();
    }
    if (failed) {
      this.openPhotoModal();
      this._setPhotoModalStatus('这些照片暂时无法读取，烟花秀没有播放。');
    }
  }

  playFireworksWithoutPhotos(complete) {
    this.plainFireworksActive = true;
    this.finale.play(this.blessing, complete, { standalone: true });
  }

  async _loadStoredPhotos() {
    if (!this.photoStore) return;
    await this.photoStore.init();
    const list = await this.photoStore.getAll();
    for (const item of list) {
      this.experience.photoWall.addPhoto(item);
    }
    this.refreshPhotoUI();
  }

  _setPhotoModalStatus(message) {
    if (!this.photoModalStatus) return;
    this.photoModalStatus.textContent = message || '';
    this.photoModalStatus.classList.toggle('hidden', !message);
  }

  refreshPhotoUI() {
    const items = this.experience.photoWall.items;
    const count = items.length;
    this.photoBadge.textContent = String(count);
    this.photoBadge.classList.toggle('hidden', count === 0);

    if (this.photoModalTitle) {
      this.photoModalTitle.textContent = this.shared
        ? '星河照片挂件'
        : `星河照片挂件（${count} / ${MAX_SHARE_PHOTOS}）`;
    }
    if (!this.shared) {
      if (this.btnPhotoUpload) {
        this.btnPhotoUpload.disabled = count >= MAX_SHARE_PHOTOS;
      }
      if (count >= MAX_SHARE_PHOTOS && !this.photoModalStatus?.textContent) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，如需更换请先删除已有照片。`
        );
      } else if (
        count < MAX_SHARE_PHOTOS &&
        this.photoModalStatus?.textContent?.includes('如需更换请先删除')
      ) {
        this._setPhotoModalStatus('');
      }
    }

    this.photoGrid.innerHTML = '';
    if (!count) {
      const empty = document.createElement('div');
      empty.className = 'photo-empty';
      empty.textContent = '✦'; empty.title = '上传照片';
      this.photoGrid.appendChild(empty);
      return;
    }

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'photo-thumb-card';
      card.title = '点击在 3D 场景中聚焦观赏';

      const img = document.createElement('img');
      img.src = item.dataUrl;
      img.alt = '照片挂件';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'photo-thumb-del';
      del.textContent = '×';
      del.title = '删除照片';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.photoStore?.remove(item.id);
        this.experience.photoWall.removePhoto(item.id);
        if (this.experience.focusedPhotoId === item.id) {
          this.experience.exitFocus();
        }
        this.refreshPhotoUI();
      });

      card.addEventListener('click', () => {
        if (!this.experience.photoWall.visible) {
          this.experience.photoWall.setVisible(true);
        }
        this.closePhotoModal();
        this.experience.focusPhoto(item.id);
        this.syncModeUI();
      });

      card.appendChild(img);
      if (!this.shared) card.appendChild(del);
      this.photoGrid.appendChild(card);
    }
  }

  // --- Bubble tap: place / view a photo (icon-only UI, no visible text) ---
  _initBubbleLightbox() {
    this._pendingBubbleIndex = null;
    const wrap = document.createElement('div');
    wrap.className = 'bubble-lightbox hidden';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', '泡泡照片');
    wrap.innerHTML = `
      <div class="bubble-lightbox-card">
        <img class="bubble-lightbox-img" alt="" />
        <div class="bubble-lightbox-actions">
          <button type="button" class="tool-btn bubble-lightbox-replace" title="更换照片" aria-label="更换照片">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5m0 0-4 4m4-4 4 4"/><path d="M4 19h16"/></svg>
          </button>
          <button type="button" class="tool-btn bubble-lightbox-close" title="关闭" aria-label="关闭">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    this.bubbleLightbox = wrap;
    this.bubbleLightboxImg = wrap.querySelector('.bubble-lightbox-img');
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) this._closeBubbleLightbox();
    });
    wrap.querySelector('.bubble-lightbox-close').addEventListener('click', () => this._closeBubbleLightbox());
    wrap.querySelector('.bubble-lightbox-replace').addEventListener('click', () => {
      const index = this._lightboxBubbleIndex;
      this._closeBubbleLightbox();
      if (index != null) this._pickPhotoForBubble(index);
    });
    // Experience locks the tapped bubble on pointerdown (rotation-proof).
    this.experience.onBubbleTap = (bubble) => this.handleBubbleTap(bubble);
  }

  handleBubbleTap({ index, photoId }) {
    const item = photoId
      ? this.experience.photoWall.items.find((it) => it.id === photoId)
      : null;
    if (item?.dataUrl) {
      // Filled bubble: view large, with an icon to replace the photo.
      this._lightboxBubbleIndex = index;
      this.bubbleLightboxImg.src = item.dataUrl;
      this.bubbleLightbox.classList.remove('hidden');
      return true;
    }
    // Empty bubble: pick a photo to place into exactly this bubble.
    this._pickPhotoForBubble(index);
    return true;
  }

  _pickPhotoForBubble(index) {
    if (this.shared) return;
    this._pendingBubbleIndex = index;
    if (this.photoInput) {
      this.photoInput.multiple = false;
      this.photoInput.click();
    }
  }

  _closeBubbleLightbox() {
    this.bubbleLightbox?.classList.add('hidden');
    if (this.bubbleLightboxImg) this.bubbleLightboxImg.removeAttribute('src');
    this._lightboxBubbleIndex = null;
  }

  openPhotoModal() {
    this._setPhotoModalStatus('');
    this.refreshPhotoUI();
    this.photoModal.classList.remove('hidden');
  }

  closePhotoModal() {
    this.photoModal.classList.add('hidden');
  }

  setCamCollapsed(collapsed) {
    this.camCollapsed = Boolean(collapsed);
    this.camHud?.classList.toggle('is-collapsed', this.camCollapsed);
    this.handController?.setPreviewVisible(!this.camCollapsed);
    if (this.btnCamCollapse) {
      this.btnCamCollapse.title = this.camCollapsed ? '展开' : '收起'; this.btnCamCollapse.style.transform = this.camCollapsed ? 'rotate(180deg)' : '';
      this.btnCamCollapse.setAttribute('aria-label', this.camCollapsed ? '展开摄像头画面' : '收起摄像头画面');
    }
  }

  handleCamState({ active, loading, message, error, progress }) {
    const isActive = Boolean(active);
    this.btnCam.classList.toggle('active', isActive);
    this.btnCam.classList.toggle('is-loading', Boolean(loading));
    // 移动端环形进度（CSS 媒体查询控制显示，无文字）；桌面端不渲染该环
    this.btnCam.style.setProperty('--cam-progress', String(loading && typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : 0));
    if (error) { this.btnCam.classList.remove('is-error'); void this.btnCam.offsetWidth; this.btnCam.classList.add('is-error'); } else if (isActive || loading) this.btnCam.classList.remove('is-error');
    document.body.classList.toggle('gesture-active', isActive);
    this.experience.setGesturePerformanceMode(isActive);
    if (isActive) {
      this.handController?.setPreviewVisible(!this.camCollapsed);
    } else {
      this.updateReticle({ visible: false });
    }
    if (active || loading || error) {
      this.camHud.classList.remove('hidden');
    } else {
      this.camHud.classList.add('hidden');
    }
    if (this.camProgress && this.camProgressBar) {
      if (loading && typeof progress === 'number') {
        this.camProgress.classList.remove('hidden');
        this.camProgressBar.style.width = `${Math.max(4, Math.min(100, progress))}%`;
      } else {
        this.camProgress.classList.add('hidden');
        this.camProgressBar.style.width = '0%';
      }
    }
    if (error) {
      this.setCamCollapsed(false);
      this.camError.textContent = ''; this.camError.setAttribute('aria-label', error); this.camError.title = error;
      this.camError.classList.remove('hidden');
      this.gestureBadge.textContent = ''; this.gestureBadge.title = '手势不可用';
      this.gestureBadge.classList.remove('active');
    } else {
      this.camError.classList.add('hidden');
      if (message) {
        this.gestureBadge.textContent = ''; this.gestureBadge.title = message;
      }
    }
  }

  handleGestureLabel(text, detected) {
    this.gestureBadge.textContent = ''; this.gestureBadge.title = text || '';
    this.gestureBadge.classList.toggle('active', Boolean(detected));
    if (!detected) {
      this.updateReticle({ visible: false });
    }
  }

  updateReticle({ visible, x = 0.5, y = 0.5, locked = false, pinching = false }) {
    if (!this.handReticle) return;
    const prev = this._lastReticle;
    if (!visible) {
      if (!prev.visible) return;
      prev.visible = false;
      prev.locked = false;
      prev.pinching = false;
      this.handReticle.classList.add('hidden');
      this.handReticle.classList.remove('is-locked', 'is-pinching');
      return;
    }

    if (!prev.visible) {
      this.handReticle.classList.remove('hidden');
    }
    const nextLocked = Boolean(locked);
    if (nextLocked !== prev.locked) {
      this.handReticle.classList.toggle('is-locked', nextLocked);
      prev.locked = nextLocked;
    }
    const nextPinching = Boolean(pinching);
    if (nextPinching !== prev.pinching) {
      this.handReticle.classList.toggle('is-pinching', nextPinching);
      prev.pinching = nextPinching;
    }
    const px = (x * this.viewportW).toFixed(1);
    const py = (y * this.viewportH).toFixed(1);
    if (!prev.visible || px !== prev.px || py !== prev.py) {
      this.handReticle.style.translate = `calc(${px}px - 50%) calc(${py}px - 50%)`;
      prev.px = px;
      prev.py = py;
    }
    prev.visible = true;
  }

  _beginEditGreeting() {
    if (this.shared || this.editingGreeting) return;
    this.editingGreeting = true;
    this.savedGreeting = this.greetingEl.textContent.trim() || DEFAULT_GREETING;
    this.greetingEl.contentEditable = 'true';
    this.greetingEl.focus();

    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(this.greetingEl);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  _finishEditGreeting(save) {
    if (!this.editingGreeting) return;
    this.editingGreeting = false;
    this.greetingEl.contentEditable = 'false';

    if (save) {
      const next = this.greetingEl.textContent.replace(/\s+/g, ' ').trim();
      this.savedGreeting = next || DEFAULT_GREETING;
      this.greetingEl.textContent = this.savedGreeting;
      localStorage.setItem(GREETING_STORAGE_KEY, this.savedGreeting);
    } else {
      this.greetingEl.textContent = this.savedGreeting;
    }
  }

  syncFullscreenUI() {
    if (!this.btnFull) return;
    const active = Boolean(getFullscreenElement());
    this.btnFull.classList.toggle('active', active);
    this.btnFull.title = active ? '退出全屏' : '全屏';
    this.btnFull.setAttribute('aria-label', active ? '退出全屏' : '切换全屏');
  }

  syncSoundUI() {
    const localActive = Boolean(this.localMusic?.active && this.localMusic?.hasTracks);
    const playing = localActive ? this.localMusic.isPlaying : Boolean(this.sound?.isPlaying);
    // pending（呼吸提示）只在想自动播放却被政策挡住时亮；手动关掉后不亮、不再自动开
    const pending =
      this.musicAutoplayWanted &&
      (localActive ? this.localMusic.isPendingUnlock : Boolean(this.sound?.isPendingUnlock));
    const on = playing || pending;
    const trackName = localActive
      ? this.localMusic.currentTrack?.name || ''
      : this.sound?.currentTrack?.name || '';
    // 歌单⇄合成曲切换按钮常显：歌单模式点它切合成曲，反之切回歌单
    this.btnMusicBuiltin?.classList.remove('hidden');
    if (this.btnMusicBuiltin) {
      this.btnMusicBuiltin.title = localActive ? '切回内置合成音乐' : '切回歌单';
      this.btnMusicBuiltin.setAttribute('aria-label', localActive ? '恢复内置合成音乐' : '切回歌单');
    }
    this.btnMusicUpload?.classList.toggle('active', localActive);
    if (this.btnSound) {
      this.btnSound.classList.toggle('active', playing);
      this.btnSound.classList.toggle('pending', pending);
      this.btnSound.setAttribute('aria-pressed', String(on));
      this.btnSound.setAttribute(
        'aria-label',
        playing ? '关闭音乐与音效' : pending ? '音乐已默认开启，点击开始播放' : '开启音乐与音效'
      );
      this.btnSound.title = pending
        ? `音乐已默认开启，点击开始播放${trackName ? ` · ${trackName}` : ''} (M)`
        : `${playing ? '关闭' : '开启'}音乐与音效${trackName ? ` · ${trackName}` : ''} (M)`;
    }
    if (playing && this._autoplayHintActive && this.hintEl?.classList.contains('is-toast')) {
      this._autoplayHintActive = false;
      clearTimeout(this._hintTipTimer);
      this.hintEl.classList.remove('is-toast');
      this._updateHintText?.();
    }
    if (this.btnMusicNext) {
      this.btnMusicNext.title = localActive
        ? `切换本地歌曲${trackName ? `：${trackName}` : ''} (N)`
        : `切换内置曲目${trackName ? `：${trackName}` : ''} (N)`;
    }
  }

  async _switchTrack() {
    this._setMusicAutoplayWanted(true);
    if (this.localMusic?.active && this.localMusic.hasTracks) {
      const track = await this.localMusic.next();
      if (track?.name) this._showToast(`正在播放：${track.name}`);
      this.syncSoundUI();
      return;
    }
    const track = await this.sound?.nextTrack();
    if (track?.name) this._showToast(`正在播放：${track.name}`);
  }

  async _toggleSound() {
    // 手动开关即偏好：关掉后记住，不再自动开；再打开则恢复自动播放意愿
    this._setMusicAutoplayWanted(!this._isMusicPlaying());
    if (this.localMusic?.active && this.localMusic.hasTracks) {
      this.sound?.unlock({ fromGesture: true });
      const playing = await this.localMusic.toggle();
      if (playing && this.localMusic.currentTrack?.name) {
        this._showToast(`正在播放：${this.localMusic.currentTrack.name}`);
      }
      this.syncSoundUI();
      return;
    }
    this.sound?.toggle();
  }

  async _addLocalSongs(fileList) {
    const files = Array.from(fileList || []).filter(isAudioFile);
    if (!files.length) {
      this._showToast('没有识别到音频文件，请选择 mp3 / m4a / wav 等歌曲');
      return;
    }
    this._setMusicAutoplayWanted(true);
    this.sound?.setLocalMusicActive(true);
    this.sound?.unlock({ fromGesture: true });
    const added = await this.localMusic.addFiles(files);
    if (added > 0) {
      const name = this.localMusic.currentTrack?.name || '';
      this._showToast(
        added > 1 ? `已添加 ${added} 首歌曲 · 正在播放：${name}` : `正在播放：${name}`,
        3600
      );
    }
    this.syncSoundUI();
  }

  async _restoreBuiltinMusic() {
    this._setMusicAutoplayWanted(true);
    // 合成曲模式下再点此按钮：切回歌单（内置歌曲+本地歌曲）并播放当前曲
    if (!this.localMusic?.active && this.localMusic?.hasTracks) {
      this.sound?.setLocalMusicActive(true);
      this.sound?.unlock({ fromGesture: true });
      const playing = await this.localMusic.toggle();
      if (playing && this.localMusic.currentTrack?.name) {
        this._showToast(`正在播放：${this.localMusic.currentTrack.name}`);
      }
      this.syncSoundUI();
      return;
    }
    this.localMusic?.deactivate();
    this.sound?.setLocalMusicActive(false);
    if (this.sound) {
      this.sound.enabled = true;
      this.sound.readyToPlay = true;
      await this.sound.unlock({ fromGesture: true });
      if (this.sound.ctx?.state === 'running' && !this.sound.musicTimer) {
        this.sound.startMusicPlayback();
      }
      this._showToast(`正在播放：${this.sound.currentTrack?.name || '内置音乐'}`);
    }
    this.syncSoundUI();
  }

  _toggleFullscreen() {
    if (getFullscreenElement()) {
      exitFullscreen();
      return;
    }
    if (!isFullscreenSupported()) {
      this._showFullscreenFallbackTip();
      return;
    }
    enterFullscreen().then((ok) => {
      if (!ok) this._showFullscreenFallbackTip();
    });
  }

  setToolbarHidden(hidden) {
    const toolbar = this.btnToolbarHide.closest('.toolbar');
    const moveFocus = hidden ? toolbar.contains(document.activeElement) : document.activeElement === this.btnToolbarShow;
    this.toolbarHidden = Boolean(hidden);
    toolbar.inert = this.toolbarHidden;
    document.body.classList.toggle('toolbar-hidden', this.toolbarHidden);
    // 手机 dock 内三条杠常显（点它开合其余功能）；桌面保持收起时才出现
    this.btnToolbarShow.classList.toggle('hidden', !this.toolbarHidden && !this._mobileDockActive);
    this.btnToolbarShow.setAttribute('aria-expanded', String(!this.toolbarHidden));
    if (moveFocus) (hidden ? this.btnToolbarShow : this.btnRotate).focus({ preventScroll: true });
  }

  startFireworks() { return; // fireworks removed
    if (this.experience.photoFireworks.playing || !this.experience.startPhotoFireworks()) return;
    this.cancelIntroPoetry();
    if (this.experience.mobile || this.viewportW <= 820) this.setToolbarHidden(true);
  }

  _bindEvents() {
    this.btnRotate.addEventListener('click', () => {
      this.experience.setAutoRotate(!this.experience.autoRotate);
      this.syncRotateUI();
    });

    this.btnReplay?.addEventListener('click', () => {
      this.experience.replayIntro();
      this.syncModeUI();
    });

    this.btnMode.addEventListener('click', () => {
      const nextMode = this.experience.mode === 'TREE' ? 'SCATTER' : 'TREE';
      this.experience.setMode(nextMode);
      this.syncModeUI();
      this.sound?.playSfx(nextMode === 'SCATTER' ? 'explode' : 'gather');
    });

    this.selectQuality.addEventListener('change', (e) => {
      this.experience.setQuality(e.target.value);
    });

    this.btnCam.addEventListener('pointerdown', () => this.handController.schedulePreload?.(true), { passive: true });
    this.btnCam.addEventListener('click', () => {
      this.handController.toggle();
    });

    this.btnCamCollapse?.addEventListener('click', () => {
      this.setCamCollapsed(!this.camCollapsed);
    });

    this.btnCamClose.addEventListener('click', () => {
      this.handController.stop();
    });

    this.btnPhotos?.addEventListener('click', () => this.openPhotoModal());
    this.btnBlessing?.addEventListener('click', () => this.openBlessingModal());
    this.poetryLetter?.addEventListener('click', () => this.openBlessingModal());
    this.btnBlessingClose?.addEventListener('click', () => this.closeBlessingModal());
    this.btnBlessingCancel?.addEventListener('click', () => this.closeBlessingModal());
    this.blessingModal?.addEventListener('click', (e) => {
      if (e.target === this.blessingModal) this.closeBlessingModal();
    });
    this.btnBlessingReset?.addEventListener('click', () => {
      this.inputBlessingTo.value = DEFAULT_BLESSING.to;
      this.inputBlessingBody.value = DEFAULT_BLESSING.lines.join('\n');
      this.inputBlessingSender.value = '';
      this.inputBlessingFirework.value = '';
    });
    this.btnBlessingSave?.addEventListener('click', () => {
      const to = this.inputBlessingTo.value.trim();
      const lines = this.inputBlessingBody.value
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      this.blessing = {
        ...(to || lines.length ? { to, lines } : DEFAULT_BLESSING),
        sender: this.inputBlessingSender.value.trim(),
        fireworkText: this.inputBlessingFirework.value.trim(),
      };
      localStorage.setItem(BLESSING_STORAGE_KEY, JSON.stringify(this.blessing));
      this.closeBlessingModal();
      if (this.experience.mode !== 'TREE') this.experience.setMode('TREE');
      if (this.experience.introCompleted) this.playIntroPoetry();
    });
    this.btnPhotoClose?.addEventListener('click', () => this.closePhotoModal());
    this.photoModal?.addEventListener('click', (e) => {
      if (e.target === this.photoModal) this.closePhotoModal();
    });

    this.btnPhotoUpload?.addEventListener('click', () => this.photoInput.click());
    this.photoInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      this.photoInput.multiple = true;
      if (!files.length) { this._pendingBubbleIndex = null; return; }
      // Tap-to-place: the chosen photo goes into the tapped bubble only.
      // Stored in this device's IndexedDB like every other photo.
      if (this._pendingBubbleIndex != null) {
        const index = this._pendingBubbleIndex;
        this._pendingBubbleIndex = null;
        try {
          const normalized = await normalizeImageFile(files[0]);
          const item = {
            id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ...normalized,
          };
          // At the cap, replacing a bubble photo swaps out its old photo.
          if (this.experience.photoWall.items.length >= MAX_SHARE_PHOTOS) {
            const oldId = this.experience.photoBubbles.bubbles[index]?.photoId;
            if (oldId) {
              await this.photoStore?.remove(oldId);
              this.experience.photoWall.removePhoto(oldId);
            }
          }
          await this.photoStore?.add(item);
          this.experience.photoWall.addPhoto(item);
          this.experience.photoBubbles.assignPhoto(index, item.id);
          if (!this.experience.photoWall.visible) {
            this.experience.photoWall.setVisible(true);
          }
          this.refreshPhotoUI();
        } catch (err) {
          console.warn('Bubble photo skipped:', err);
        }
        return;
      }
      const remaining = Math.max(0, MAX_SHARE_PHOTOS - this.experience.photoWall.items.length);
      if (remaining <= 0) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，请先删除部分照片后再上传。`
        );
        this.refreshPhotoUI();
        return;
      }
      const accepted = files.slice(0, remaining);
      const skipped = files.length - accepted.length;
      let added = 0;
      for (const file of accepted) {
        if (this.experience.photoWall.items.length >= MAX_SHARE_PHOTOS) break;
        try {
          const normalized = await normalizeImageFile(file);
          const item = {
            id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ...normalized,
          };
          await this.photoStore?.add(item);
          this.experience.photoWall.addPhoto(item);
          added++;
        } catch (err) {
          console.warn('Upload photo skipped:', err);
        }
      }
      if (skipped > 0) {
        this._setPhotoModalStatus(
          `每位用户最多上传 ${MAX_SHARE_PHOTOS} 张照片，已添加前 ${added} 张（超出 ${skipped} 张未导入）。`
        );
      } else {
        this._setPhotoModalStatus('');
      }
      if (!this.experience.photoWall.visible) {
        this.experience.photoWall.setVisible(true);
      }
      this.refreshPhotoUI();
    });

    this.btnPhotoClear?.addEventListener('click', async () => {
      await this.photoStore?.clear();
      this.experience.photoWall.clear();
      if (this.experience.mode === 'FOCUS') {
        this.experience.exitFocus();
      }
      this._setPhotoModalStatus('');
      this.refreshPhotoUI();
    });

    this.btnReset.addEventListener('click', () => {
      const prevMode = this.experience.mode;
      this.experience.resetView();
      this.syncModeUI();
      if (prevMode !== 'TREE') this.sound?.playSfx('gather');
    });

    this.btnFull.addEventListener('click', () => this._toggleFullscreen());
    document.addEventListener('fullscreenchange', () => this.syncFullscreenUI());
    document.addEventListener('webkitfullscreenchange', () => this.syncFullscreenUI());
    this.btnToolbarHide?.addEventListener('click', () => this.setToolbarHidden(true));
    this.btnToolbarShow?.addEventListener('click', () => {
      // 手机 dock 里三条杠常显：点按开合其余功能；桌面只负责展开
      this.setToolbarHidden(this._mobileDockActive ? !this.toolbarHidden : false);
    });
    this.btnSound?.addEventListener('click', () => this._toggleSound());
    this.btnMusicNext?.addEventListener('click', () => this._switchTrack());
    this.btnMusicUpload?.addEventListener('click', () => this.musicInput?.click());
    this.musicInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      await this._addLocalSongs(files);
    });
    this.btnMusicBuiltin?.addEventListener('click', () => this._restoreBuiltinMusic());
    document.addEventListener('visibilitychange', () => {
      this.localMusic?.setPageHidden(document.hidden);
    });
    window.addEventListener('dragover', (e) => {
      if (Array.from(e.dataTransfer?.items || []).some((item) => item.kind === 'file')) {
        e.preventDefault();
      }
    });
    window.addEventListener('drop', async (e) => {
      const files = Array.from(e.dataTransfer?.files || []).filter(isAudioFile);
      if (!files.length) return;
      e.preventDefault();
      await this._addLocalSongs(files);
    });

    this.greetingEl.addEventListener('click', () => this._beginEditGreeting());
    this.greetingEl.addEventListener('blur', () => this._finishEditGreeting(true));
    this.greetingEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._finishEditGreeting(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._finishEditGreeting(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (this.editingGreeting || document.getElementById('tree-share-dialog').open) return;
      if (e.key === 'Escape') {
        if (this.blessingModal && !this.blessingModal.classList.contains('hidden')) {
          this.closeBlessingModal();
          return;
        }
        if (!this.photoModal.classList.contains('hidden')) {
          this.closePhotoModal();
          return;
        }
        if (this.experience.photoFireworks.playing) {
          this.experience.photoFireworks.stop();
          return;
        }
        if (this.experience.mode === 'FOCUS') {
          this.experience.exitFocus();
          this.syncModeUI();
        }
        return;
      }
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        if (tag === 'BUTTON' && document.activeElement.matches(':focus-visible')) return;
        e.preventDefault();
        this.experience.setAutoRotate(!this.experience.autoRotate);
        this.syncRotateUI();
      } else if (k === 'x' || k === '2') {
        const nextMode = this.experience.mode === 'TREE' ? 'SCATTER' : 'TREE';
        this.experience.setMode(nextMode);
        this.syncModeUI();
        this.sound?.playSfx(nextMode === 'SCATTER' ? 'explode' : 'gather');
      } else if (k === 't' || k === '1') {
        const prevMode = this.experience.mode;
        this.experience.setMode('TREE');
        this.syncModeUI();
        if (prevMode !== 'TREE') this.sound?.playSfx('gather');
      } else if (k === 'r') {
        const prevMode = this.experience.mode;
        this.experience.resetView();
        this.syncModeUI();
        if (prevMode !== 'TREE') this.sound?.playSfx('gather');
      } else if (k === 'i') {
        this.experience.replayIntro();
        this.syncModeUI();
      } else if (k === 'g') {
        if (this.experience.photoWall.hasVisiblePhotos()) {
          this.experience.grabNearestPhoto(0, 0);
          this.syncModeUI();
        } else {
          this.openPhotoModal();
        }
      } else if (k === 'f') {
        this._toggleFullscreen();
      } else if (k === 'h') {
        this.setToolbarHidden(!this.toolbarHidden);
      } else if (k === 'm') {
        this._toggleSound();
      } else if (k === 'n') {
        this._switchTrack();
      }
    });
  }
}
