const play = document.querySelector('#play');
const install = document.querySelector('#install');
const help = document.querySelector('#help');
const guide = document.querySelector('#install-guide');
const status = document.querySelector('#status');
const standalone = matchMedia('(display-mode: standalone)');
let installPrompt;
let context;
let activeSound;
let animation;

play.addEventListener('click', async () => {
  try {
    context ??= new AudioContext();
    if (context.state !== 'running') await context.resume();

    activeSound?.stop();
    const time = context.currentTime;
    const wave = context.createOscillator();
    const gain = context.createGain();
    wave.type = 'triangle';
    wave.frequency.setValueAtTime(710, time);
    wave.frequency.exponentialRampToValueAtTime(1900, time + .045);
    wave.frequency.exponentialRampToValueAtTime(620, time + .19);
    gain.gain.setValueAtTime(.001, time);
    gain.gain.exponentialRampToValueAtTime(.32, time + .02);
    gain.gain.exponentialRampToValueAtTime(.001, time + .20);
    wave.connect(gain).connect(context.destination);
    activeSound = wave;
    wave.onended = () => {
      wave.disconnect();
      gain.disconnect();
      if (activeSound === wave) activeSound = null;
    };
    wave.start(time);
    wave.stop(time + .21);
    status.textContent = '뼈다귀를 누르면 소리가 나요';
    play.classList.add('playing');
    clearTimeout(animation);
    animation = setTimeout(() => play.classList.remove('playing'), 150);
  } catch {
    status.textContent = '소리를 재생할 수 없어요. 브라우저의 소리 설정을 확인해 주세요.';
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
