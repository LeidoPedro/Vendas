// Estado em memória (cópia fiel do IndexedDB) e todas as operações que alteram dados.
// Regra: primeiro grava-se na base de dados (numa transação); só depois se atualiza a memória.
import * as db from './db.js';
import { uid, validNum, validUni, validDate } from './util.js';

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
export const lab = e => e ? (so(e.sorteioId)?.nome ?? '?') + ' · ' + e.designacao : '—';
export const sortS = arr => arr.slice().sort((a, b) => (a.predefinido === b.predefinido ? 0 : a.predefinido ? -1 : 1) || (a.ordem ?? 99) - (b.ordem ?? 99) || a.nome.localeCompare(b.nome, 'pt'));
export const allS = () => sortS(st.S);
export const actS = () => sortS(st.S.filter(s => s.ativo));
export function defEd(sorteioId, data) {
  const o = st.E.filter(e => e.sorteioId === sorteioId && !e.fechada).sort((a, b) => a.dataSorteio.localeCompare(b.dataSorteio));
  return o.find(e => e.dataSorteio >= data) || o[o.length - 1] || null;
}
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
function checkVenda(dataVenda, edicaoId) {
  if (!validDate(dataVenda)) throw new Error('Data da venda inválida.');
  if (!ed(edicaoId)) throw new Error('Escolha uma edição válida.');
}

/* ---------- vendas ---------- */
export async function criarVenda({ dataVenda, edicaoId, linhas, chave }) {
  checkVenda(dataVenda, edicaoId);
  const L = cleanLinhas(linhas);
  const now = Date.now();
  const res = await db.run(['vendas', 'alteracoes', 'meta'], 'readwrite', async s => {
    // Proteção contra duplicação: a mesma chave de rascunho nunca cria duas vendas.
    if (chave) {
      const ex = await db.req(s.vendas.index('chave').get(chave));
      if (ex) return { venda: ex, repetida: true };
    }
    const m = await db.req(s.meta.get('contador'));
    let n = (m ? m.valor : 0) + 1;
    while (await db.req(s.vendas.index('codigo').getKey(cod(n)))) n++;
    const venda = { id: uid(), codigo: cod(n), dataVenda, edicaoId, linhas: L, estado: 'ativa', registadoEm: now, alteradoEm: now, versao: 1 };
    if (chave) venda.chave = chave;
    await db.req(s.vendas.add(venda));
    const alt = { id: uid(), vendaId: venda.id, tipo: 'criacao', em: now, motivo: '', antes: null, depois: snap(venda) };
    await db.req(s.alteracoes.add(alt));
    await db.req(s.meta.put({ chave: 'contador', valor: n }));
    return { venda, alt, n };
  });
  if (!res.repetida) { st.V.push(res.venda); st.A.push(res.alt); st.meta.contador = res.n; changed(); }
  return res.venda;
}

async function mudarVenda(id, fn, tipo, motivo) {
  const now = Date.now();
  const res = await db.run(['vendas', 'alteracoes'], 'readwrite', async s => {
    const cur = await db.req(s.vendas.get(id));
    if (!cur) throw new Error('Venda não encontrada.');
    const nv = fn(structuredClone(cur));
    nv.versao = (cur.versao || 1) + 1; nv.alteradoEm = now;
    await db.req(s.vendas.put(nv));
    const alt = { id: uid(), vendaId: id, tipo, em: now, motivo: norm(motivo), antes: snap(cur), depois: snap(nv) };
    await db.req(s.alteracoes.add(alt));
    return { nv, alt };
  });
  const i = st.V.findIndex(v => v.id === id);
  if (i >= 0) st.V[i] = res.nv; else st.V.push(res.nv);
  st.A.push(res.alt); changed();
  return res.nv;
}
export function corrigirVenda(id, { dataVenda, edicaoId, linhas }, motivo) {
  checkVenda(dataVenda, edicaoId);
  const L = cleanLinhas(linhas);
  return mudarVenda(id, v => {
    if (v.estado !== 'ativa') throw new Error('Só é possível corrigir vendas ativas. Reative a venda primeiro.');
    const antes = JSON.stringify([v.dataVenda, v.edicaoId, v.linhas]);
    v.dataVenda = dataVenda; v.edicaoId = edicaoId; v.linhas = L;
    if (antes === JSON.stringify([v.dataVenda, v.edicaoId, v.linhas])) throw new Error('Não há alterações para guardar.');
    return v;
  }, 'correcao', motivo);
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
  await db.run(['sorteios', 'edicoes'], 'readwrite', async t => {
    const n = await db.req(t.edicoes.index('sorteioId').count(id));
    if (n) throw new Error('Este sorteio já tem edições: só pode ser desativado.');
    await db.req(t.sorteios.delete(id));
  });
  st.S = st.S.filter(x => x.id !== id); changed();
}

/* ---------- edições ---------- */
async function putEdicao(e) {
  await db.run(['edicoes'], 'readwrite', t => db.req(t.edicoes.put(e)));
  const i = st.E.findIndex(x => x.id === e.id);
  if (i >= 0) st.E[i] = e; else st.E.push(e);
  changed(); return e;
}
export function criarEdicao(sorteioId, designacao, dataSorteio) {
  const d = norm(designacao);
  if (!so(sorteioId)) throw new Error('Escolha o sorteio.');
  if (!d) throw new Error('Indique a designação da edição.');
  if (d.length > 30) throw new Error('A designação pode ter no máximo 30 caracteres.');
  if (!validDate(dataSorteio)) throw new Error('Indique a data do sorteio.');
  if (st.E.some(e => e.sorteioId === sorteioId && same(e.designacao, d))) throw new Error(`Já existe a edição ${d} deste sorteio.`);
  const now = Date.now();
  return putEdicao({ id: uid(), sorteioId, designacao: d, dataSorteio, fechada: false, criadoEm: now, alteradoEm: now });
}
export function fecharEdicao(id, fechada) {
  const e = ed(id); if (!e) throw new Error('Edição não encontrada.');
  return putEdicao({ ...e, fechada, alteradoEm: Date.now() });
}

/* ---------- meta ---------- */
export async function setMeta(chave, valor) {
  await db.run(['meta'], 'readwrite', t => db.req(t.meta.put({ chave, valor })));
  st.meta[chave] = valor; changed();
}
