const play = document.querySelector('#play');
const install = document.querySelector('#install');
const help = document.querySelector('#help');
const guide = document.querySelector('#install-guide');
const status = document.querySelector('#status');
const standalone = matchMedia('(display-mode: standalone)');
let installPrompt;
let context;
let output;
let decodedClips = new Map();
let held;
let lastRelease = -Infinity;
let squeezeAudioTime = -Infinity;

const variants = [1, 2, 3, 4].map((number) => ({
  squeeze: { url: `./audio/squeeze-${number}.wav` },
  release: { url: `./audio/release-${number}.wav` }
}));
let lastVariant = Math.floor(Math.random() * variants.length);

function fetchClip(clip) {
  clip.bytes ??= fetch(clip.url).then((response) => {
    if (!response.ok) throw new Error('Squeak audio failed to load');
    return response.arrayBuffer();
  }).catch((error) => {
    clip.bytes = undefined;
    throw error;
  });
  return clip.bytes;
}

for (const { squeeze, release } of variants) {
  fetchClip(squeeze).catch(() => {});
  fetchClip(release).catch(() => {});
}

function decodeClip(clip, audioContext) {
  const cache = decodedClips;
  if (!cache.has(clip)) {
    const decoded = fetchClip(clip)
      .then((bytes) => audioContext.decodeAudioData(bytes.slice(0)))
      .catch((error) => {
        cache.delete(clip);
        throw error;
      });
    cache.set(clip, decoded);
  }
  return cache.get(clip);
}

function resetAudio() {
  const previous = context;
  context = undefined;
  output = undefined;
  decodedClips = new Map();
  squeezeAudioTime = -Infinity;
  if (previous && previous.state !== 'closed') {
    previous.close().catch(() => {});
  }
}

async function resumeAudio(audioContext) {
  if (audioContext.state === 'running') return;

  let timeout;
  try {
    await Promise.race([
      audioContext.resume(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Audio resume timed out')), 1200);
      })
    ]);
    if (audioContext.state !== 'running') throw new Error('Audio is still interrupted');
  } finally {
    clearTimeout(timeout);
  }
}

async function playGesture(variant, isRelease, rate, volume) {
  let audioContext;
  try {
    if (context?.state === 'interrupted' || context?.state === 'closed') resetAudio();
    if (!context) {
      if (isInstalled() && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
      context = new (window.AudioContext || window.webkitAudioContext)();
      output = context.createDynamicsCompressor();
      output.threshold.value = -14;
      output.connect(context.destination);
    }
    audioContext = context;

    // Unlock audio during the gesture, before waiting for the sample.
    const [squeezeBuffer, releaseBuffer] = await Promise.all([
      decodeClip(variant.squeeze, audioContext), decodeClip(variant.release, audioContext),
      resumeAudio(audioContext)
    ]);
    if (audioContext !== context) return;
    if (audioContext.state !== 'running') throw new Error('Audio was interrupted before playback');
    const sound = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    sound.buffer = isRelease ? releaseBuffer : squeezeBuffer;
    sound.playbackRate.value = rate;
    gain.gain.value = volume;
    sound.connect(gain).connect(output);
    sound.onended = () => {
      sound.disconnect();
      gain.disconnect();
    };
    const now = audioContext.currentTime;
    if (!isRelease) squeezeAudioTime = now;
    sound.start(isRelease ? Math.max(now, squeezeAudioTime + .045) : now);

    if (status.dataset.audioError) {
      status.textContent = status.dataset.audioError;
      delete status.dataset.audioError;
    }
  } catch {
    if (audioContext && audioContext !== context) return;
    resetAudio();
    status.dataset.audioError ??= status.textContent;
    status.textContent = '소리를 다시 켜려면 뼈다귀를 한 번 더 눌러 주세요.';
  }
}

function playSqueeze(variant, air) {
  playGesture(variant, false, 1.28 - .28 * air, .31 + .29 * air);
}

function squeeze(input, waitForRelease = false) {
  if (held) return false;

  const now = performance.now();
  const air = Math.min(1, (now - lastRelease) / 310);
  // Use a different recording for consecutive presses and keep its release paired.
  const offset = 1 + Math.floor(Math.random() * (variants.length - 1));
  lastVariant = (lastVariant + offset) % variants.length;
  const variant = variants[lastVariant];
  held = { input, startedAt: now, air, waitForRelease, variant };
  play.classList.add('playing');
  if (!waitForRelease) playSqueeze(variant, air);
  return true;
}

function release(input, cancelled = false) {
  if (!held || held.input !== input) return;

  lastRelease = performance.now();
  const { startedAt, air, waitForRelease, variant } = held;
  const timeHeld = lastRelease - startedAt;
  const compression = .34 + .66 * Math.min(1, timeHeld / 490);
  const amount = compression * (.45 + .55 * air);
  held = null;
  play.classList.remove('playing');

  if (cancelled) return;
  if (waitForRelease) playSqueeze(variant, air);
  playGesture(variant, true, 1.20 - .26 * amount, .44 + .44 * amount);
}

play.addEventListener('contextmenu', (event) => event.preventDefault());
play.addEventListener('pointerdown', (event) => {
  // A touch can unlock suspended audio when the finger lifts.
  const waitForRelease = event.pointerType === 'touch' && context?.state !== 'running';
  if (event.button === 0 && squeeze(event.pointerId, waitForRelease)) {
    play.setPointerCapture(event.pointerId);
  }
});
play.addEventListener('pointerup', (event) => release(event.pointerId));
play.addEventListener('pointercancel', (event) => release(event.pointerId, true));
play.addEventListener('lostpointercapture', (event) => release(event.pointerId, true));

play.addEventListener('keydown', (event) => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.repeat) squeeze(event.key);
});
play.addEventListener('keyup', (event) => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  event.preventDefault();
  release(event.key);
});
play.addEventListener('blur', () => release(held?.input, true));
window.addEventListener('blur', () => release(held?.input, true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    release(held?.input, true);
    if (isInstalled()) resetAudio();
  }
});
window.addEventListener('pagehide', () => {
  release(held?.input, true);
  if (isInstalled()) resetAudio();
});

play.addEventListener('click', (event) => {
  // Assistive technologies can activate the button without pointer or key events.
  if (event.detail === 0 && squeeze('click')) {
    setTimeout(() => release('click'), 95);
  }
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
});
function isInstalled() {
  return standalone.matches || navigator.standalone === true;
}
function updateInstallButton() {
  install.hidden = isInstalled();
}
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  install.hidden = true;
});
standalone.addEventListener('change', updateInstallButton);
updateInstallButton();

install.addEventListener('click', async () => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      return;
    } catch {
      // Some browsers require installation through their menu.
    }
  }

  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  guide.textContent = appleMobile
    ? 'Safari에서 이 페이지를 연 다음 공유 버튼 → 홈 화면에 추가 → 추가를 누르세요.'
    : '브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요.';
  help.showModal();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}
