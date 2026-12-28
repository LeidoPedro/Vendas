// Apoio comum: servidor local, abertura da aplicação, teclado e defeitos conhecidos.
const { test: base, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const { ler } = require('./versoes');

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
// Data fixa de partida: o resultado dos testes não depende do dia em que correm.
const HOJE = '2026-12-23';
const INICIO = new Date('2026-12-23T12:00:00Z');

const test = base.extend({
  // Cada teste tem o seu servidor, numa porta própria: os dados de um teste nunca chegam a outro.
  servidor: async ({}, use) => {
    const s = { versao: 'atual' };
    const srv = http.createServer((q, r) => {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1);
      if (!p || p.endsWith('/')) p += 'index.html';
      const c = ler(s.versao, p);
      if (!c) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TIPOS[path.extname(p)] || 'text/plain', 'cache-control': 'no-store' });
      r.end(p === 'sw.js' && s.sw ? c + s.sw : c); // s.sw: simula a publicação de uma versão seguinte
    });
    await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
    s.url = `http://localhost:${srv.address().port}/`;
    s.parar = async () => { if (!srv.listening) return; const f = new Promise(ok => srv.close(ok)); srv.closeAllConnections(); await f; };
    await use(s);
    await s.parar();
  },
  // Página com a aplicação aberta, num «telemóvel» vazio. Qualquer erro de JavaScript não tratado reprova o teste.
  app: async ({ page, servidor }, use) => {
    const erros = [];
    page.on('pageerror', e => erros.push(e.message));
    await page.clock.install({ time: INICIO });
    await abrir(page, servidor.url);
    await use(page);
    expect(erros, 'erros de JavaScript não tratados').toEqual([]);
  }
});

async function abrir(page, url) { await page.goto(url); await pronta(page); }
async function pronta(page) { await expect(page.locator('#v-registar.on, #v-inicio.on, #v-mais.on, #v-copias.on').first()).toBeVisible(); await expect(page.locator('#boot')).toBeHidden(); }
async function recarregar(page) { await page.reload(); await pronta(page); }

// Teclado da aplicação: algarismos, '>' para Seguinte/Adicionar e '<' para apagar.
async function teclas(page, s) { for (const k of s) await page.locator(`#pad [data-k="${{ '>': 'ok', '<': 'del' }[k] ?? k}"]`).click(); }
async function escolherSorteio(page, { sorteio, dataSorteio, dataVenda }) {
  await page.locator('#ctx').click();
  if (sorteio) await page.locator('#sheet').getByRole('button', { name: sorteio, exact: true }).click();
  if (dataVenda) await mudarData(page, '#c-date', dataVenda);
  await mudarData(page, '#c-ds', dataSorteio);
  await page.locator('[data-act="c-ok"]').click();
  await expect(page.locator('#app')).not.toHaveClass(/\bso\b/);
}
async function mudarData(page, sel, v) { await page.locator(sel).fill(v); await page.locator(sel).dispatchEvent('change'); }
async function guardar(page) { await page.locator('#save').click(); await expect(page.locator('#done .done')).toBeVisible(); }
async function abrirCopias(page) { await page.locator('nav [data-v="mais"]').click(); await page.locator('#v-mais .menu[data-v="copias"]').click(); }

// Leitura direta do IndexedDB (o que está mesmo gravado, e não o que a aplicação tem em memória).
const lerBD = page => page.evaluate(async () => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open('registo-vendas'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const nomes = [...db.objectStoreNames], t = db.transaction(nomes), o = {};
  await Promise.all(nomes.map(n => new Promise(ok => { const r = t.objectStore(n).getAll(); r.onsuccess = () => { o[n] = r.result; ok(); }; })));
  db.close(); return o;
});
// Resumo das vendas gravadas, por ordem de código: [código, talão, data da venda, linhas, estado].
const resumo = bd => bd.vendas.slice().sort((a, b) => a.codigo.localeCompare(b.codigo))
  .map(v => [v.codigo, v.talao, v.dataVenda, v.linhas.map(l => l.numero + '×' + l.unidades).join(' '), v.estado]);
const vendas = async page => resumo(await lerBD(page));

// Cria vendas pelas regras da aplicação (store.js), sem passar pelos ecrãs.
const criar = (page, lista) => page.evaluate(async lista => {
  const S = await import('/js/store.js'), out = [];
  for (const x of lista) out.push(await S.criarVenda({ dataVenda: '2026-12-23', sorteioId: 'em', dataSorteio: '2026-12-25', linhas: [{ numero: '010', unidades: 1 }], ...x }));
  return out;
}, lista);

// Defeito conhecido da versão 1.3.0. O teste descreve o resultado correto E o resultado errado que hoje se obtém:
//  - em modo normal, passa só se o defeito se mantiver exatamente como foi descrito;
//  - quando o defeito for corrigido (ou mudar), reprova, e a chamada passa a «expect(obtido).toEqual(correto)»;
//  - com RIGOROSO=1, exige já o resultado correto, e por isso reprova enquanto o defeito existir.
function defeito(n, { obtido, correto, atual }) {
  test.info().annotations.push({ type: 'defeito', description: String(n) });
  if (process.env.RIGOROSO) expect(obtido, `defeito ${n}: resultado correto`).toEqual(correto);
  else {
    expect(correto, `defeito ${n}: descrição incoerente`).not.toEqual(atual);
    expect(obtido, `O defeito ${n} já não se comporta como foi descrito. Se foi corrigido, exija o resultado correto neste teste.`).toEqual(atual);
  }
}

module.exports = { test, expect, HOJE, INICIO, abrir, recarregar, teclas, escolherSorteio, mudarData, guardar, abrirCopias, lerBD, resumo, vendas, criar, defeito };
