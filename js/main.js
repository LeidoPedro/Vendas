// Arranque: abre a base de dados, mostra a interface e regista o Service Worker (funcionamento offline e atualizações).
import * as S from './store.js';
import { init, render, onVisible, showUpdate, APP, toast } from './ui.js';

const boot = document.getElementById('boot');

addEventListener('beforeinstallprompt', e => { e.preventDefault(); APP.installPrompt = e; });
addEventListener('appinstalled', () => { APP.installPrompt = null; });

async function start() {
  try {
    await S.load();
  } catch (e) {
    boot.classList.add('err');
    boot.textContent = 'Não foi possível abrir os dados da aplicação: ' + (e && e.message ? e.message : e) + ' Se estiver em navegação anónima, abra a aplicação numa janela normal.';
    return;
  }
  await init();
  boot.hidden = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onVisible(); });
  registarSW();
}

function registarSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let recarregar = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregar) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const oferecer = w => showUpdate(() => { recarregar = true; w.postMessage('skipWaiting'); });
    if (reg.waiting && navigator.serviceWorker.controller) oferecer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) oferecer(w);
      });
    });
    // Procura versões novas quando a aplicação volta a ficar visível (no máximo uma vez por hora).
    let ultima = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - ultima > 3600000) { ultima = Date.now(); reg.update().catch(() => {}); }
    });
  }).catch(() => { /* sem Service Worker a aplicação funciona na mesma, só não fica disponível offline */ });
}

export { render, toast };
start();
