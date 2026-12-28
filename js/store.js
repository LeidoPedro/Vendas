// Estado em memória (cópia fiel do IndexedDB) e todas as operações que alteram dados.
// Regra: primeiro grava-se na base de dados (numa transação); só depois se atualiza a memória.
import * as db from './db.js';
import { uid, validNum, validUni, validDate, dmy } from './util.js';

export const st = { S: [], E: [], V: [], A: [], meta: {} };
export const PREDEF = [['tb', 'Totobola'], ['em', 'Euromilhões'], ['lc', 'Lotaria Clássica'], ['lp', 'Lotaria Popular']];
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('registo-vendas') : null;
let onExternal = () => {};
export function onExternalChange(fn) { onExternal = fn; }
if (bc) bc.onmessage = async () => { await reload(); onExternal(); };
const changed = () => { try { bc && bc.postMessage('changed'); } catch (_) {} };

export async function load() {
  await db.open();
  await reload();
  if (!st.S.some(s => s.predefinido)) {
    const now = Date.now();
    const ps = PREDEF.map(([id, nome], i) => ({ id, nome, observacoes: '', predefinido: true, ativo: true, ordem: i, criadoEm: now, alteradoEm: now }));
    await db.run(['sorteios'], 'readwrite', async s => {
      for (const p of ps) if (!(await db.req(s.sorteios.get(p.id)))) await db.req(s.sorteios.add(p));
    });
    await reload();
  }
  const t = await db.run(['edicoes', 'vendas', 'alteracoes'], 'readwrite', s => normalizarTaloes(s));
  if (t.alterados) await reload();
}
export async function reload() {
  const [S, E, V, A, M] = await Promise.all(db.STORES.map(db.getAll));
  st.S = S; st.E = E; st.V = V; st.A = A;
  st.meta = Object.fromEntries(M.map(m => [m.chave, m.valor]));
}

/* ---------- consultas ---------- */
export const ed = id => st.E.find(e => e.id === id);
export const so = id => st.S.find(s => s.id === id);
export const tot = v => v.linhas.reduce((a, l) => a + l.unidades, 0);
export const act = () => st.V.filter(v => v.estado === 'ativa');
export const sid = v => { const e = ed(v.edicaoId); return e ? e.sorteioId : ''; };
// Um sorteio identifica-se pelo tipo e pela data. Na base de dados, cada par tipo + data corresponde a um registo da
// tabela «edicoes» (nome interno, mantido por compatibilidade com as versões 1.0 e 1.1 e com as cópias de segurança).
// A venda aponta para esse registo (edicaoId); o registo nunca é alterado depois de criado.
export const dsV = v => ed(v.edicaoId)?.dataSorteio ?? '';
export const kE = e => e ? e.sorteioId + '|' + e.dataSorteio : '';
export const kV = v => kE(ed(v.edicaoId));
export const labK = k => { if (!k) return '—'; const [s, d] = k.split('|'); return (so(s)?.nome ?? '?') + ' · ' + dmy(d); };
export const lab = e => e ? labK(kE(e)) : '—';
// Pares tipo + data que têm vendas (ativas ou anuladas), do mais recente para o mais antigo.
export function chavesSorteio(sorteioId) {
  const m = new Set();
  for (const v of st.V) { const k = kV(v); if (k && (!sorteioId || k.startsWith(sorteioId + '|'))) m.add(k); }
  return [...m].sort((a, b) => b.split('|')[1].localeCompare(a.split('|')[1]) || a.localeCompare(b));
}
// Sugestões de data do sorteio: datas já usadas com este tipo, iguais ou posteriores à data da venda (nunca escolhidas sozinhas).
export function sugestoesData(sorteioId, dataVenda) {
  return [...new Set(st.E.filter(e => e.sorteioId === sorteioId && e.dataSorteio >= dataVenda).map(e => e.dataSorteio))].sort().slice(0, 3);
}
export const sortS = arr => arr.slice().sort((a, b) => (a.predefinido === b.predefinido ? 0 : a.predefinido ? -1 : 1) || (a.ordem ?? 99) - (b.ordem ?? 99) || a.nome.localeCompare(b.nome, 'pt'));
export const allS = () => sortS(st.S);
export const actS = () => sortS(st.S.filter(s => s.ativo));
const norm = s => String(s ?? '').trim().replace(/\s+/g, ' ');
const same = (a, b) => a.toLocaleLowerCase('pt') === b.toLocaleLowerCase('pt');
const snap = v => ({ dataVenda: v.dataVenda, edicaoId: v.edicaoId, linhas: v.linhas.map(l => ({ ...l })), estado: v.estado });
const cod = n => String(n).padStart(6, '0');

// Junta números repetidos e valida as linhas de uma venda.
export function cleanLinhas(linhas) {
  const m = new Map();
  for (const l of linhas || []) {
    const n = String(l.numero), u = Number(l.unidades);
    if (!validNum(n)) throw new Error(`Número inválido: ${n}. Use 001 a 999.`);
    if (!validUni(u)) throw new Error(`Unidades inválidas no número ${n}.`);
    m.set(n, (m.get(n) || 0) + u);
  }
  if (!m.size) throw new Error('A venda não tem números.');
  return [...m].map(([numero, unidades]) => ({ numero, unidades }));
}
const mesmasLinhas = (a, b) => a.length === b.length && a.every(x => b.some(y => y.numero === x.numero && y.unidades === x.unidades));
function checkVenda(dataVenda, sorteioId, dataSorteio) {
  if (!validDate(dataVenda)) throw new Error('Data da venda inválida.');
  if (!so(sorteioId)) throw new Error('Escolha o tipo de sorteio.');
  if (!validDate(dataSorteio)) throw new Error('Escolha a data do sorteio.');
}
// Procura (ou cria) o registo do sorteio tipo + data, dentro da transação de quem o chama.
// Se houver mais do que um (dados antigos com edições na mesma data), usa o mais antigo.
async function registoSorteio(s, sorteioId, dataSorteio, now, novos) {
  const ex = (await db.req(s.edicoes.index('sorteioId').getAll(sorteioId))).filter(e => e.dataSorteio === dataSorteio)
    .sort((a, b) => (a.criadoEm || 0) - (b.criadoEm || 0));
  if (ex.length) return ex[0];
  const [y, m, d] = dataSorteio.split('-');
  const e = { id: uid(), sorteioId, designacao: `${d}-${m}-${y}`, dataSorteio, fechada: false, criadoEm: now, alteradoEm: now };
  await db.req(s.edicoes.add(e)); novos.push(e);
  return e;
}

/* ---------- número do talão ---------- */
// Cada venda tem um número de talão (1, 2, 3…) único dentro do seu sorteio (tipo + data), mesmo que existam vários
// registos internos antigos com o mesmo tipo e data. É dado ao guardar a venda, na mesma transação, e nunca é
// reutilizado: o registo do sorteio guarda o último número dado (ultimoTalao) e conta-se também o maior número já usado.
const okTalao = x => Number.isSafeInteger(x) && x > 0;
async function registosDoSorteio(s, sorteioId, dataSorteio) {
  return (await db.req(s.edicoes.index('sorteioId').getAll(sorteioId))).filter(e => e.dataSorteio === dataSorteio);
}
async function proximoTalao(s, sorteioId, dataSorteio) {
  const regs = await registosDoSorteio(s, sorteioId, dataSorteio);
  let max = 0;
  for (const e of regs) {
    if (okTalao(e.ultimoTalao)) max = Math.max(max, e.ultimoTalao);
    for (const v of await db.req(s.vendas.index('edicaoId').getAll(e.id))) if (okTalao(v.talao)) max = Math.max(max, v.talao);
  }
  const n = max + 1, regsAtualizados = [];
  for (const e of regs) { const ne = { ...e, ultimoTalao: n }; await db.req(s.edicoes.put(ne)); regsAtualizados.push(ne); }
  return { n, regsAtualizados };
}
// Dá número às vendas que não o têm (por ordem de registo) e resolve números repetidos no mesmo sorteio
// (possíveis só ao juntar cópias de segurança): a venda registada primeiro mantém o número; a outra recebe o
// próximo número livre e a mudança fica no registo de alterações. Corre dentro da transação de quem a chama.
export async function normalizarTaloes(s) {
  const E = await db.req(s.edicoes.getAll()), V = await db.req(s.vendas.getAll());
  const porId = new Map(E.map(e => [e.id, e])), grupos = new Map(), k = e => e.sorteioId + '|' + e.dataSorteio;
  for (const e of E) { if (!grupos.has(k(e))) grupos.set(k(e), { regs: [], vendas: [] }); grupos.get(k(e)).regs.push(e); }
  for (const v of V) { const e = porId.get(v.edicaoId); if (e) grupos.get(k(e)).vendas.push(v); }
  const now = Date.now(), r = { numerados: 0, renumerados: 0, alterados: 0 };
  for (const g of grupos.values()) {
    let max = Math.max(0, ...g.regs.map(e => okTalao(e.ultimoTalao) ? e.ultimoTalao : 0));
    const usados = new Set(), semNumero = [];
    for (const v of g.vendas.slice().sort((a, b) => a.registadoEm - b.registadoEm || String(a.codigo).localeCompare(String(b.codigo)))) {
      if (okTalao(v.talao) && !usados.has(v.talao)) { usados.add(v.talao); max = Math.max(max, v.talao); } else semNumero.push(v);
    }
    for (const v of semNumero) {
      const antigo = v.talao; v.talao = ++max;
      await db.req(s.vendas.put(v)); r.alterados++;
      if (okTalao(antigo)) {
        r.renumerados++;
        await db.req(s.alteracoes.add({ id: uid(), vendaId: v.id, tipo: 'talao', em: now, motivo: `O talão n.º ${antigo} já existia neste sorteio; a venda passou a ter o talão n.º ${v.talao}.`, antes: null, depois: null }));
      } else r.numerados++;
    }
    for (const e of g.regs) if ((e.ultimoTalao || 0) < max) { e.ultimoTalao = max; await db.req(s.edicoes.put(e)); r.alterados++; }
  }
  return r;
}

/* ---------- vendas ---------- */
// O mesmo conteúdo: data, sorteio (registo e) e linhas, por qualquer ordem.
export const mesmaVenda = (v, e, x) => v.dataVenda === x.dataVenda && kE(e) === x.sorteioId + '|' + x.dataSorteio && mesmasLinhas(v.linhas, x.linhas);
// rascunho: chave do rascunho desta venda, removido na mesma transação (ou ficam gravadas as duas coisas, ou nenhuma).
export async function criarVenda({ dataVenda, sorteioId, dataSorteio, linhas, chave, rascunho }) {
  checkVenda(dataVenda, sorteioId, dataSorteio);
  const L = cleanLinhas(linhas);
  const now = Date.now(), novos = [];
  let regsAtualizados = [];
  const res = await db.run(['vendas', 'alteracoes', 'meta', 'edicoes'], 'readwrite', async s => {
    // Proteção contra duplicação: a mesma chave de rascunho nunca cria duas vendas.
    if (chave) {
      const ex = await db.req(s.vendas.index('chave').get(chave));
      if (ex) {
        // Outra janela com o mesmo rascunho já o guardou: só é a mesma venda se o conteúdo for igual.
        const e = await db.req(s.edicoes.get(ex.edicaoId));
        if (ex.estado === 'ativa' && mesmaVenda(ex, e, { dataVenda, sorteioId, dataSorteio, linhas: L })) {
          if (rascunho) await db.req(s.meta.delete(rascunho));
          return { venda: ex, repetida: true };
        }
        throw Object.assign(new Error('Esta venda já foi guardada noutra janela, com outro conteúdo.'), { vendaExistente: ex });
      }
    }
    const m = await db.req(s.meta.get('contador'));
    let n = (m ? m.valor : 0) + 1;
    while (await db.req(s.vendas.index('codigo').getKey(cod(n)))) n++;
    const edicaoId = (await registoSorteio(s, sorteioId, dataSorteio, now, novos)).id;
    const t = await proximoTalao(s, sorteioId, dataSorteio); regsAtualizados = t.regsAtualizados;
    const venda = { id: uid(), codigo: cod(n), talao: t.n, dataVenda, edicaoId, linhas: L, estado: 'ativa', registadoEm: now, alteradoEm: now, versao: 1 };
    if (chave) venda.chave = chave;
    await db.req(s.vendas.add(venda));
    const alt = { id: uid(), vendaId: venda.id, tipo: 'criacao', em: now, motivo: '', antes: null, depois: snap(venda) };
    await db.req(s.alteracoes.add(alt));
    await db.req(s.meta.put({ chave: 'contador', valor: n }));
    if (rascunho) await db.req(s.meta.delete(rascunho));
    return { venda, alt, n };
  });
  if (!res.repetida) {
    st.E.push(...novos);
    for (const e of regsAtualizados) { const i = st.E.findIndex(x => x.id === e.id); if (i >= 0) st.E[i] = e; else st.E.push(e); }
    st.V.push(res.venda); st.A.push(res.alt); st.meta.contador = res.n; changed();
  }
  return res.venda;
}

async function mudarVenda(id, fn, tipo, motivo, rascunho) {
  const now = Date.now(), novos = [];
  const res = await db.run(['vendas', 'alteracoes', 'edicoes', 'meta'], 'readwrite', async s => {
    const cur = await db.req(s.vendas.get(id));
    if (!cur) throw new Error('Venda não encontrada.');
    const nv = await fn(structuredClone(cur), s, now, novos);
    nv.versao = (cur.versao || 1) + 1; nv.alteradoEm = now;
    await db.req(s.vendas.put(nv));
    const alt = { id: uid(), vendaId: id, tipo, em: now, motivo: norm(motivo), antes: snap(cur), depois: snap(nv) };
    await db.req(s.alteracoes.add(alt));
    if (rascunho) await db.req(s.meta.delete(rascunho));
    return { nv, alt };
  });
  const i = st.V.findIndex(v => v.id === id);
  if (i >= 0) st.V[i] = res.nv; else st.V.push(res.nv);
  st.E.push(...novos); st.A.push(res.alt); changed();
  return res.nv;
}
export const MSG_SORTEIO = 'Não é possível mudar o sorteio de uma venda registada. Anule esta venda e registe uma nova no sorteio correto.';
// versaoBase: versão da venda que o utilizador viu. Se já não for a atual, nada é gravado.
export function corrigirVenda(id, { dataVenda, sorteioId, dataSorteio, linhas }, motivo, { rascunho, versaoBase } = {}) {
  checkVenda(dataVenda, sorteioId, dataSorteio);
  const L = cleanLinhas(linhas);
  return mudarVenda(id, async (v, s, now, novos) => {
    if (v.estado !== 'ativa') throw new Error('Só é possível corrigir vendas ativas. Reative a venda primeiro.');
    if (versaoBase && (v.versao || 1) !== versaoBase) throw Object.assign(new Error('Esta venda foi alterada entretanto. Reveja a correção antes de guardar.'), { vendaMudou: true });
    const antes = JSON.stringify([v.dataVenda, v.edicaoId, v.linhas]);
    // O sorteio (tipo + data) de uma venda registada não muda: o número do talão pertence a esse sorteio.
    const atual = await db.req(s.edicoes.get(v.edicaoId));
    if (!atual || atual.sorteioId !== sorteioId || atual.dataSorteio !== dataSorteio) throw new Error(MSG_SORTEIO);
    v.dataVenda = dataVenda; v.linhas = L;
    if (antes === JSON.stringify([v.dataVenda, v.edicaoId, v.linhas])) throw new Error('Não há alterações para guardar.');
    return v;
  }, 'correcao', motivo, rascunho);
}
export const anularVenda = (id, motivo) => mudarVenda(id, v => { if (v.estado === 'anulada') throw new Error('A venda já está anulada.'); v.estado = 'anulada'; return v; }, 'anulacao', motivo);
export const reativarVenda = (id, motivo) => mudarVenda(id, v => { if (v.estado === 'ativa') throw new Error('A venda já está ativa.'); v.estado = 'ativa'; return v; }, 'reativacao', motivo);

/* ---------- sorteios ---------- */
function nomeLivre(nome, exceto) {
  const n = norm(nome);
  if (!n) throw new Error('Indique o nome do sorteio.');
  if (n.length > 40) throw new Error('O nome pode ter no máximo 40 caracteres.');
  const dup = st.S.find(x => x.id !== exceto && same(x.nome, n));
  if (dup) throw new Error(`Já existe o sorteio ${dup.nome}${dup.ativo ? '' : ' (desativado: pode reativá-lo em Mais)'}.`);
  return n;
}
async function putSorteio(s) {
  await db.run(['sorteios'], 'readwrite', st2 => db.req(st2.sorteios.put(s)));
  const i = st.S.findIndex(x => x.id === s.id);
  if (i >= 0) st.S[i] = s; else st.S.push(s);
  changed(); return s;
}
export function criarSorteio(nome, observacoes) {
  const now = Date.now();
  return putSorteio({ id: uid(), nome: nomeLivre(nome), observacoes: norm(observacoes).slice(0, 200), predefinido: false, ativo: true, criadoEm: now, alteradoEm: now });
}
export function alterarSorteio(id, nome, observacoes) {
  const s = so(id); if (!s || s.predefinido) throw new Error('Este sorteio não pode ser alterado.');
  return putSorteio({ ...s, nome: nomeLivre(nome, id), observacoes: norm(observacoes).slice(0, 200), alteradoEm: Date.now() });
}
export function ativarSorteio(id, ativo) {
  const s = so(id); if (!s || s.predefinido) throw new Error('Os sorteios predefinidos não podem ser desativados.');
  return putSorteio({ ...s, ativo, alteradoEm: Date.now() });
}
export async function eliminarSorteio(id) {
  const s = so(id); if (!s || s.predefinido) throw new Error('Este sorteio não pode ser eliminado.');
  // Só se elimina um tipo sem vendas. Registos de datas sem vendas (possíveis em dados da versão 1.1) são apagados com ele.
  const vazios = [];
  await db.run(['sorteios', 'edicoes', 'vendas'], 'readwrite', async t => {
    for (const e of await db.req(t.edicoes.index('sorteioId').getAll(id))) {
      if (await db.req(t.vendas.index('edicaoId').count(e.id))) throw new Error('Este sorteio já tem vendas registadas: só pode ser desativado.');
      vazios.push(e.id);
    }
    for (const eid of vazios) await db.req(t.edicoes.delete(eid));
    await db.req(t.sorteios.delete(id));
  });
  st.E = st.E.filter(e => !vazios.includes(e.id));
  st.S = st.S.filter(x => x.id !== id); changed();
}

/* ---------- meta ---------- */
export async function setMeta(chave, valor) {
  await db.run(['meta'], 'readwrite', t => db.req(t.meta.put({ chave, valor })));
  st.meta[chave] = valor; changed();
}
