// Coerência dos ficheiros que seguem para publicação. Não usa o navegador.
const { test, expect } = require('@playwright/test');
const { PUBLICADAS, ler, listar, listarAtual, versaoSW, versaoUI } = require('./apoio/versoes');

// No Windows, o Git pode mudar os fins de linha dos ficheiros de texto; isso não é uma alteração da aplicação.
const norm = (f, b) => f.endsWith('.png') ? b.toString('base64') : b.toString('utf8').replace(/\r\n/g, '\n');
const maior = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

test('a versão é a mesma no Service Worker e na aplicação', () => {
  expect(versaoSW('atual')).toBe(versaoUI('atual'));
});

test('o Service Worker guarda todos os ficheiros da aplicação, e nenhum que não exista', () => {
  const sw = ler('atual', 'sw.js').toString();
  const lista = [...sw.slice(sw.indexOf('['), sw.indexOf(']')).matchAll(/'([^']+)'/g)].map(m => m[1]);
  expect(lista.filter(f => f !== './').sort()).toEqual(listarAtual().filter(f => f !== 'sw.js').sort());
});

test('ficheiros funcionais só mudam com um número de versão novo', () => {
  const v = versaoSW('atual'), ultima = Object.keys(PUBLICADAS).pop();
  if (!PUBLICADAS[v]) { expect(maior(v, ultima), `a versão ${v} tem de ser superior à última publicada (${ultima})`).toBe(true); return; }
  expect(v, 'não se pode voltar a uma versão antiga').toBe(ultima);
  expect(listarAtual().sort()).toEqual(listar(v).sort());
  const mudados = listar(v).filter(f => norm(f, ler(v, f)) !== norm(f, ler('atual', f)));
  expect(mudados, `estes ficheiros mudaram, mas a versão continua ${v}: os telemóveis não receberiam a alteração`).toEqual([]);
});
