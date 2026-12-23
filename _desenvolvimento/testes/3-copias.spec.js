const fs = require('fs');
const { test, expect, INICIO, abrir, recarregar, escolherSorteio, teclas, guardar, abrirCopias, lerBD, vendas, criar, defeito } = require('./apoio/base');

const dados = async page => { const { meta, ...d } = await lerBD(page); return { ...d, contador: meta.find(m => m.chave === 'contador')?.valor }; };
const copia = page => page.evaluate(async () => JSON.parse(JSON.stringify(await (await import('/js/backup.js')).construir())));
const importar = (page, c, modo) => page.evaluate(async ([c, modo]) => { const B = await import('/js/backup.js'); const v = B.validar(c); if (!v.ok) throw new Error(v.erros.join(' ')); return B.importar(v.dados, modo); }, [c, modo]);
const ficheiro = c => ({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(typeof c === 'string' ? c : JSON.stringify(c)) });

// Dados variados: vendas ativas, corrigida e anulada, dois tipos predefinidos e um personalizado.
async function preparar(page) {
  await criar(page, [{}, { linhas: [{ numero: '007', unidades: 5 }, { numero: '999', unidades: 1 }] }, { sorteioId: 'tb' }, { dataSorteio: '2026-12-29' }]);
  await page.evaluate(async () => {
    const S = await import('/js/store.js'); const o = await S.criarSorteio('Sorteio «Natal»; 2026', 'obs');
    await S.criarVenda({ dataVenda: '2026-12-20', sorteioId: o.id, dataSorteio: '2026-12-31', linhas: [{ numero: '001', unidades: 2 }] });
    await S.anularVenda(S.st.V[0].id, 'desistiu');
    await S.corrigirVenda(S.st.V[1].id, { dataVenda: '2026-12-22', sorteioId: 'em', dataSorteio: '2026-12-25', linhas: [{ numero: '008', unidades: 5 }] }, 'troca');
  });
}

test.describe('Fazer e recuperar cópias', () => {
  test('mudar de telemóvel pelos ecrãs: o ficheiro guardado repõe tudo num telemóvel vazio', async ({ app, servidor, browser }) => {
    await preparar(app);
    const antes = await dados(app);
    await abrirCopias(app);
    const [d] = await Promise.all([app.waitForEvent('download'), app.locator('[data-act="bk-save"]').click()]);
    expect(d.suggestedFilename()).toMatch(/^registo-vendas-copia-2026-12-23-\d{4}\.json$/);
    const conteudo = fs.readFileSync(await d.path(), 'utf8');
    expect(JSON.parse(conteudo)).toMatchObject({ formato: 'registo-vendas-backup', versao: 1, contagens: { vendas: 5, sorteios: 5, edicoes: 4 } });

    const novo = await (await browser.newContext()).newPage();
    await novo.clock.install({ time: INICIO });
    await abrir(novo, servidor.url);
    await abrirCopias(novo);
    await novo.locator('#imp-file').setInputFiles(ficheiro(conteudo));
    await expect(novo.locator('#v-copias')).toContainText('5 (4 ativas');
    await novo.locator('[data-act="imp-replace"]').click();
    await novo.locator('[data-act="imp-replace-ok"]').click();
    await expect(novo.locator('#toast')).toContainText('Cópia recuperada');
    expect(await dados(novo)).toEqual(antes);
    await recarregar(novo);
    expect(await dados(novo)).toEqual(antes);
    await novo.context().close();
  });

  test('juntar a própria cópia não duplica nem altera nada', async ({ app }) => {
    await preparar(app);
    const antes = await dados(app), r = await importar(app, await copia(app), 'juntar');
    expect(r).toMatchObject({ novos: 0, atualizados: 0, recodificadas: 0, renomeados: 0, renumerados: 0 });
    expect(await dados(app)).toEqual(antes);
  });

  test('juntar repõe o que falta e mantém o que é mais recente neste telemóvel', async ({ app }) => {
    const [a] = await criar(app, [{}]);
    const c = await copia(app);
    await criar(app, [{}]);
    await app.evaluate(async id => { await (await import('/js/store.js')).anularVenda(id, ''); }, a.id);
    await importar(app, c, 'juntar');
    expect((await vendas(app)).map(v => [v[0], v[4]])).toEqual([['000001', 'anulada'], ['000002', 'ativa']]);
  });

  test('juntar traz a versão mais recente que está na cópia, sem mudar código nem talão', async ({ app }) => {
    await criar(app, [{}]);
    const c = await copia(app), v = c.dados.vendas[0];
    Object.assign(v, { versao: 2, alteradoEm: v.alteradoEm + 1000, linhas: [{ numero: '321', unidades: 4 }], codigo: '000077', talao: 9 });
    await importar(app, c, 'juntar');
    expect(await vendas(app)).toEqual([['000001', 1, '2026-12-23', '321×4', 'ativa']]);
  });

  test('juntar vendas de outro telemóvel com o mesmo código dá um código novo e regista-o', async ({ app }) => {
    await criar(app, [{}]);
    const c = await copia(app), v = c.dados.vendas[0];
    v.id = 'outra'; v.registadoEm += 1000; delete v.chave; c.dados.alteracoes = [];
    const r = await importar(app, c, 'juntar');
    expect(r.recodificadas).toBe(1);
    expect((await vendas(app)).map(x => [x[0], x[1]])).toEqual([['000001', 1], ['000002', 2]]);
    expect((await lerBD(app)).alteracoes.map(a => a.tipo)).toEqual(expect.arrayContaining(['codigo', 'talao']));
  });

  test('substituir guarda antes uma cópia com os dados que vão ser apagados', async ({ app }) => {
    const vazia = await copia(app);
    await preparar(app);
    await abrirCopias(app);
    await app.locator('#imp-file').setInputFiles(ficheiro(vazia));
    await app.locator('[data-act="imp-replace"]').click();
    const [d] = await Promise.all([app.waitForEvent('download'), app.locator('[data-act="imp-replace-ok"]').click()]);
    expect(JSON.parse(fs.readFileSync(await d.path(), 'utf8')).dados.vendas).toHaveLength(5);
    await expect(app.locator('#toast')).toContainText('Cópia recuperada');
    expect(await vendas(app)).toEqual([]);
  });

  test('uma substituição que falha a meio deixa os dados atuais intactos', async ({ app }) => {
    await preparar(app);
    const antes = await dados(app), c = await copia(app);
    const erro = await app.evaluate(async d => { const B = await import('/js/backup.js'); d.vendas[4].id = d.vendas[3].id; d.vendas[4].linhas = null; d.alteracoes.push({ semId: true }); return B.importar(d, 'substituir').then(() => null, e => String(e)); }, c.dados);
    expect(erro).not.toBeNull();
    expect(await dados(app)).toEqual(antes);
  });

  test('ficheiros inválidos são recusados e nada muda', async ({ app }) => {
    await preparar(app);
    const antes = await dados(app), boa = await copia(app);
    const estragar = f => { const c = structuredClone(boa); f(c, c.dados); return c; };
    const casos = [
      ['não é JSON', '{"formato":', 'não está no formato JSON'],
      ['outra aplicação', estragar(c => { c.formato = 'x'; }), 'não é uma cópia de segurança desta aplicação'],
      ['formato mais recente', estragar(c => { c.versao = 2; }), 'versão mais recente'],
      ['falta uma tabela', estragar((c, d) => { delete d.vendas; }), 'incompleta'],
      ['número 000', estragar((c, d) => { d.vendas[0].linhas[0].numero = '000'; }), 'inválidos'],
      ['unidades negativas', estragar((c, d) => { d.vendas[0].linhas[0].unidades = -1; }), 'inválidos'],
      ['código repetido', estragar((c, d) => { d.vendas[0].codigo = d.vendas[1].codigo; }), 'está repetido'],
      ['sorteio em falta', estragar((c, d) => { d.vendas[0].edicaoId = 'nada'; }), 'não existe'],
      ['data impossível', estragar((c, d) => { d.vendas[0].dataVenda = '2026-02-30'; }), 'data inválida'],
      ['talão zero', estragar((c, d) => { d.vendas[0].talao = 0; }), 'talão inválido']
    ];
    await abrirCopias(app);
    for (const [nome, c, msg] of casos) {
      await app.locator('#imp-file').setInputFiles(ficheiro(c));
      await expect(app.locator('#v-copias .errs'), nome).toContainText(msg);
      await expect(app.locator('[data-act="imp-merge"], [data-act="imp-replace"]')).toHaveCount(0);
      await app.locator('[data-act="imp-cancel"]').click();
    }
    expect(await dados(app)).toEqual(antes);
  });

  test('o CSV tem uma linha por número, com zeros à esquerda e texto protegido', async ({ app }) => {
    await preparar(app);
    const t = await app.evaluate(async () => (await import('/js/backup.js')).csv().blob.arrayBuffer().then(b => [...new Uint8Array(b)]));
    const txt = Buffer.from(t).toString('utf8');
    expect(txt.charCodeAt(0)).toBe(0xfeff);
    const linhas = txt.slice(1).trimEnd().split('\r\n');
    expect(linhas).toHaveLength(6);
    expect(linhas[1]).toMatch(/^000005;20\/12\/2026;23\/12\/2026 12:0\d;"Sorteio «Natal»; 2026";31\/12\/2026;1;001;2;2;Ativa;1$/);
    expect(linhas.filter(l => l.includes(';Anulada;'))).toHaveLength(1);
  });
});

test.describe('Defeitos conhecidos nas cópias', () => {
  test.describe('com a transferência de ficheiros recusada', () => {
    test.use({ acceptDownloads: false });

    test('defeito 4a: a cópia falhada não é dada como feita', async ({ app }) => {
      await criar(app, [{}]);
      await abrirCopias(app);
      const [d] = await Promise.all([app.waitForEvent('download'), app.locator('[data-act="bk-save"]').click()]);
      expect(await d.failure()).not.toBeNull();
      await expect(app.locator('#toast')).toHaveClass(/on/);
      defeito('4a', { obtido: (await app.locator('#v-copias .bs-card b').innerText()).startsWith('Última cópia: hoje'), correto: false, atual: true });
    });

    test('defeito 4b: sem a cópia prévia, substituir não apaga os dados', async ({ app }) => {
      const vazia = await copia(app);
      await criar(app, [{}]);
      await abrirCopias(app);
      await app.locator('#imp-file').setInputFiles(ficheiro(vazia));
      await app.locator('[data-act="imp-replace"]').click();
      const [d] = await Promise.all([app.waitForEvent('download'), app.locator('[data-act="imp-replace-ok"]').click()]);
      expect(await d.failure()).not.toBeNull();
      await expect(app.locator('#toast')).toHaveClass(/on/);
      defeito('4b', { obtido: (await vendas(app)).length, correto: 1, atual: 0 });
    });
  });

  test('defeito 5: substituir por uma cópia antiga não faz repetir números de talão', async ({ app }) => {
    await criar(app, [{}]);
    const antiga = await copia(app);
    expect((await criar(app, [{}, {}])).map(v => v.talao)).toEqual([2, 3]);
    await importar(app, antiga, 'substituir');
    defeito(5, { obtido: (await criar(app, [{}]))[0].talao, correto: 4, atual: 2 });
  });

  test('defeito 8a: uma cópia adulterada não executa código', async ({ app }) => {
    const c = await copia(app);
    c.dados.sorteios.push({ id: 'x"><img src=x onerror="window.__executou=true">', nome: 'Z', ativo: true, predefinido: false });
    const aceite = await importar(app, c, 'juntar').then(() => true, () => false);
    let executou = false;
    if (aceite) {
      await app.locator('nav [data-v="mais"]').click();
      executou = await app.waitForFunction(() => window.__executou === true, null, { timeout: 2000 }).then(() => true, () => false);
    }
    defeito('8a', { obtido: executou, correto: false, atual: true });
  });

  test('defeito 8b: uma cópia sem tipos de sorteio não provoca um erro interno', async ({ app }) => {
    await abrirCopias(app);
    await app.locator('#imp-file').setInputFiles(ficheiro({ formato: 'registo-vendas-backup', versao: 1, dados: { sorteios: [], edicoes: [], vendas: [], alteracoes: [] } }));
    await expect(app.locator('#v-copias .card, #v-copias .errs').first()).toBeVisible();
    let texto = '';
    if (await app.locator('[data-act="imp-replace"]').count()) {
      await app.locator('[data-act="imp-replace"]').click();
      await app.locator('[data-act="imp-replace-ok"]').click();
      await expect(app.locator('#toast')).toHaveClass(/on/);
      texto = await app.locator('#toast').innerText();
    }
    defeito('8b', { obtido: /undefined/.test(texto), correto: false, atual: true });
  });
});
