const { test, expect, HOJE, abrir, recarregar, teclas, escolherSorteio, guardar, lerBD, vendas, criar } = require('./apoio/base');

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

// Defeitos da versão 1.3.0, corrigidos na 1.3.1. Todos estes testes reprovam na 1.3.0, exceto os marcados com (*),
// que protegem comportamentos que já estavam certos.
const linhas = async page => (await vendas(page)).map(v => v[3]);
const campo = async page => [await page.locator('#f-num b').innerText(), await page.locator('#f-uni b').innerText()].map(t => t.trim());
async function corrigirPrimeira(page) {
  await page.locator('nav [data-v="historico"]').click();
  await page.locator('#h-list .vc').first().click();
  await page.locator('[data-act="corrigir"]').click();
  await expect(page.locator('#done .corr')).toBeVisible();
}

test.describe('Data da venda ao reabrir (defeito 1)', () => {
  test('no mesmo dia, a data escolhida mantém-se e a venda é gravada com ela', async ({ app }) => {
    await escolherSorteio(app, { dataVenda: '2026-12-01', ...SORTEIO });
    await teclas(app, '1235>');
    await recarregar(app);
    await expect(app.locator('#ctx')).toHaveClass(/\bw\b/);
    await expect(app.locator('#ctx .warn')).toContainText('Atenção: a data da venda (01/12) não é a de hoje (23/12)');
    await guardar(app);
    expect((await vendas(app))[0][2]).toBe('2026-12-01');
  });

  test('num dia novo, com uma venda em curso, a data e o sorteio mantêm-se, com aviso, e têm de ser confirmados', async ({ app }) => {
    await escolherSorteio(app, { dataVenda: '2026-12-01', ...SORTEIO });
    await teclas(app, '1235>');
    await abrirNoDia(app, '2026-12-24T09:00:00Z');
    await expect(app.locator('#ctx .warn')).toContainText('Atenção: a data da venda (01/12) não é a de hoje (24/12)');
    await expect(app.locator('#ctx')).toContainText('Sorteio sex 25/12');
    await app.locator('#save').click();
    await expect(app.locator('#sheet h2')).toContainText('Confirme a data e o sorteio');
    expect(await vendas(app)).toEqual([]);
    await app.locator('[data-act="c-ok"]').click();
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, '2026-12-01', '123×5', 'ativa']]);
  });

  test('num dia novo, sem nada em curso, a data que era a do próprio dia passa para a de hoje (*)', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await abrirNoDia(app, '2026-12-24T09:00:00Z');
    await expect(app.locator('#ctx')).toContainText('Hoje 24/12');
    await expect(app.locator('#ctx')).toContainText('Sem data do sorteio');
    await expect(app.locator('#ctx .warn')).not.toContainText('não é a de hoje');
  });

  test('uma data guardada inválida é ignorada, sem erro', async ({ app }) => {
    for (const data of ['2026-02-30', 'x', 5, null, '"><b>']) {
      await app.evaluate(data => localStorage.setItem('rv-ctx', JSON.stringify({ data, sid: 'em', ds: '2026-12-25', dia: '2026-12-23' })), data);
      await recarregar(app);
      await expect(app.locator('#ctx')).toContainText('Hoje 23/12');
    }
  });
});

// Reabre a aplicação noutro dia: o mesmo armazenamento, com o relógio adiantado.
async function abrirNoDia(page, instante) {
  await page.clock.setFixedTime(new Date(instante));
  await recarregar(page);
}

test.describe('Número e unidades em curso (defeitos 2 e 3)', () => {
  test.beforeEach(async ({ app }) => { await escolherSorteio(app, SORTEIO); });

  test('trocar o número não junta as unidades antigas às novas', async ({ app }) => {
    await teclas(app, '1235');
    await app.locator('#f-num').click();
    await teclas(app, '4565');
    await guardar(app);
    expect(await linhas(app)).toEqual(['456×5']);
  });

  test('apagar algarismos do número também limpa as unidades', async ({ app }) => {
    await teclas(app, '1235');
    await app.locator('#f-num').click();
    await teclas(app, '<');
    expect((await campo(app)).map(x => x.replace(/\s/g, ''))).toEqual(['12_', '0']);
    await teclas(app, '4');
    expect(await campo(app)).toEqual(['124', '0']);
    await teclas(app, '7');
    await guardar(app);
    expect(await linhas(app)).toEqual(['124×7']);
  });

  test('tocar no campo Número sem o alterar mantém as unidades (*)', async ({ app }) => {
    await teclas(app, '1235');
    await app.locator('#f-num').click();
    await guardar(app);
    expect(await linhas(app)).toEqual(['123×5']);
  });

  test('um número incompleto impede a gravação e a mensagem diz o que falta', async ({ app }) => {
    await teclas(app, '1112>2225');
    await app.locator('#f-num').click();
    await teclas(app, '34');
    await app.locator('#save').click();
    await expect(app.locator('#msg')).toContainText('Complete as unidades ou apague o número em curso');
    expect(await linhas(app)).toEqual([]);
    await teclas(app, '46>');            // completa 344 × 6
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×2 344×6']);
  });

  test('durante uma correção, valem as mesmas regras', async ({ app }) => {
    await teclas(app, '1111>');
    await guardar(app);
    await corrigirPrimeira(app);
    await teclas(app, '1235');
    await app.locator('#f-num').click();
    await teclas(app, '34');
    await app.locator('#save').click();
    await expect(app.locator('#msg')).toContainText('Complete as unidades');
    await expect(app.locator('#app')).not.toHaveClass(/\bso\b/);
    await teclas(app, '45>');
    await app.locator('#save').click();
    await app.locator('[data-act="corr-ok"]').click();
    await expect(app.locator('#done')).toContainText('corrigida');
    expect(await linhas(app)).toEqual(['111×1 344×5']);
  });
});

test.describe('Duas janelas com o mesmo rascunho (defeito 6)', () => {
  // Na 1.3.1 cada janela tem o seu rascunho. Isto só pode acontecer num navegador sem Web Locks, em que não se sabe
  // que rascunhos estão abertos: a chave única da venda continua a impedir duplicados.
  // A primeira janela tem 111 × 1 em curso; a segunda abre com o mesmo rascunho e a primeira guarda-o.
  async function duasJanelas(app, servidor) {
    await app.context().addInitScript(() => Object.defineProperty(Navigator.prototype, 'locks', { value: undefined }));
    await recarregar(app);
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1111>');
    const outra = await app.context().newPage();
    await outra.clock.install({ time: new Date('2026-12-23T12:01:00Z') });
    await abrir(outra, servidor.url);
    await expect(outra.locator('#lines .ln')).toHaveCount(1);
    await guardar(app);
    return outra;
  }

  test('com a mesma lista, há uma só venda (*)', async ({ app, servidor }) => {
    const outra = await duasJanelas(app, servidor);
    await guardar(outra);
    await expect(outra.locator('#done')).toContainText('Venda 000001 guardada');
    expect(await linhas(app)).toEqual(['111×1']);
  });

  test('com listas diferentes, pergunta antes de gravar e mostra o que já está gravado', async ({ app, servidor }) => {
    const outra = await duasJanelas(app, servidor);
    await teclas(outra, '2227>');
    await outra.locator('#save').click();
    await expect(outra.locator('#sheet h2')).toContainText('já foi guardada noutra janela');
    await expect(outra.locator('#sheet')).toContainText('000001');
    await expect(outra.locator('#sheet')).toContainText('222 × 7');
    await expect(outra.locator('#msg')).toContainText('NÃO foi guardada');
    expect(await linhas(app)).toEqual(['111×1']);
  });

  test('«Voltar à lista» não grava nem perde nada; sem a linha repetida, guarda-se só o que falta', async ({ app, servidor }) => {
    const outra = await duasJanelas(app, servidor);
    await teclas(outra, '2227>');
    await outra.locator('#save').click();
    await outra.getByRole('button', { name: 'Voltar à lista' }).click();
    await expect(outra.locator('#lines .ln')).toHaveCount(2);
    expect(await linhas(app)).toEqual(['111×1']);
    await outra.locator('[data-act="rm"][data-v="0"]').click();
    await outra.locator('#save').click();
    await outra.getByRole('button', { name: 'Guardar como venda nova' }).click();
    await expect(outra.locator('#done')).toContainText('Venda 000002 guardada');
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1', 'ativa'], ['000002', 2, HOJE, '222×7', 'ativa']]);
  });

  test('«Guardar como venda nova» grava a lista completa uma só vez, mesmo com dois toques', async ({ app, servidor }) => {
    const outra = await duasJanelas(app, servidor);
    await teclas(outra, '2227');           // sem tocar em Adicionar
    await outra.locator('#save').click();
    await outra.getByRole('button', { name: 'Guardar como venda nova' }).evaluate(b => { b.click(); b.click(); });
    await expect(outra.locator('#done')).toContainText('Venda 000002 guardada');
    await expect(outra.locator('#lines .ln')).toHaveCount(0);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1', 'ativa'], ['000002', 2, HOJE, '111×1 222×7', 'ativa']]);
  });

  test('se a venda da outra janela já foi anulada, também pergunta', async ({ app, servidor }) => {
    const outra = await duasJanelas(app, servidor);
    await app.evaluate(async () => { const S = await import('/js/store.js'); await S.anularVenda(S.st.V[0].id, ''); });
    await outra.locator('#save').click();
    await expect(outra.locator('#sheet')).toContainText('anulada');
    expect(await vendas(app)).toHaveLength(1);
  });

  test('uma data ou um sorteio diferente também conta como lista diferente', async ({ app, servidor }) => {
    for (const x of [{ dataVenda: '2026-12-22' }, { sorteioId: 'tb' }, { dataSorteio: '2026-12-29' }]) {
      const chave = JSON.stringify(x);
      await criar(app, [{ chave }]);
      await expect(criar(app, [{ chave, ...x }])).rejects.toThrow(/noutra janela/);
    }
    // A mesma venda, com as linhas por outra ordem, continua a ser a mesma.
    const L = [{ numero: '001', unidades: 1 }, { numero: '002', unidades: 2 }];
    const [a] = await criar(app, [{ chave: 'k', linhas: L }]), [b] = await criar(app, [{ chave: 'k', linhas: [...L].reverse() }]);
    expect(b.id).toBe(a.id);
    expect(await vendas(app)).toHaveLength(4);
  });
});

test.describe('Desfazer a remoção de uma linha (defeito 7)', () => {
  test.beforeEach(async ({ app }) => { await escolherSorteio(app, SORTEIO); await teclas(app, '1111>2222>3333>'); });
  const remover = (app, i) => app.locator(`[data-act="rm"][data-v="${i}"]`).click();
  const editar = (app, i) => app.locator(`[data-act="ln"][data-v="${i}"]`).click();

  test('com uma linha posterior em edição, altera só essa linha', async ({ app }) => {
    await remover(app, 0); await editar(app, 0);
    await app.locator('#t-act').click();
    await teclas(app, '9>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×1 222×9 333×3']);
  });

  test('com uma linha anterior em edição, altera só essa linha (*)', async ({ app }) => {
    await remover(app, 2); await editar(app, 0);
    await app.locator('#t-act').click();
    await teclas(app, '9>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×9 222×2 333×3']);
  });

  test('se o número já foi reintroduzido, soma na mesma linha, sem a repetir', async ({ app }) => {
    await remover(app, 0);
    await teclas(app, '1114>');
    await app.locator('#t-act').click();
    await expect(app.locator('#lines .ln')).toHaveCount(3);
    await guardar(app);
    expect(await linhas(app)).toEqual(['222×2 333×3 111×5']);
  });

  test('depois de a venda ser guardada, Desfazer não mexe na venda seguinte', async ({ app }) => {
    await remover(app, 0);
    await app.evaluate(() => document.querySelector('#save').click());
    await expect(app.locator('#done .done')).toBeVisible();
    await app.evaluate(() => document.querySelector('#t-act').click());
    await expect(app.locator('#lines .ln')).toHaveCount(0);
    expect(await linhas(app)).toEqual(['222×2 333×3']);
  });
});

test.describe('Tocar numa linha com outra introdução em curso (defeito 9)', () => {
  test.beforeEach(async ({ app }) => { await escolherSorteio(app, SORTEIO); await teclas(app, '1111>2222>'); });

  for (const [nome, t, esperado] of [['completo', '3334', ['333', '4']], ['sem unidades', '333', ['333', '0']], ['incompleto', '33', ['33_', '0']]]) {
    test(`um número ${nome} não é descartado e a mensagem explica o que fazer`, async ({ app }) => {
      await teclas(app, t);
      await app.locator('[data-act="ln"][data-v="0"]').click();
      await expect(app.locator('#msg')).toContainText('Primeiro adicione ou apague');
      expect((await campo(app)).map(x => x.replace(/\s/g, ''))).toEqual(esperado);
    });
  }

  test('o número completo é gravado se se guardar logo a seguir', async ({ app }) => {
    await teclas(app, '3334');
    await app.locator('[data-act="ln"][data-v="0"]').click();
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×1 222×2 333×4']);
  });

  test('sem nada em curso, tocar numa linha permite alterá-la (*)', async ({ app }) => {
    await app.locator('[data-act="ln"][data-v="0"]').click();
    await app.locator('[data-act="ln"][data-v="1"]').click();
    await teclas(app, '8>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×1 222×8']);
  });
});

test.describe('Unidades por confirmar numa linha em alteração (defeito 10)', () => {
  const PENDENTE = /Unidades do 111 por confirmar: toque em Atualizar ou cancele/;
  const linha = (app, i) => app.locator(`[data-act="ln"][data-v="${i}"]`);
  // 111 × 1 e 222 × 2 na lista; a linha 111 fica em alteração, com 9 unidades por confirmar.
  test.beforeEach(async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1111>2222>');
    await linha(app, 0).click();
    await teclas(app, '9');
  });
  async function continuaPendente(app) {
    await expect(app.locator('#msg')).toContainText(PENDENTE);
    await expect(app.locator('#msg')).toHaveClass(/\be\b/);
    await expect(app.getByRole('button', { name: 'Cancelar alteração' })).toBeVisible();
    expect(await campo(app)).toEqual(['111', '9']);
    await expect(app.locator('#f-uni')).toHaveClass(/\bon\b/);
    await expect(app.locator('#lines .ln.ed .n')).toHaveText('111');
  }

  test('cenário 1: tocar no campo Número é impedido, e Atualizar confirma', async ({ app }) => {
    await app.locator('#f-num').click();
    await continuaPendente(app);
    await teclas(app, '>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×9 222×2']);
  });

  test('cenário 2: tocar noutra linha é impedido, e Atualizar confirma', async ({ app }) => {
    await linha(app, 1).click();
    await continuaPendente(app);
    await teclas(app, '>');
    await linha(app, 1).click();
    await teclas(app, '8>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×9 222×8']);
  });

  test('num ecrã pequeno (360 × 640), a mensagem não tapa Atualizar, Cancelar nem Guardar', async ({ app }) => {
    await app.setViewportSize({ width: 360, height: 640 });
    await app.locator('#f-num').click();
    await continuaPendente(app);
    const barra = (await app.locator('nav.bar').boundingBox()).y;
    for (const s of ['#k-ok', '[data-act="ed-cancel"]', '#save']) { const c = await app.locator(s).boundingBox(); expect(c.y + c.height, s).toBeLessThanOrEqual(barra); }
  });

  test('tocar outra vez na mesma linha também não apaga as unidades', async ({ app }) => {
    await linha(app, 0).click();
    await continuaPendente(app);
  });

  test('toques repetidos nunca forçam a mudança, e os algarismos seguintes contam para as mesmas unidades', async ({ app }) => {
    for (let i = 0; i < 3; i++) { await app.locator('#f-num').click(); await linha(app, 1).click(); }
    await continuaPendente(app);
    await teclas(app, '5>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×95 222×2']);
  });

  test('«Cancelar alteração» repõe as unidades anteriores e liberta os campos', async ({ app }) => {
    await app.locator('#f-num').click();
    await app.getByRole('button', { name: 'Cancelar alteração' }).click();
    await expect(app.locator('#msg')).toContainText('Alteração cancelada. O 111 mantém 1 unid.');
    await expect(app.getByRole('button', { name: 'Cancelar alteração' })).toHaveCount(0);
    await linha(app, 1).click();
    await teclas(app, '7>3334>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×1 222×7 333×4']);
  });

  test('depois de apagar as unidades com a tecla, já é possível mudar', async ({ app }) => {
    await teclas(app, '<');
    await linha(app, 1).click();
    expect((await campo(app))[0]).toBe('222');
    await app.locator('#f-num').click();
    await teclas(app, '3334>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×1 222×2 333×4']);
  });

  test('Guardar venda sem tocar em Atualizar grava as unidades escritas (*)', async ({ app }) => {
    await expect(app.locator('#save')).toContainText('2 números · 11 unid.');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×9 222×2']);
  });

  test('remover outra linha, desfazer e mudar de ecrã mantêm as unidades por confirmar (*)', async ({ app }) => {
    await app.locator('[data-act="rm"][data-v="1"]').click();
    expect(await campo(app)).toEqual(['111', '9']);
    await app.locator('#t-act').click();
    await app.locator('nav [data-v="historico"]').click();
    await app.locator('nav [data-v="registar"]').click();
    expect(await campo(app)).toEqual(['111', '9']);
    await teclas(app, '>');
    await guardar(app);
    expect(await linhas(app)).toEqual(['111×9 222×2']);
  });

  test('durante a correção de uma venda, vale a mesma proteção', async ({ app }) => {
    await teclas(app, '>');
    await guardar(app);
    await corrigirPrimeira(app);
    await linha(app, 0).click();
    await teclas(app, '9');
    await app.locator('#f-num').click();
    await continuaPendente(app);
    await linha(app, 1).click();
    await continuaPendente(app);
    await app.getByRole('button', { name: 'Cancelar alteração' }).click();
    await expect(app.locator('#done .corr')).toBeVisible();   // cancela a alteração da linha, não a correção
    await linha(app, 1).click();
    await teclas(app, '6>');
    await app.locator('#save').click();
    await app.locator('[data-act="corr-ok"]').click();
    await expect(app.locator('#done')).toContainText('corrigida');
    expect(await linhas(app)).toEqual(['111×9 222×6']);
  });
});
