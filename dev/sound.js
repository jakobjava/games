import { sfx } from '../src/audio/sfx.js';

const LABELS = {
  click: 'Click',
  hover: 'Hover',
  tick: 'Tick',
  go: 'Go',
  hit: 'Hit',
  bigHit: 'Big hit',
  knockout: 'Knockout',
  pickup: 'Pickup',
  whoosh: 'Whoosh',
  bounce: 'Bounce',
  splash: 'Splash',
  putt: 'Putt',
  cup: 'Cup',
  cheer: 'Cheer',
  win: 'Win',
  lose: 'Lose',
};

const grid = document.getElementById('grid');
const slider = document.getElementById('volume');
const volumeValue = document.getElementById('volume-value');
const muteButton = document.getElementById('mute');

/**
 * Show the current volume next to the slider.
 * @returns {void}
 */
function showVolume() {
  volumeValue.textContent = `${Math.round(sfx.volume * 100)}%`;
}

/**
 * Show whether sound is currently muted on the mute button.
 * @returns {void}
 */
function showMute() {
  muteButton.textContent = sfx.muted ? 'Unmute' : 'Mute';
}

for (const name of sfx.names) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn';
  button.textContent = LABELS[name] || name;
  button.addEventListener('click', () => {
    sfx.play(name);
  });
  button.addEventListener('mouseenter', () => {
    if (name === 'hover') {
      sfx.play('hover');
    }
  });
  grid.appendChild(button);
}

slider.value = sfx.volume;
showVolume();
showMute();

slider.addEventListener('input', () => {
  sfx.setVolume(Number(slider.value));
  showVolume();
});

muteButton.addEventListener('click', () => {
  sfx.mute(!sfx.muted);
  showMute();
});
