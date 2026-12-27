// Passagem real entre versões: o código antigo, tal como foi publicado, cria os dados; a versão em desenvolvimento recebe-os.
const { test, expect, INICIO, abrir, recarregar, escolherSorteio, teclas, guardar, vendas, lerBD, criar } = require('./apoio/base');
const { PUBLICADAS, versaoSW, versaoUI } = require('./apoio/versoes');

const ATUAL = versaoSW('atual');
const antigas = Object.keys(PUBLICADAS).filter(v => v !== ATUAL);

// Cria dados com as funções da própria versão antiga. Até à 1.1 havia «edições»; na 1.2 passou a haver só tipo + data.
const criarAntigos = page => page.evaluate(async () => {
  const S = await import('/js/store.js'), B = await import('/js/backup.js');
  const L = n => [{ numero: n, unidades: 3 }, { numero: '999', unidades: 1 }];
  const outro = await S.criarSorteio('Sorteio próprio', 'nota');
  if (S.criarEdicao) {
    const a = await S.criarEdicao('em', 'Ed. A', '2026-12-25'), b = await S.criarEdicao('em', 'Ed. B', '2026-12-25'), c = await S.criarEdicao(outro.id, 'Única', '2026-12-31');
    let i = 0; for (const e of [a, b, a, c]) await S.criarVenda({ dataVenda: '2026-12-2' + i, edicaoId: e.id, linhas: L('01' + i++), chave: 'k' + i });
    await S.corrigirVenda(S.st.V[2].id, { dataVenda: '2026-12-22', edicaoId: a.id, linhas: L('555') }, 'troca');
  } else {
    let i = 0; for (const [s, d] of [['em', '2026-12-25'], ['em', '2026-12-25'], ['em', '2026-12-25'], [outro.id, '2026-12-31']]) await S.criarVenda({ dataVenda: '2026-12-2' + i, sorteioId: s, dataSorteio: d, linhas: L('01' + i++), chave: 'k' + i });
    await S.corrigirVenda(S.st.V[2].id, { dataVenda: '2026-12-22', sorteioId: 'em', dataSorteio: '2026-12-25', linhas: L('555') }, 'troca');
  }
  await S.anularVenda(S.st.V[1].id, 'desistiu');
  return JSON.parse(JSON.stringify(await B.construir()));
});
const porId = a => a.slice().sort((x, y) => x.id.localeCompare(y.id));
const semTalao = a => porId(a).map(({ talao, ultimoTalao, ...r }) => r);

function conferir(bd, antes) {
  // Tudo o que existia continua igual; só pode ter sido acrescentado o número do talão.
  expect(semTalao(bd.vendas)).toEqual(semTalao(antes.vendas));
  expect(semTalao(bd.edicoes)).toEqual(semTalao(antes.edicoes));
  expect(porId(bd.sorteios)).toEqual(porId(antes.sorteios));
  expect(porId(bd.alteracoes)).toEqual(porId(antes.alteracoes));
  // Números por sorteio (tipo + data), mesmo com duas edições antigas na mesma data; a anulada conta.
  const ed = new Map(bd.edicoes.map(e => [e.id, e])), g = {};
  for (const v of bd.vendas) { const e = ed.get(v.edicaoId); (g[e.dataSorteio] ??= []).push(v.talao); }
  expect(g['2026-12-25'].sort()).toEqual([1, 2, 3]);
  expect(g['2026-12-31']).toEqual([1]);
}

for (const v of antigas) {
  test.describe(`Da ${v} para a versão em desenvolvimento`, () => {
    test('atualizar no telemóvel conserva os dados e depois funciona sem Internet', async ({ page, servidor }) => {
      servidor.versao = v;
      await page.clock.install({ time: INICIO });
      await abrir(page, servidor.url);
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
      const antes = (await criarAntigos(page)).dados;
      await recarregar(page);
      const versao = () => page.evaluate(async () => (await import('/js/ui.js')).APP.versao);
      expect(await versao()).toBe(v);

      servidor.versao = 'atual';
      await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
      await expect(page.locator('#upd')).toBeVisible();
      expect(await versao(), 'a versão só muda quando o utilizador toca em Atualizar').toBe(v);
      await Promise.all([page.waitForEvent('load'), page.locator('#upd button').click()]);
      await expect(page.locator('#boot')).toBeHidden();
      expect(await versao()).toBe(versaoUI('atual'));
      conferir(await lerBD(page), antes);

      await servidor.parar();
      await recarregar(page);
      conferir(await lerBD(page), antes);
      const [n] = await criar(page, [{}]);
      expect([n.codigo, n.talao]).toEqual(['000005', 4]);
    });

    for (const modo of ['substituir', 'juntar']) test(`uma cópia de segurança da ${v} é recuperada (${modo})`, async ({ page, servidor, browser }) => {
      servidor.versao = v;
      await page.clock.install({ time: INICIO });
      await abrir(page, servidor.url);
      const c = await criarAntigos(page);
      servidor.versao = 'atual';
      const novo = await (await browser.newContext()).newPage();
      await novo.clock.install({ time: INICIO });
      await abrir(novo, servidor.url);
      expect(await novo.evaluate(async () => (await import('/js/ui.js')).APP.versao)).toBe(versaoUI('atual'));
      const erros = await novo.evaluate(async ([c, modo]) => { const B = await import('/js/backup.js'); const r = B.validar(c); if (r.ok) await B.importar(r.dados, modo); return r.erros; }, [c, modo]);
      expect(erros).toEqual([]);
      const bd = await lerBD(novo);
      if (modo === 'juntar') bd.sorteios = bd.sorteios.map(s => s.predefinido ? c.dados.sorteios.find(x => x.id === s.id) : s); // datas de criação de cada telemóvel
      conferir(bd, c.dados);
      expect((await criar(novo, [{}]))[0].talao).toBe(4);
      await novo.context().close();
    });
  });
}

// O rascunho com tipo e data do sorteio existe desde a 1.2.0.
for (const v of antigas.filter(v => !['1.0.0', '1.1.0'].includes(v))) test(`uma venda em curso na ${v} não se perde ao atualizar`, async ({ page, servidor }) => {
  servidor.versao = v;
  await page.clock.install({ time: INICIO });
  await abrir(page, servidor.url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await recarregar(page);
  await escolherSorteio(page, { sorteio: 'Euromilhões', dataSorteio: '2026-12-25' });
  await teclas(page, '1235>4562>');
  servidor.versao = 'atual';
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await Promise.all([page.waitForEvent('load'), page.locator('#upd button').click()]);
  await expect(page.locator('#msg')).toContainText('foi recuperada');
  expect(await page.evaluate(async () => (await import('/js/ui.js')).APP.versao)).toBe(versaoUI('atual'));
  await guardar(page);
  expect(await vendas(page)).toEqual([['000001', 1, '2026-12-23', '123×5 456×2', 'ativa']]);
});

test('primeira abertura: a aplicação reabre sem Internet, com os dados', async ({ app, servidor }) => {
  await app.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await criar(app, [{}]);
  await servidor.parar();
  await recarregar(app);
  expect((await lerBD(app)).vendas).toHaveLength(1);
});
