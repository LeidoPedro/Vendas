// Preservação da edição em curso (defeito 11): fecho, atualização e falhas, em vendas novas e correções, com uma e duas janelas.
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('@playwright/test');
const { test, expect, HOJE, INICIO, abrir, recarregar, teclas, escolherSorteio, guardar, abrirCopias, lerBD, vendas, criar } = require('./apoio/base');

const SORTEIO = { dataSorteio: '2026-12-25' };
const rascunhos = async p => (await lerBD(p)).meta.filter(m => m.chave.startsWith('rascunho:'));
const ecra = p => p.evaluate(() => ({
  linhas: [...document.querySelectorAll('#lines .ln')].map(l => l.querySelector('.n').textContent + '×' + l.querySelector('.u').textContent),
  num: document.querySelector('#f-num b').textContent, uni: document.querySelector('#f-uni b').textContent,
  ativo: document.querySelector('.fld.on').id, aAlterar: !!document.querySelector('#lines .ln.ed'), contexto: document.querySelector('#ctx b').textContent + '|' + document.querySelectorAll('#ctx b')[1].textContent
}));
const faixa = p => p.locator('#done .corr');
async function novaJanela(app, servidor) {
  const p = await app.context().newPage();
  await p.clock.install({ time: INICIO });
  await abrir(p, servidor.url);
  return p;
}
async function abrirNoDia(p, dia) { await p.clock.setFixedTime(new Date(dia + 'T09:00:00Z')); await recarregar(p); }
async function corrigir(p, i = 0) {
  await p.evaluate(() => { location.hash = 'historico'; });
  await p.locator('#v-historico [data-act="venda"]').nth(i).click();
  await p.locator('#sheet [data-act="corrigir"]').click();
  await expect(faixa(p)).toBeVisible();
}
// Espera que o último estado do ecrã esteja gravado na base de dados.
const gravado = (p, f) => expect.poll(async () => { const r = await rascunhos(p); return r.some(x => f(x.valor)); }).toBe(true);

test.describe('Recuperar a edição em curso', () => {
  test.beforeEach(async ({ app }) => { await escolherSorteio(app, SORTEIO); });

  for (const [nome, seq] of [['um número incompleto', '12'], ['um número sem unidades', '123'], ['um número com unidades por adicionar', '12345'], ['uma linha e outro número a meio', '1111>2227']]) {
    test(`venda nova: ${nome} volta exatamente como estava`, async ({ app }) => {
      await teclas(app, seq);
      const antes = await ecra(app);
      await gravado(app, v => v.cur.num !== '');
      await recarregar(app);
      expect(await ecra(app)).toEqual(antes);
      await expect(faixa(app)).toContainText('Rascunho recuperado');
      const bd = await lerBD(app);
      expect([bd.vendas, bd.edicoes, bd.alteracoes, bd.meta.filter(m => m.chave === 'contador')]).toEqual([[], [], [], []]);
    });
  }

  test('venda nova: as unidades por confirmar de uma linha voltam, e pode continuar-se', async ({ app }) => {
    await teclas(app, '1111>2222>');
    await app.locator('[data-act="ln"][data-v="0"]').click();
    await teclas(app, '45');
    const antes = await ecra(app);
    await gravado(app, v => v.cur.uni === '45');
    await recarregar(app);
    expect(await ecra(app)).toEqual(antes);
    expect(antes.aAlterar).toBe(true);
    await teclas(app, '>');
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×45 222×2', 'ativa']]);
    expect(await rascunhos(app)).toEqual([]);
  });

  test('reabrir várias vezes não cria vendas, não duplica linhas e não gasta números de talão', async ({ app }) => {
    await teclas(app, '1111>2222>3');
    const antes = await ecra(app);
    await gravado(app, v => v.cur.num === '3');
    for (let i = 0; i < 4; i++) { await recarregar(app); expect(await ecra(app)).toEqual(antes); }
    expect(await rascunhos(app)).toHaveLength(1);
    expect(await vendas(app)).toEqual([]);
    await teclas(app, '<');
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1 222×2', 'ativa']]);
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual([]);
  });

  test('correção: volta com as linhas, a data, as unidades por confirmar e o motivo', async ({ app }) => {
    await criar(app, [{ linhas: [{ numero: '111', unidades: 1 }, { numero: '222', unidades: 2 }] }]);
    await corrigir(app);
    await teclas(app, '3333>');
    await app.locator('#save').click();
    await app.locator('#c-mot').fill('número trocado');
    await app.locator('#sheet [data-act="back"]').last().click();
    await app.locator('[data-act="ln"][data-v="1"]').click();
    await teclas(app, '9');
    const antes = await ecra(app);
    await gravado(app, v => v.cur.uni === '9' && v.corr.motivo === 'número trocado');
    await recarregar(app);
    expect(await ecra(app)).toEqual(antes);
    await expect(faixa(app)).toContainText('Rascunho recuperado: correção da venda 000001');
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1 222×2', 'ativa']]);
    await app.locator('#save').click();
    await expect(app.locator('#c-mot')).toHaveValue('número trocado');
    await app.locator('[data-act="corr-ok"]').click();
    await expect(app.locator('#msg')).toContainText('Correção guardada');
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1 222×9 333×3', 'ativa']]);
    expect(await rascunhos(app)).toEqual([]);
    const bd = await lerBD(app);
    expect(bd.alteracoes.filter(a => a.tipo === 'correcao').map(a => a.motivo)).toEqual(['número trocado']);
  });
});

test.describe('Rascunho de outro dia', () => {
  test('mantém a data da venda e o sorteio, e só guarda depois de confirmados', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1235>');
    await gravado(app, v => v.linhas.length === 1);
    await abrirNoDia(app, '2026-12-24');
    await expect(app.locator('#ctx')).toContainText('qua 23/12');
    await expect(app.locator('#ctx')).toContainText('Sorteio sex 25/12');
    await expect(app.locator('#ctx .warn')).toContainText('Rascunho de 23/12: confirme a data e o sorteio');
    await app.locator('#save').click();
    await expect(app.locator('#sheet')).toContainText('começada em 23/12/2026');
    await app.locator('#sheet .sh-top [data-act="close"]').click();
    await app.locator('#save').click();                       // fechar a folha não conta como confirmação
    await expect(app.locator('#sheet h2')).toContainText('Confirme a data e o sorteio');
    expect(await vendas(app)).toEqual([]);
    await app.locator('[data-act="c-ok"]').click();
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, '2026-12-23', '123×5', 'ativa']]);
    // A venda seguinte já é do dia: hoje, com o sorteio que foi confirmado hoje.
    await expect(app.locator('#ctx')).toContainText('Sorteio sex 25/12');
  });

  test('a confirmação também sobrevive a uma reabertura', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1235>');
    await gravado(app, v => v.linhas.length === 1);
    await abrirNoDia(app, '2026-12-24');
    await escolherSorteio(app, { dataVenda: '2026-12-24', ...SORTEIO });
    await gravado(app, v => v.dia === '2026-12-24');
    await recarregar(app);
    await guardar(app);
    expect((await vendas(app))[0][2]).toBe('2026-12-24');
  });

  test('passar da meia-noite com a aplicação aberta e uma venda em curso também pede confirmação', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1235>');
    await app.clock.setFixedTime(new Date('2026-12-24T09:00:00Z'));
    await app.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(app.locator('#ctx')).toContainText('qua 23/12');
    await app.locator('#save').click();
    await expect(app.locator('#sheet h2')).toContainText('Confirme a data e o sorteio');
    expect(await vendas(app)).toEqual([]);
  });
});

test.describe('Descartar', () => {
  test('uma venda em curso só se descarta depois de confirmar', async ({ app }) => {
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1111>2227');
    await gravado(app, v => v.cur.uni === '7');
    await recarregar(app);
    await faixa(app).getByRole('button', { name: 'Descartar' }).click();
    await expect(app.locator('#sheet')).toContainText('111 × 1');
    await expect(app.locator('#sheet')).toContainText('222 × 7');
    await app.getByRole('button', { name: 'Continuar a editar' }).click();
    expect((await ecra(app)).linhas).toEqual(['111×1']);
    await faixa(app).getByRole('button', { name: 'Descartar' }).click();
    await app.locator('[data-act="desc-ok"]').click();
    expect((await ecra(app)).linhas).toEqual([]);
    await expect.poll(() => rascunhos(app)).toEqual([]);
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual([]);
    expect(await vendas(app)).toEqual([]);
  });

  test('uma venda em curso não recuperada também pode ser descartada', async ({ app }) => {
    await teclas(app, '1111>');
    await app.getByRole('button', { name: 'Descartar venda em curso' }).click();
    await app.locator('[data-act="desc-ok"]').click();
    expect((await ecra(app)).linhas).toEqual([]);
  });

  test('uma correção com alterações pede confirmação; sem alterações, não pergunta', async ({ app }) => {
    await criar(app, [{}]);
    await corrigir(app);
    await faixa(app).getByRole('button').click();
    await expect(app.locator('#msg')).toContainText('A venda original não foi alterada');
    await corrigir(app);
    await teclas(app, '5');
    await faixa(app).getByRole('button').click();
    await expect(app.locator('#sheet h2')).toContainText('Descartar a correção da venda 000001?');
    await app.locator('[data-act="desc-ok"]').click();
    await expect(faixa(app)).toHaveCount(0);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '010×1', 'ativa']]);
    await expect.poll(() => rascunhos(app)).toEqual([]);
  });
});

test.describe('Duas janelas', () => {
  test.beforeEach(async ({ app }) => { await escolherSorteio(app, SORTEIO); });

  test('cada janela tem o seu rascunho, e guardar numa não toca no da outra', async ({ app, servidor }) => {
    await teclas(app, '1111>');
    const b = await novaJanela(app, servidor);
    expect((await ecra(b)).linhas).toEqual([]);
    await teclas(b, '2222>3');
    await gravado(b, v => v.cur.num === '3');
    expect(await rascunhos(app)).toHaveLength(2);
    await guardar(app);
    expect((await ecra(b)).linhas).toEqual(['222×2']);
    expect((await rascunhos(b)).map(r => r.valor.linhas[0].numero)).toEqual(['222']);
    await recarregar(b);
    expect(await ecra(b)).toMatchObject({ linhas: ['222×2'], num: '3__' });
    await teclas(b, '<');
    await guardar(b);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1', 'ativa'], ['000002', 2, HOJE, '222×2', 'ativa']]);
  });

  test('recarregar uma janela recupera o rascunho dela, e não o da outra que está aberta', async ({ app, servidor }) => {
    await teclas(app, '1111>');
    const b = await novaJanela(app, servidor);
    await teclas(b, '2222>');
    await gravado(b, v => v.linhas[0]?.numero === '222');
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual(['111×1']);
    expect((await ecra(b)).linhas).toEqual(['222×2']);
  });

  test('com vários rascunhos sem janela, mostra a lista e nenhum se perde', async ({ app, servidor }) => {
    const b = await novaJanela(app, servidor), c = await novaJanela(app, servidor);
    await teclas(b, '2222>'); await teclas(c, '3333>');
    await gravado(app, v => v.linhas[0]?.numero === '222'); await gravado(app, v => v.linhas[0]?.numero === '333');
    await b.close(); await c.close();
    await recarregar(app);
    await expect(app.locator('#sheet h2')).toContainText('Rascunhos por recuperar');
    await app.locator('#sheet .card', { hasText: '222 × 2' }).getByRole('button', { name: 'Recuperar' }).click();
    await expect(faixa(app)).toContainText('Rascunho recuperado');
    expect((await ecra(app)).linhas).toEqual(['222×2']);
    await app.getByRole('button', { name: '1 rascunho por recuperar: ver' }).click();
    await expect(app.locator('[data-act="ra-rec"]')).toHaveCount(1);
    await app.locator('[data-act="ra-rec"]').click();   // com uma edição em curso, não junta nem substitui
    await expect(app.locator('#toast')).toContainText('Já há uma edição em curso');
    expect((await ecra(app)).linhas).toEqual(['222×2']);
    expect(await rascunhos(app)).toHaveLength(2);
    await app.getByRole('button', { name: '1 rascunho por recuperar: ver' }).click();
    await app.locator('[data-act="ra-del"]').click();
    expect(await rascunhos(app)).toHaveLength(2);
    await app.locator('[data-act="ra-del-ok"]').click();
    await expect.poll(async () => (await rascunhos(app)).map(r => r.valor.linhas[0].numero)).toEqual(['222']);
  });

  test('duas janelas que abrem ao mesmo tempo não recuperam o mesmo rascunho', async ({ app, servidor }) => {
    const b = await novaJanela(app, servidor);
    await teclas(b, '2222>');
    await gravado(app, v => v.linhas.length === 1);
    await b.close();
    const [x, y] = await Promise.all([novaJanela(app, servidor), novaJanela(app, servidor)]);
    expect([(await ecra(x)).linhas, (await ecra(y)).linhas].filter(l => l.length)).toEqual([['222×2']]);
    expect(await rascunhos(app)).toHaveLength(1);
  });

  test('um rascunho aberto numa janela não pode ser assumido nem apagado por outra', async ({ app, servidor }) => {
    await teclas(app, '1111>');
    await gravado(app, v => v.linhas.length === 1);
    const id = (await rascunhos(app))[0].chave.slice('rascunho:'.length);
    const b = await novaJanela(app, servidor), c = await novaJanela(app, servidor);
    const tentar = (p, f) => p.evaluate(async ([id, f]) => !!(await (await import('/js/rascunho.js'))[f](id)), [id, f]);
    expect([await tentar(b, 'assumir'), await tentar(b, 'apagarOutro')]).toEqual([false, false]);
    expect(await rascunhos(app)).toHaveLength(1);
    await app.close();
    // O navegador liberta a reserva pouco depois de a janela fechar.
    await expect.poll(() => b.evaluate(async id => (await navigator.locks.query()).held.some(l => l.name.endsWith(id)), id)).toBe(false);
    // Livre, mas pedido por duas janelas ao mesmo tempo: só uma o recebe.
    const r = await Promise.all([tentar(b, 'assumir'), tentar(c, 'assumir')]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });

  test('duas correções da mesma venda: a segunda avisa, mostra a diferença e só grava se for confirmada', async ({ app, servidor }) => {
    await criar(app, [{}]);
    const b = await novaJanela(app, servidor);
    await corrigir(app); await corrigir(b);
    await teclas(app, '1111>'); await teclas(b, '2222>');
    await b.locator('#save').click();                         // a folha da segunda já está aberta quando a primeira grava
    await app.locator('#save').click();
    await app.locator('[data-act="corr-ok"]').click();
    await expect(app.locator('#msg')).toContainText('Correção guardada');
    await b.locator('[data-act="corr-ok"]').click();
    await expect(b.locator('#sheet h2')).toContainText('foi alterada entretanto');
    await expect(b.locator('#sheet .diff').first()).toContainText('+ 111 × 1');
    await expect(b.locator('#sheet .diff').last()).toContainText('− 111 × 1');
    expect((await vendas(app))[0][3]).toBe('010×1 111×1');
    await recarregar(b);                                      // o rascunho continua guardado
    await expect(faixa(b)).toContainText('alterada entretanto');
    await b.locator('#save').click();
    await b.getByRole('button', { name: 'Guardar mesmo assim' }).click();
    await expect(b.locator('#msg')).toContainText('Correção guardada');
    expect((await vendas(app))[0][3]).toBe('010×1 222×2');
    expect(await rascunhos(app)).toEqual([]);
  });

  test('uma correção cuja venda foi anulada noutra janela não se perde nem se guarda', async ({ app, servidor }) => {
    await criar(app, [{}]);
    const b = await novaJanela(app, servidor);
    await corrigir(b); await teclas(b, '2222>');
    await app.evaluate(async () => { const S = await import('/js/store.js'); await S.anularVenda(S.st.V[0].id, ''); });
    await expect(faixa(b)).toContainText('anulada entretanto');
    await b.locator('#save').click();
    await expect(b.locator('#sheet h2')).toContainText('Não é possível guardar esta correção');
    await expect(b.locator('[data-act="corr-ok"]')).toHaveCount(0);
    expect(await rascunhos(app)).toHaveLength(1);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '010×1', 'anulada']]);
  });
});

test.describe('«Substituir todos os dados» com uma edição em curso', () => {
  async function comCopia(app) {
    await criar(app, [{}]);
    const copia = await app.evaluate(async () => { const B = await import('/js/backup.js'); return await (await B.ficheiroJSON()).blob.text(); });
    await criar(app, [{ linhas: [{ numero: '020', unidades: 2 }] }]);
    return async () => {
      await abrirCopias(app);
      await app.locator('#imp-file').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(copia) });
      await app.locator('[data-act="imp-replace"]').click();
    };
  }
  test('é impedido nesta janela, até descartar', async ({ app }) => {
    const pedir = await comCopia(app);
    await teclas(app, '111');
    await pedir();
    await expect(app.locator('#sheet h2')).toContainText('Há uma edição em curso');
    await expect(app.locator('[data-act="imp-replace-ok"]')).toHaveCount(0);
    expect(await vendas(app)).toHaveLength(2);
    await app.getByRole('button', { name: 'Ir para o Registar' }).click();
    expect((await ecra(app)).num).toBe('111');
    await app.getByRole('button', { name: 'Descartar venda em curso' }).click();
    await app.locator('[data-act="desc-ok"]').click();
    await pedir();
    const d = app.waitForEvent('download');
    await app.locator('[data-act="imp-replace-ok"]').click();
    await d;
    await expect.poll(async () => (await vendas(app)).length).toBe(1);
  });
  test('é impedido com uma edição noutra janela, mesmo que comece depois da pergunta', async ({ app, servidor }) => {
    const pedir = await comCopia(app), b = await novaJanela(app, servidor);
    await pedir();
    await teclas(b, '2');
    await gravado(app, v => v.cur.num === '2');
    await app.locator('[data-act="imp-replace-ok"]').click();
    await expect(app.locator('#sheet')).toContainText('noutra janela aberta');
    const erro = await app.evaluate(async () => { const B = await import('/js/backup.js'); try { await B.importar(JSON.parse(await (await B.ficheiroJSON()).blob.text()), 'substituir'); } catch (e) { return e.message; } });
    expect(erro).toContain('edição em curso');
    expect(await vendas(app)).toHaveLength(2);
  });
  test('os rascunhos não entram nas cópias, e «Juntar» não lhes toca', async ({ app }) => {
    const pedir = await comCopia(app);
    await teclas(app, '1111>');
    await gravado(app, v => v.linhas.length === 1);
    expect(await app.evaluate(async () => (await (await (await import('/js/backup.js')).ficheiroJSON()).blob.text()).includes('rascunho'))).toBe(false);
    await pedir();
    await app.locator('#sheet .sh-top [data-act="close"]').click();
    await app.locator('[data-act="imp-merge"]').click();
    await expect(app.locator('#toast')).toContainText('Cópia recuperada');
    expect(await rascunhos(app)).toHaveLength(1);
  });
});

test.describe('Falhas e interrupções', () => {
  // Faz falhar um pedido ao IndexedDB, a meio da transação.
  const avariar = (p, tabela, op) => p.evaluate(([tabela, op]) => {
    const o = window.__orig = IDBObjectStore.prototype[op]; window.__op = op;
    IDBObjectStore.prototype[op] = function (...a) { if (this.name === tabela) throw new DOMException('disco cheio', 'QuotaExceededError'); return o.apply(this, a); };
  }, [tabela, op]);
  const reparar = p => p.evaluate(() => { IDBObjectStore.prototype[window.__op] = window.__orig; });

  test.beforeEach(async ({ app }) => { await escolherSorteio(app, SORTEIO); });

  for (const [tabela, op] of [['vendas', 'add'], ['alteracoes', 'add'], ['meta', 'put'], ['meta', 'delete']]) {
    test(`se a gravação da venda falhar em ${tabela}.${op}, não fica nada a meio e o rascunho mantém-se`, async ({ app }) => {
      await teclas(app, '1111>2222');
      await gravado(app, v => v.cur.uni === '2');
      await avariar(app, tabela, op);
      await app.locator('#save').click();
      await expect(app.locator('#msg')).toContainText('NÃO foi guardada');
      const bd = await lerBD(app);
      expect([bd.vendas, bd.edicoes, bd.alteracoes]).toEqual([[], [], []]);
      expect(await ecra(app)).toMatchObject({ linhas: ['111×1'], num: '222', uni: '2' });
      await reparar(app);
      await recarregar(app);
      expect(await ecra(app)).toMatchObject({ linhas: ['111×1'], num: '222', uni: '2' });
      await guardar(app);
      expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1 222×2', 'ativa']]);
      expect(await rascunhos(app)).toEqual([]);
    });
  }

  test('se a gravação da correção falhar, a venda e o rascunho mantêm-se', async ({ app }) => {
    await criar(app, [{}]);
    await corrigir(app); await teclas(app, '2222>');
    await gravado(app, v => v.linhas.length === 2);
    await avariar(app, 'meta', 'delete');
    await app.locator('#save').click();
    await app.locator('[data-act="corr-ok"]').click();
    await expect(app.locator('#msg')).toContainText('A correção NÃO foi guardada');
    await reparar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '010×1', 'ativa']]);
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual(['010×1', '222×2']);
  });

  test('se o rascunho não puder ser guardado, avisa, e deixa de avisar quando voltar a conseguir', async ({ app }) => {
    await avariar(app, 'meta', 'put');
    await teclas(app, '1');
    await expect(app.locator('#ctx .warn')).toContainText('não foi possível guardar o rascunho');
    await reparar(app);
    await teclas(app, '2');
    await expect(app.locator('#ctx .warn')).toHaveCount(0);
    await gravado(app, v => v.cur.num === '12');
  });

  test('uma escrita atrasada do rascunho não o faz reaparecer depois de guardar a venda', async ({ app }) => {
    await app.evaluate(() => { for (const k of '1111') document.querySelector(`#pad [data-k="${k}"]`).click(); document.querySelector('#pad [data-k="ok"]').click(); document.querySelector('#save').click(); });
    await expect(app.locator('#done .done')).toBeVisible();
    await app.waitForTimeout(300);
    expect(await rascunhos(app)).toEqual([]);
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual([]);
    expect(await vendas(app)).toHaveLength(1);
  });

  test('um rascunho de uma venda que afinal ficou gravada não volta a ser proposto', async ({ app }) => {
    await teclas(app, '1111>');
    await gravado(app, v => v.linhas.length === 1);
    const [r] = await rascunhos(app);
    await guardar(app);
    await app.evaluate(r => new Promise(ok => { const q = indexedDB.open('registo-vendas'); q.onsuccess = () => { const t = q.result.transaction('meta', 'readwrite'); t.objectStore('meta').put(r); t.oncomplete = () => { q.result.close(); ok(); }; }; }), r);
    await recarregar(app);
    await expect(app.locator('#msg')).toContainText('já estava guardado como venda 000001');
    expect((await ecra(app)).linhas).toEqual([]);
    await expect.poll(() => rascunhos(app)).toEqual([]);
    expect(await vendas(app)).toHaveLength(1);
  });

  test('recuperar não apaga o rascunho: mesmo sem conseguir escrever, continua guardado', async ({ app }) => {
    await teclas(app, '1111>22');
    await gravado(app, v => v.cur.num === '22');
    const antes = (await rascunhos(app)).map(r => [r.chave, r.valor.linhas, r.valor.cur]);
    await app.addInitScript(() => { IDBObjectStore.prototype.put = () => { throw new Error('disco cheio'); }; });
    await recarregar(app);
    expect(await ecra(app)).toMatchObject({ linhas: ['111×1'], num: '22_' });
    expect((await rascunhos(app)).map(r => [r.chave, r.valor.linhas, r.valor.cur])).toEqual(antes);
  });

  test('interrupção durante a recuperação: o rascunho continua guardado', async ({ app }) => {
    await teclas(app, '1111>22');
    await gravado(app, v => v.cur.num === '22');
    for (const ms of [0, 5, 15, 30, 60, 120]) { app.reload({ waitUntil: 'commit' }).catch(() => {}); await app.waitForTimeout(ms); }
    await expect(async () => { await recarregar(app); }).toPass();
    expect(await ecra(app)).toMatchObject({ linhas: ['111×1'], num: '22_' });
    expect(await rascunhos(app)).toHaveLength(1);
    expect(await vendas(app)).toEqual([]);
  });
});

test.describe('Rascunhos da versão 1.3.0', () => {
  test('o rascunho deixado pela 1.3.0 é recuperado e passa para a base de dados', async ({ app, servidor }) => {
    servidor.versao = '1.3.0';
    await app.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
    await recarregar(app);
    await escolherSorteio(app, SORTEIO);
    await teclas(app, '1111>2222>');
    servidor.versao = 'atual';
    await app.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual(['111×1', '222×2']);
    await expect(faixa(app)).toContainText('Rascunho recuperado');
    expect(await app.evaluate(() => localStorage.getItem('rv-rascunho'))).toBe(null);
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual(['111×1', '222×2']);
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, HOJE, '111×1 222×2', 'ativa']]);
  });
  // Formato exato da 1.3.0: rv-ctx sem data da venda.
  const antigo = (p, dia, chave = 'k130') => p.evaluate(([dia, chave]) => {
    localStorage.setItem('rv-ctx', JSON.stringify({ sid: 'em', ds: '2026-12-25', dia }));
    localStorage.setItem('rv-rascunho', JSON.stringify({ linhas: [{ numero: '111', unidades: 1 }], chave }));
  }, [dia, chave]);
  test('de outro dia: mantém o dia e o sorteio, e pede confirmação', async ({ app }) => {
    await antigo(app, '2026-12-22');
    await recarregar(app);
    await expect(app.locator('#ctx')).toContainText('ter 22/12');
    await app.locator('#save').click();
    await app.locator('[data-act="c-ok"]').click();
    await guardar(app);
    expect(await vendas(app)).toEqual([['000001', 1, '2026-12-22', '111×1', 'ativa']]);
  });
  test('se a venda já foi guardada, não é recuperado; se a conversão falhar, fica no sítio antigo', async ({ app }) => {
    await criar(app, [{ chave: 'k130', linhas: [{ numero: '111', unidades: 1 }] }]);
    await antigo(app, HOJE);
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual([]);
    await expect(app.locator('#msg')).toContainText('já estava guardado');
    await antigo(app, HOJE, 'outra');
    await app.addInitScript(() => { if (!sessionStorage.ok) IDBObjectStore.prototype.add = () => { throw new Error('disco cheio'); }; });
    await recarregar(app);
    await expect(app.locator('#ctx .warn')).toContainText('não foi possível guardar o rascunho');
    expect(await app.evaluate(() => !!localStorage.getItem('rv-rascunho'))).toBe(true);
    await app.evaluate(() => { sessionStorage.ok = 1; });
    await recarregar(app);
    expect((await ecra(app)).linhas).toEqual(['111×1']);
  });
});

test('«Atualizar» com unidades por confirmar: a edição continua na versão nova', async ({ app, servidor }) => {
  await escolherSorteio(app, SORTEIO);
  await app.evaluate(() => navigator.serviceWorker.ready);
  await recarregar(app);
  await teclas(app, '1111>2227');
  servidor.sw = '\n// versão seguinte';
  await app.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await app.locator('#upd button').click({ timeout: 15000 });
  await expect(faixa(app)).toContainText('Rascunho recuperado', { timeout: 15000 });
  expect(await ecra(app)).toMatchObject({ linhas: ['111×1'], num: '222', uni: '7' });
});

// Mata o navegador (SIGKILL), sem lhe dar oportunidade de gravar nada ao fechar.
test.describe('Navegador terminado à força', () => {
  async function comPerfil(servidor, fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vendas-'));
    const ligar = async () => {
      const c = await chromium.launchPersistentContext(dir, { headless: true, locale: 'pt-PT', timezoneId: 'Europe/Lisbon', viewport: { width: 390, height: 800 } });
      const p = c.pages()[0]; await abrir(p, servidor.url); return { c, p };
    };
    const matar = async ({ c }) => {
      const fim = new Promise(ok => c.once('close', ok));
      for (const l of execSync('ps -eo pid,args').toString().split('\n')) if (l.includes(dir)) try { process.kill(parseInt(l), 'SIGKILL'); } catch (_) { /* já terminou */ }
      await fim;
      for (const f of fs.readdirSync(dir)) if (f.startsWith('Singleton')) fs.rmSync(path.join(dir, f), { force: true });
    };
    try { await fn(ligar, matar); } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
  }
  test.skip(process.platform === 'win32', 'usa SIGKILL e ps');

  test('durante a escrita, com duas janelas: ambos os rascunhos voltam', async ({ servidor }) => {
    test.setTimeout(90000);
    await comPerfil(servidor, async (ligar, matar) => {
      let s = await ligar();
      const b = await s.c.newPage(); await abrir(b, servidor.url);
      await teclas(s.p, '1111>1'); await teclas(b, '2222>2');
      await b.waitForTimeout(50);
      await matar(s);
      s = await ligar();
      await expect(s.p.locator('#sheet h2')).toContainText('Rascunhos por recuperar');
      await expect(s.p.locator('#sheet')).toContainText('111 × 1'); await expect(s.p.locator('#sheet')).toContainText('222 × 2');
      expect(await vendas(s.p)).toEqual([]);
      await s.c.close();
    });
  });

  // Mantém a transação aberta depois do último passo (apagar o rascunho) e termina o navegador antes de ela se concluir.
  for (const tipo of ['venda', 'correção']) test(`a meio da transação da ${tipo}: nada fica gravado e o rascunho volta`, async ({ servidor }) => {
    test.setTimeout(60000);
    await comPerfil(servidor, async (ligar, matar) => {
      let s = await ligar();
      await escolherSorteio(s.p, { dataSorteio: '2030-01-01' });
      if (tipo === 'correção') { await criar(s.p, [{}]); await corrigir(s.p); }
      const antes = await vendas(s.p);
      await teclas(s.p, '1111>');
      await gravado(s.p, v => v.linhas.some(l => l.numero === '111'));
      await s.p.evaluate(() => {
        const apagar = IDBObjectStore.prototype.delete;
        IDBObjectStore.prototype.delete = function (k) {
          const r = apagar.call(this, k), manter = () => { window.presa = true; this.get('x').onsuccess = manter; };
          if (String(k).startsWith('rascunho:')) manter();
          return r;
        };
      });
      await s.p.locator('#save').click();
      if (tipo === 'correção') await s.p.locator('[data-act="corr-ok"]').click();
      await s.p.waitForFunction(() => window.presa);
      await s.p.waitForTimeout(200);
      await matar(s);
      s = await ligar();
      expect(await vendas(s.p)).toEqual(antes);
      expect((await ecra(s.p)).linhas).toContain('111×1');
      await expect(faixa(s.p)).toContainText('Rascunho recuperado');
      await s.c.close();
    });
  });

  test('durante a gravação da venda: fica a venda ou o rascunho, nunca nenhum nem os dois', async ({ servidor }) => {
    test.setTimeout(120000);
    const vistos = [];
    for (const ms of [0, 5, 20]) await comPerfil(servidor, async (ligar, matar) => {
      let s = await ligar();
      await escolherSorteio(s.p, { dataSorteio: '2030-01-01' });
      await teclas(s.p, '1111>');
      await gravado(s.p, v => v.linhas.length === 1);
      await s.p.evaluate(() => { setTimeout(() => document.querySelector('#save').click(), 0); });
      if (ms) await new Promise(ok => setTimeout(ok, ms));
      await matar(s);
      s = await ligar();
      const v = (await vendas(s.p)).length, l = (await ecra(s.p)).linhas.length;
      vistos.push(v ? 'venda' : 'rascunho');
      expect(v + l, `aos ${ms} ms: ${v} vendas, ${l} linhas`).toBe(1);
      await s.c.close();
    });
    test.info().annotations.push({ type: 'resultado', description: vistos.join(', ') });
  });
});
