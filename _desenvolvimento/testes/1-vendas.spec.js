const { test, expect, HOJE, abrir, recarregar, teclas, escolherSorteio, guardar, lerBD, vendas, criar, defeito } = require('./apoio/base');

const SORTEIO = { dataSorteio: '2026-12-25' };

test.describe('Registar uma venda', () => {
  test('grava números, unidades, sorteio e datas, e mantém-nos ao reabrir', async ({ app }) => {
    await escolherSorteio(app, { sorteio: 'Euromilhões', ...SORTEIO });
    await teclas(app, '0072>99910>');
    await guardar(app);
    await recarregar(app);
    const bd = await lerBD(app);
    expect(bd.vendas).toHaveLength(1);
    expect(bd.vendas[0]).toMatchObject({ codigo: '000001', talao: 1, dataVenda: HOJE, estado: 'ativa', versao: 1, linhas: [{ numero: '007', unidades: 2 }, { numero: '999', unidades: 10 }] });
    expect(bd.edicoes).toHaveLength(1);
    expect(bd.edicoes[0]).toMatchObject({ id: bd.vendas[0].edicaoId, sorteioId: 'em', dataSorteio: '2026-12-25' });
    expect(bd.alteracoes.map(a => [a.tipo, a.vendaId])).toEqual([['criacao', bd.vendas[0].id]]);
  });

  test('completa com zeros um número curto (7 passa a 007)', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '7>3>');
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '007×3', 'ativa']]);
  });

  test('recusa o número 000 e zero unidades', async ({ app }) => {
    await teclas(app, '000');
    await expect(app.locator('#msg')).toContainText('000 não é válido');
    await teclas(app, '1230');
    await expect(app.locator('#msg')).toContainText('começam em 1');
  });

  test('soma as unidades de um número repetido na mesma linha', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1232>1235>');
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '123×7', 'ativa']]);
  });

  test('não guarda sem data do sorteio', async ({ app }) => {
    await teclas(app, '1232>');
    await app.locator('#save').click();
    await expect(app.locator('#msg')).toContainText('Escolha a data do sorteio');
    expect(await vendas(app)).toEqual([]);
  });

  test('dois toques seguidos em Guardar criam uma só venda', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1232>');
    await app.locator('#save').evaluate(b => { b.click(); b.click(); });
    await expect(app.locator('#done .done')).toBeVisible();
    expect(await vendas(app)).toHaveLength(1);
  });

  test('recupera a venda em curso ao reabrir', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1232>');
    await recarregar(app);
    await expect(app.locator('#msg')).toContainText('foi recuperada');
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '123×2', 'ativa']]);
  });

  test('num dia novo volta a exigir a data do sorteio', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await app.clock.setSystemTime(new Date('2026-12-24T09:00:00Z'));
    await app.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(app.locator('#ctx')).toContainText('Sem data do sorteio');
    await expect(app.locator('#ctx')).toContainText('Hoje 24/12');
  });

  test('as regras recusam dados inválidos e nada fica gravado', async ({ app }) => {
    const casos = [{ dataVenda: '2026-02-30' }, { dataSorteio: '' }, { sorteioId: 'nao-existe' }, { linhas: [] },
      { linhas: [{ numero: '000', unidades: 1 }] }, { linhas: [{ numero: '1000', unidades: 1 }] }, { linhas: [{ numero: '7', unidades: 1 }] },
      { linhas: [{ numero: '001', unidades: 0 }] }, { linhas: [{ numero: '001', unidades: 1.5 }] }, { linhas: [{ numero: '001', unidades: -1 }] }];
    for (const c of casos) await expect(criar(app, [c]), JSON.stringify(c)).rejects.toThrow();
    expect(await vendas(app)).toEqual([]);
  });

  test('uma gravação interrompida a meio não deixa nada na base de dados', async ({ app }) => {
    const antes = await lerBD(app);
    const erro = await app.evaluate(async () => {
      const db = await import('/js/db.js');
      return db.run(['vendas', 'meta'], 'readwrite', async s => {
        await db.req(s.meta.put({ chave: 'contador', valor: 99 }));
        await db.req(s.vendas.add({ id: 'x', codigo: '000099' }));
        throw new Error('interrompida');
      }).catch(e => e.message);
    });
    expect(erro).toBe('interrompida');
    expect(await lerBD(app)).toEqual(antes);
  });
});

test.describe('Corrigir, anular e reativar', () => {
  test('a correção pelo ecrã guarda os valores anteriores e mantém código e talão', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1232>');
    await guardar(app);
    await app.locator('nav [data-v="historico"]').click();
    await app.locator('#h-list .vc').click();
    await app.locator('[data-act="corrigir"]').click();
    await teclas(app, '4561>');
    await app.locator('#save').click();
    await app.locator('#c-mot').fill('faltava um número');
    await app.locator('[data-act="corr-ok"]').click();
    await expect(app.locator('#done')).toContainText('corrigida');
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '123×2 456×1', 'ativa']]);
    const alt = (await lerBD(app)).alteracoes.find(a => a.tipo === 'correcao');
    expect(alt.motivo).toBe('faltava um número');
    expect(alt.antes.linhas).toEqual([{ numero: '123', unidades: 2 }]);
    expect(alt.depois.linhas).toEqual([{ numero: '123', unidades: 2 }, { numero: '456', unidades: 1 }]);
  });

  test('uma correção não pode mudar o tipo nem a data do sorteio', async ({ app }) => {
    const [v] = await criar(app, [{}]);
    for (const s of [{ sorteioId: 'tb', dataSorteio: '2026-12-25' }, { sorteioId: 'em', dataSorteio: '2026-12-29' }]) {
      const m = await app.evaluate(async ([id, s]) => { const S = await import('/js/store.js'); return S.corrigirVenda(id, { dataVenda: '2026-12-23', linhas: [{ numero: '011', unidades: 1 }], ...s }, '').then(() => 'aceite', e => e.message); }, [v.id, s]);
      expect(m).toContain('Não é possível mudar o sorteio');
    }
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '010×1', 'ativa']]);
  });

  test('uma venda anulada fica no histórico, sai de todos os totais e volta ao reativar', async ({ app }) => {
    const [, b] = await criar(app, [{ linhas: [{ numero: '010', unidades: 3 }] }, { linhas: [{ numero: '020', unidades: 40 }] }]);
    const totais = async () => {
      const o = {};
      await app.locator('nav [data-v="inicio"]').click(); o.inicio = await app.locator('#v-inicio .bigN').innerText();
      await app.locator('nav [data-v="historico"]').click(); o.historico = await app.locator('#h-list .sum').innerText();
      await app.locator('nav [data-v="numeros"]').click(); o.numeros = (await app.locator('#n-scope').innerText()).split('\n').pop();
      await app.locator('nav [data-v="mais"]').click(); await app.locator('.menu[data-v="estatisticas"]').click();
      o.estatisticas = (await app.locator('#v-estatisticas .st b').first().innerText());
      await app.locator('nav [data-v="mais"]').click(); await app.locator('.menu[data-v="consulta"]').click();
      o.consulta = (await app.locator('#v-consulta tr.tt').innerText()).split(/\s*\t\s*/);
      return o;
    };
    const comTudo = { inicio: '43', historico: '2 vendas · 43 unidades', numeros: '2 números com vendas · 43 unidades', estatisticas: '43', consulta: ['Total', '2', '43', '21,50 €'] };
    expect(await totais()).toEqual(comTudo);
    await app.evaluate(async id => { await (await import('/js/store.js')).anularVenda(id, 'desistiu'); }, b.id);
    expect(await totais()).toEqual({ inicio: '3', historico: '1 venda · 3 unidades · 1 anulada, fora dos totais', numeros: '1 número com vendas · 3 unidades', estatisticas: '3', consulta: ['Total', '1', '3', '1,50 €'] });
    await app.locator('nav [data-v="historico"]').click();
    await expect(app.locator('#h-list .vc')).toHaveCount(2);
    await app.evaluate(async id => { await (await import('/js/store.js')).reativarVenda(id, ''); }, b.id);
    expect(await totais()).toEqual(comTudo);
    expect((await lerBD(app)).alteracoes.filter(a => a.vendaId === b.id).map(a => a.tipo).sort()).toEqual(['anulacao', 'criacao', 'reativacao']);
  });

  test('uma venda anulada não pode ser corrigida', async ({ app }) => {
    const [v] = await criar(app, [{}]);
    const m = await app.evaluate(async id => { const S = await import('/js/store.js'); await S.anularVenda(id, ''); return S.corrigirVenda(id, { dataVenda: '2026-12-23', sorteioId: 'em', dataSorteio: '2026-12-25', linhas: [{ numero: '011', unidades: 1 }] }, '').then(() => 'aceite', e => e.message); }, v.id);
    expect(m).toContain('Só é possível corrigir vendas ativas');
  });

  test('um tipo de sorteio com vendas não pode ser eliminado', async ({ app }) => {
    const m = await app.evaluate(async () => {
      const S = await import('/js/store.js'); const s = await S.criarSorteio('Outro', '');
      await S.criarVenda({ dataVenda: '2026-12-23', sorteioId: s.id, dataSorteio: '2026-12-25', linhas: [{ numero: '001', unidades: 1 }] });
      return S.eliminarSorteio(s.id).then(() => 'aceite', e => e.message);
    });
    expect(m).toContain('só pode ser desativado');
    expect(await vendas(app)).toHaveLength(1);
  });
});

test.describe('Consulta e ecrãs', () => {
  test('a consulta por sorteio agrupa o mesmo número entre talões e separa os sorteios', async ({ app }) => {
    await criar(app, [
      { linhas: [{ numero: '010', unidades: 1 }, { numero: '020', unidades: 1 }] },
      { linhas: [{ numero: '010', unidades: 1 }, { numero: '030', unidades: 4 }] },
      { dataSorteio: '2026-12-29', linhas: [{ numero: '010', unidades: 50 }] }
    ]);
    const r = await app.evaluate(async () => { const c = (await import('/js/ui.js')).consultaSorteio('em|2026-12-25'); return [...c.cats, { t: 'Total', ...c.total }].map(x => [x.t, x.n, Number(x.u), Number(x.c)]); });
    expect(r).toEqual([['Com 1 unidade', 1, 1, 50], ['Com 2 unidades', 1, 2, 100], ['Com 3 ou mais unidades', 1, 4, 200], ['Total', 3, 7, 350]]);
  });

  for (const width of [360, 412]) test(`os ecrãs cabem na largura de um telemóvel (${width} px)`, async ({ app }) => {
    await app.setViewportSize({ width, height: 740 });
    await criar(app, [{ linhas: [{ numero: '010', unidades: 123456 }, { numero: '999', unidades: 2 }] }]);
    for (const v of ['registar', 'inicio', 'historico', 'numeros', 'mais', 'estatisticas', 'copias', 'consulta']) {
      await app.evaluate(v => { location.hash = v; }, v);
      await expect(app.locator('#v-' + v)).toBeVisible();
      expect(await app.evaluate(() => { const m = document.querySelector('main'); return Math.max(document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth); }), v).toBeLessThanOrEqual(0);
    }
    await app.evaluate(() => { location.hash = 'registar'; });
    await expect(app.locator('#save')).toBeInViewport({ ratio: 1 });
  });
});

test.describe('Defeitos conhecidos no ecrã Registar', () => {
  test('defeito 1: a data da venda escolhida mantém-se ao reabrir a aplicação', async ({ app }) => {
    await escolherSorteio(app, { dataVenda: '2026-12-01', ...SORTEIO });
    await teclas(app, '1235>');
    await expect(app.locator('#ctx')).toContainText('01/12');
    await recarregar(app);
    await guardar(app);
    defeito(1, { obtido: (await vendas(app))[0][2], correto: '2026-12-01', atual: HOJE });
  });

  test('defeito 2: trocar o número em curso não junta as unidades antigas às novas', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1235');
    await app.locator('#f-num').click();
    await teclas(app, '4565');
    await guardar(app);
    defeito(2, { obtido: (await vendas(app))[0][3], correto: '456×5', atual: '456×55' });
  });

  test('defeito 3: um número incompleto impede a gravação, em vez de ser descartado', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1112>2225');
    await app.locator('#f-num').click();
    await teclas(app, '34');
    await app.locator('#save').click();
    await expect(app.locator('#msg')).not.toContainText('Agora');
    await expect(app.locator('#save')).not.toContainText('A guardar');
    defeito(3, { obtido: (await vendas(app)).map(v => v[3]), correto: [], atual: ['111×2'] });
  });

  test('defeito 6: duas janelas com o mesmo rascunho não perdem linhas', async ({ app, servidor }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1111>');
    const outra = await app.context().newPage();
    await outra.clock.install({ time: new Date('2026-12-23T12:01:00Z') });
    await abrir(outra, servidor.url);
    await guardar(app);
    await teclas(outra, '2227>');
    await outra.locator('#save').click();
    await expect(outra.locator('#save')).not.toContainText('A guardar');
    const gravado = (await vendas(outra)).some(v => v[3].includes('222×7'));
    const dizGuardada = await outra.locator('#done').innerText().then(t => t.includes('guardada'));
    // Correto: ou a linha fica gravada, ou a aplicação não diz que a venda foi guardada.
    defeito(6, { obtido: { perdida: dizGuardada && !gravado }, correto: { perdida: false }, atual: { perdida: true } });
  });

  test('defeito 7: Desfazer durante uma edição não altera o número errado', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1111>2222>');
    await app.locator('[data-act="rm"][data-v="0"]').click();
    await app.locator('[data-act="ln"][data-v="0"]').click();
    await app.locator('#t-act').click();
    await teclas(app, '9>');
    await guardar(app);
    defeito(7, { obtido: (await vendas(app))[0][3], correto: '111×1 222×9', atual: '111×9 222×2' });
  });
});
