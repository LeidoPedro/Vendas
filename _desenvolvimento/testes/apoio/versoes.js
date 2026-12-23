// Versões da aplicação usadas nos testes. As antigas são lidas do histórico do Git, pelo identificador do commit,
// para se testar exatamente o código que foi publicado, sem guardar cópias no repositório.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '../../..');
// APP_DIR permite testar outra pasta (por exemplo, uma cópia com um erro introduzido de propósito).
const ATUAL = process.env.APP_DIR ? path.resolve(process.env.APP_DIR) : RAIZ;

// Ao publicar uma versão, acrescentar aqui a linha dela com o commit publicado.
const PUBLICADAS = {
  '1.0.0': '48902cfed3e2cc557c2c426505b17ef95fee12ce',
  '1.1.0': '0730e03cc276d9f3c804de8fdeeb28882ec0e3fa',
  '1.2.0': '1282f2dfbb011cb3cf7f188cbd47db0a2e283dd7',
  '1.3.0': 'e1398c4d756eb478ac6b4454f8a0600bae274953'
};
const FUNCIONAIS = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons'];

const git = (...a) => execFileSync('git', ['-C', RAIZ, ...a], { maxBuffer: 64 * 1024 * 1024 });
function listar(versao) {
  try { return git('ls-tree', '-r', '--name-only', PUBLICADAS[versao], '--', ...FUNCIONAIS).toString().trim().split('\n'); }
  catch (e) { throw new Error(`Não foi possível ler a versão ${versao} do histórico do Git. É preciso um clone completo (não um ZIP nem um clone parcial).`); }
}
const cache = new Map();
// Conteúdo de um ficheiro numa versão publicada, ou na versão em desenvolvimento ('atual').
function ler(versao, ficheiro) {
  if (versao === 'atual') {
    const f = path.join(ATUAL, ficheiro);
    return f.startsWith(ATUAL + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? fs.readFileSync(f) : null;
  }
  const k = versao + ':' + ficheiro;
  if (!cache.has(k)) cache.set(k, listar(versao).includes(ficheiro) ? git('show', `${PUBLICADAS[versao]}:${ficheiro}`) : null);
  return cache.get(k);
}
function listarAtual() {
  const out = [];
  const ver = rel => { const f = path.join(ATUAL, rel); if (fs.statSync(f).isDirectory()) fs.readdirSync(f).forEach(n => ver(rel + '/' + n)); else out.push(rel); };
  FUNCIONAIS.forEach(ver);
  return out;
}
const versaoSW = v => /const VERSAO = 'rv-([\d.]+)'/.exec(ler(v, 'sw.js').toString())[1];
const versaoUI = v => /versao: '([\d.]+)'/.exec(ler(v, 'js/ui.js').toString())[1];

module.exports = { PUBLICADAS, ler, listar, listarAtual, versaoSW, versaoUI };
