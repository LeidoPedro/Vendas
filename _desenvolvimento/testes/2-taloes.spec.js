const { test, expect, abrir, recarregar, escolherSorteio, teclas, guardar, lerBD, vendas, criar } = require('./apoio/base');

const taloes = async page => (await vendas(page)).map(v => v[1]);

test.describe('Numeração dos talões', () => {
  test('cada sorteio (tipo e data) tem a sua sequência, a começar em 1', async ({ app }) => {
    const r = await criar(app, [{}, {}, { dataSorteio: '2026-12-29' }, { sorteioId: 'tb' }, {}, { sorteioId: 'tb' }]);
    expect(r.map(v => v.talao)).toEqual([1, 2, 1, 1, 3, 2]);
  });

  test('o número de uma venda anulada não volta a ser usado', async ({ app }) => {
    const [, b] = await criar(app, [{}, {}]);
    await app.evaluate(async id => { await (await import('/js/store.js')).anularVenda(id, ''); }, b.id);
    await recarregar(app);
    const [c] = await criar(app, [{}]);
    expect(c.talao).toBe(3);
    expect(await taloes(app)).toEqual([1, 2, 3]);
  });

  test('corrigir, anular e reativar não mudam o número', async ({ app }) => {
    const [, b] = await criar(app, [{}, {}]);
    const n = await app.evaluate(async id => {
      const S = await import('/js/store.js'), out = [];
      out.push((await S.corrigirVenda(id, { dataVenda: '2026-12-22', sorteioId: 'em', dataSorteio: '2026-12-25', linhas: [{ numero: '500', unidades: 9 }] }, '')).talao);
      out.push((await S.anularVenda(id, '')).talao, (await S.reativarVenda(id, '')).talao);
      return out;
    }, b.id);
    expect(n).toEqual([2, 2, 2]);
  });

  test('o último número dado sobrevive mesmo que o registo da venda desapareça', async ({ app }) => {
    // Base necessária para uma futura eliminação definitiva. Aqui a venda é apagada diretamente na base de dados.
    const [, b] = await criar(app, [{}, {}]);
    await app.evaluate(async id => { const db = await import('/js/db.js'); await db.run(['vendas'], 'readwrite', s => db.req(s.vendas.delete(id))); }, b.id);
    await recarregar(app);
    expect((await criar(app, [{}]))[0].talao).toBe(3);
  });

  test('duas janelas a gravar ao mesmo tempo nunca repetem talão nem código', async ({ app, servidor }) => {
    const outra = await app.context().newPage();
    await abrir(outra, servidor.url);
    await Promise.all([criar(app, Array(10).fill({})), criar(outra, Array(10).fill({}))]);
    const v = await vendas(app);
    expect(v.map(x => x[1]).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(v.map(x => x[0])).size).toBe(20);
  });

  test('ao juntar uma cópia com números repetidos, só a venda mais recente é renumerada, e fica registado', async ({ app }) => {
    const r = await app.evaluate(async () => {
      const S = await import('/js/store.js'), B = await import('/js/backup.js');
      await S.criarVenda({ dataVenda: '2026-12-23', sorteioId: 'em', dataSorteio: '2026-12-25', linhas: [{ numero: '010', unidades: 1 }] });
      const c = structuredClone((await B.construir()).dados);
      // A mesma situação noutro telemóvel: outra venda, registada depois, também com o talão 1.
      const v = c.vendas[0]; v.id = 'outra'; v.codigo = '000500'; v.registadoEm += 60000; delete v.chave; c.alteracoes = [];
      c.edicoes[0].id = 'outro-registo'; v.edicaoId = 'outro-registo';
      return B.importar(c, 'juntar');
    });
    expect(r.renumerados).toBe(1);
    const bd = await lerBD(app);
    expect(bd.vendas.map(v => [v.codigo, v.talao]).sort()).toEqual([['000001', 1], ['000500', 2]]);
    expect(bd.alteracoes.find(a => a.tipo === 'talao')).toMatchObject({ vendaId: 'outra' });
    expect((await criar(app, [{}]))[0].talao).toBe(3);
  });
});

test.describe('Conteúdo do talão', () => {
  const talao = (page, v) => page.evaluate(async v => {
    const S = await import('/js/store.js'), TL = await import('/js/talao.js');
    const x = await S.criarVenda({ dataVenda: '2026-12-23', dataSorteio: '2026-12-25', ...v });
    return { linhas: TL.linhasTalao(x).map(l => l.t), bytes: TL.escpos(x), url: TL.urlRawBT(TL.escpos(x)), html: TL.talaoHtml(x) };
  }, v);

  test('linhas, alinhamento e valores a 0,50 € por unidade', async ({ app }) => {
    const { linhas } = await talao(app, { sorteioId: 'lc', linhas: [{ numero: '010', unidades: 3 }, { numero: '999', unidades: 123456 }] });
    const hora = linhas.splice(8, 1)[0];
    expect(hora).toMatch(/^12:0\d$/);
    expect(linhas).toEqual([
      'Lotaria Clássica', 'TALÃO N.º 1', '', 'DATA DO SORTEIO', '25-12-2026', '', 'DATA DE REGISTO', '23-12-2026', '',
      '--------------------------------',
      'N.º        UNIDADE         VALOR',
      '010              3        1,50 €',
      '999        123 456   61 728,00 €',
      '--------------------------------',
      'NÚMEROS:                       2',
      'UNIDADES:                123 459',
      'MONTANTE:            61 729,50 €',
      '--------------------------------'
    ]);
    for (const l of linhas) expect(l.length).toBeLessThanOrEqual(32);
  });

  test('a sequência inicial ESC/POS é a validada na RPP02N', async ({ app }) => {
    const { bytes } = await talao(app, { sorteioId: 'em', linhas: [{ numero: '001', unidades: 1 }] });
    expect(bytes.slice(0, 18)).toEqual([0x1b, 0x40, 0x1c, 0x2e, 0x1b, 0x74, 19, 0x1b, 0x21, 0, 0x1d, 0x21, 0, 0x1b, 0x32, 0x1b, 0x61, 0]);
    // Depois do ESC t 19 não pode haver outro «FS .», que repõe a tabela CP437 nesta impressora.
    expect(bytes.slice(4).some((b, i, a) => b === 0x1c && a[i + 1] === 0x2e)).toBe(false);
    expect(bytes.slice(-3)).toEqual([0x1b, 0x64, 4]);
  });

  test('os caracteres portugueses e o € saem na tabela CP858', async ({ app }) => {
    const r = await app.evaluate(async () => { const { cp858 } = await import('/js/talao.js'); return { a: cp858('áàâãçéêíóôõúü'), A: cp858('ÁÀÂÃÇÉÊÍÓÔÕÚÜ'), s: cp858('€ªº Az9'), dec: cp858('a\u0301'), fora: cp858('漢') }; });
    expect(r).toEqual({
      a: [0xa0, 0x85, 0x83, 0xc6, 0x87, 0x82, 0x88, 0xa1, 0xa2, 0x93, 0xe4, 0xa3, 0x81],
      A: [0xb5, 0xb7, 0xb6, 0xc7, 0x80, 0x90, 0xd2, 0xd6, 0xe0, 0xe2, 0xe5, 0xe9, 0x9a],
      s: [0xd5, 0xa6, 0xa7, 0x20, 0x41, 0x7a, 0x39], dec: [0xa0], fora: [0x3f]
    });
  });

  test('o endereço entregue ao RawBT contém exatamente os bytes do talão', async ({ app }) => {
    const { bytes, url } = await talao(app, { sorteioId: 'em', linhas: [{ numero: '001', unidades: 1 }] });
    const m = /^intent:base64,([A-Za-z0-9+/=]+)#Intent;scheme=rawbt;package=ru\.a402d\.rawbtprinter;end;$/.exec(url);
    expect(m).not.toBeNull();
    expect([...Buffer.from(m[1], 'base64')]).toEqual(bytes);
  });

  test('uma reimpressão noutro dia mantém a data e a hora do registo', async ({ app }) => {
    const [v] = await criar(app, [{}]);
    const ler = () => app.evaluate(async id => { const S = await import('/js/store.js'), TL = await import('/js/talao.js'); return TL.escpos(S.st.V.find(x => x.id === id)); }, v.id);
    const antes = await ler();
    await app.clock.setSystemTime(new Date('2027-02-01T18:30:00Z'));
    expect(await ler()).toEqual(antes);
  });

  test('uma venda anulada não imprime talão', async ({ app }) => {
    const [v] = await criar(app, [{}]);
    const r = await app.evaluate(async id => { const S = await import('/js/store.js'), TL = await import('/js/talao.js'); const x = await S.anularVenda(id, ''); try { TL.escpos(x); return 'imprime'; } catch (e) { return e.message; } }, v.id);
    expect(r).toContain('não imprimem talão');
  });
});

test.describe('Botão Imprimir', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' });
  test('fica bloqueado durante 5 segundos, para não repetir talões', async ({ app }) => {
    await escolherSorteio(app, { dataSorteio: '2026-12-25' });
    await teclas(app, '1231>');
    await guardar(app);
    await app.locator('#done [data-act="talao"]').click();
    const b = app.locator('[data-act="rawbt"]');
    await expect(app.locator('#sheet .tl')).toContainText('TALÃO N.º 1');
    await b.click();
    await expect(b).toBeDisabled();
    await app.clock.runFor(5100);
    await expect(b).toBeEnabled();
  });
});
