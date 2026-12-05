const play = document.querySelector('#play');
const install = document.querySelector('#install');
const help = document.querySelector('#help');
const guide = document.querySelector('#install-guide');
const status = document.querySelector('#status');
const standalone = matchMedia('(display-mode: standalone)');
let installPrompt;
let context;
let output;
let held;
let lastRelease = -Infinity;

function playSqueak(releasing, amount, duration) {
  const sampleRate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate);
  const samples = buffer.getChannelData(0);
  const pitch = (releasing ? 810 : 1140) + amount * (releasing ? 190 : 310);
  const peak = (releasing ? .22 : .37) * (.55 + .45 * amount);
  const attack = releasing ? .017 : .008;
  let phase = Math.random() * 2 * Math.PI;
  let flutter = 0;
  let breath = 0;

  for (let i = 0; i < samples.length; i++) {
    const time = i / sampleRate;
    const progress = i / (samples.length - 1);
    const noise = 2 * Math.random() - 1;
    flutter += .025 * (noise - flutter);
    breath += .32 * (noise - breath);

    // The reed changes pitch as the air pressure builds and falls away.
    const pressure = releasing
      ? .74 + .31 * Math.sin(Math.PI * Math.pow(progress, .65)) - .13 * progress
      : .72 + .44 * (1 - Math.exp(-16 * progress)) - .42 * progress ** 1.8;
    const vibration = .028 * Math.sin(2 * Math.PI * 41 * time) + .08 * flutter;
    phase += 2 * Math.PI * pitch * (pressure + vibration) / sampleRate;

    const reed = Math.sin(phase) + .60 * Math.sin(2 * phase + .25)
      + .33 * Math.sin(3 * phase + .75) + .14 * Math.sin(4 * phase + 1.1);
    const envelope = (1 - Math.exp(-time / attack)) * (1 - progress) ** 1.5;
    const rasp = .69 + .31 * Math.sin(2 * Math.PI * 58 * time + flutter);
    samples[i] = peak * envelope * (Math.tanh(1.45 * reed) * rasp + .54 * (noise - breath));
  }

  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(output);
  source.onended = () => source.disconnect();
  source.start();
}

async function playGesture(releasing, amount, duration) {
  try {
    context ??= new (window.AudioContext || window.webkitAudioContext)();
    if (!output) {
      output = context.createDynamicsCompressor();
      output.threshold.value = -14;
      output.connect(context.destination);
    }
    if (context.state !== 'running') await context.resume();
    playSqueak(releasing, amount, duration);
    if (status.dataset.audioError) {
      status.textContent = status.dataset.audioError;
      delete status.dataset.audioError;
    }
  } catch {
    status.dataset.audioError ??= status.textContent;
    status.textContent = '소리를 재생할 수 없어요. 브라우저의 소리 설정을 확인해 주세요.';
  }
}

function squeeze(input) {
  if (held) return false;

  const now = performance.now();
  const air = Math.min(1, (now - lastRelease) / 310);
  held = { input, startedAt: now, air };
  play.classList.add('playing');
  playGesture(false, air, .062 + .103 * air);
  return true;
}

function release(input, cancelled = false) {
  if (!held || held.input !== input) return;

  lastRelease = performance.now();
  const timeHeld = lastRelease - held.startedAt;
  const compression = .34 + .66 * Math.min(1, timeHeld / 490);
  const amount = compression * (.45 + .55 * held.air);
  held = null;
  play.classList.remove('playing');

  if (!cancelled) playGesture(true, amount, .065 + .15 * amount);
}

play.addEventListener('pointerdown', (event) => {
  if (event.button === 0 && squeeze(event.pointerId)) {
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
function updateInstallButton() {
  install.hidden = standalone.matches || navigator.standalone === true;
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
