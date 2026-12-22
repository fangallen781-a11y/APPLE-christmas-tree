// 音乐自动播放（浏览器政策内最大努力）：
// 1) 页面加载后立即尝试播放默认歌；
// 2) 微信内在 WeixinJSBridgeReady / getNetworkType 回调里尝试（微信允许此方式）；
// 3) 其他浏览器被拒后静默等待首次任意触摸/点击/按键再播，不弹窗不报错；
// 4) 用户手动关音乐后记住偏好，不再自动开。
export const MUSIC_AUTOPLAY_PREF_KEY = 'galaxy_tree_music_autoplay';

const SKIP_SELECTOR =
  '#btn-sound, #btn-music-next, #btn-music-upload, #btn-music-builtin, input, textarea, select, [contenteditable="true"]';
const GESTURE_EVENTS = ['pointerdown', 'touchstart', 'click', 'keydown'];

function safeStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** 默认想自动播放；只有用户明确关过（存 'off'）才不自动开。 */
export function readMusicAutoplayWanted(storage) {
  try {
    return safeStorage(storage)?.getItem(MUSIC_AUTOPLAY_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeMusicAutoplayWanted(wanted, storage) {
  try {
    safeStorage(storage)?.setItem(MUSIC_AUTOPLAY_PREF_KEY, wanted ? 'on' : 'off');
  } catch {
    // 隐私模式等存不下时仅本次会话生效
  }
}

/**
 * 安装自动播放尝试。tryPlay 必须在手势/微信回调内同步调用 audio.play()，
 * 因此这里不做任何 await 前置，直接同步调用 tryPlay()。
 * 返回 { attempt, dispose }；播放成功后自动摘掉监听。
 */
export function installMusicAutoplay({ win, doc, tryPlay, isPlaying, isWanted } = {}) {
  const w = win || globalThis.window;
  const d = doc || globalThis.document;
  let disposed = false;
  let inFlight = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const evt of GESTURE_EVENTS) {
      w?.removeEventListener?.(evt, onGesture, { capture: true });
    }
    d?.removeEventListener?.('WeixinJSBridgeReady', onWeChatReady);
  };

  const attempt = () => {
    if (disposed || inFlight) return inFlight || Promise.resolve(false);
    if (isWanted && !isWanted()) return Promise.resolve(false);
    if (isPlaying?.()) {
      dispose();
      return Promise.resolve(true);
    }
    let result;
    try {
      result = tryPlay(); // 同步触发 audio.play()，保住手势/微信回调的解锁资格
    } catch {
      return Promise.resolve(false);
    }
    inFlight = Promise.resolve(result)
      .then((ok) => {
        const playing = Boolean(ok) || Boolean(isPlaying?.());
        if (playing) dispose();
        return playing;
      })
      .catch(() => false)
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };

  const onGesture = (e) => {
    // 音乐相关按钮自己处理开关/切歌/上传，自动播放不插手，避免和手动关闭打架
    if (e?.target?.closest?.(SKIP_SELECTOR)) return;
    // M/N 是音乐开关/切歌快捷键，交给按键处理本身，避免刚自动开又被切掉
    if (e?.type === 'keydown' && ['m', 'n'].includes(String(e.key || '').toLowerCase())) return;
    attempt();
  };
  const onWeChatReady = () => attempt();

  for (const evt of GESTURE_EVENTS) {
    w?.addEventListener?.(evt, onGesture, { capture: true, passive: true });
  }
  if (typeof w?.WeixinJSBridge?.invoke === 'function') {
    try {
      w.WeixinJSBridge.invoke('getNetworkType', {}, onWeChatReady);
    } catch {
      d?.addEventListener?.('WeixinJSBridgeReady', onWeChatReady);
    }
  } else {
    // 非微信浏览器此事件永不触发，监听无害；微信桥注入稍晚时靠它兜底
    d?.addEventListener?.('WeixinJSBridgeReady', onWeChatReady);
  }

  // 加载后立即尝试（桌面 Chrome 若站点有媒体参与度、或政策允许时直接出声）
  attempt();

  return { attempt, dispose };
}
