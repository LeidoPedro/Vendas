// Rascunhos do ecrã Registar: a venda ou a correção em curso, incluindo o que ainda não foi confirmado.
// Cada janela tem o seu, num registo próprio da tabela «meta» (chave «rascunho:…»). Um rascunho nunca é uma venda:
// não tem código nem talão e não entra nas cópias de segurança. Uma reserva (Web Locks), que o navegador liberta quando a
// janela fecha ou falha, indica que rascunhos estão a ser usados por uma janela aberta.
import * as db from './db.js';
import { uid } from './util.js';

const PREFIXO = 'rascunho:';
export const chaveDe = id => PREFIXO + id;
export const intervalo = () => IDBKeyRange.bound(PREFIXO, PREFIXO + '\uffff');
const reservas = new Map();
let meu = '', ultimo = null, pendente, fila = Promise.resolve(), falhou = false, onEstado = () => {};
export const minhaChave = () => chaveDe(meu);
export function aoMudarEstado(fn) { onEstado = fn; }

function reservar(id) {
  if (!navigator.locks) return Promise.resolve(true); // sem reservas, a chave única da venda continua a impedir duplicados
  return new Promise(res => navigator.locks.request('rv-' + chaveDe(id), { ifAvailable: true }, l => {
    if (!l) { res(false); return; }
    return new Promise(soltar => { reservas.set(id, soltar); res(true); });
  }).catch(() => res(false)));
}
function soltar(id) { const f = reservas.get(id); reservas.delete(id); if (f) f(); }
async function emUso() { return new Set(navigator.locks ? (await navigator.locks.query()).held.map(l => l.name) : []); }

export async function iniciar() { meu = uid(); await reservar(meu); }
const todos = async () => (await db.run(['meta'], 'readonly', s => db.req(s.meta.getAll(intervalo())))).map(m => ({ id: m.chave.slice(PREFIXO.length), valor: m.valor }));

// Rascunhos de outras janelas: { livres, abertos }. Ao abrir a aplicação, espera um instante se só houver rascunhos
// reservados: a janela que os tinha pode ter acabado de falhar e a reserva ainda não ter sido libertada.
export async function outros(esperar) {
  const ver = async () => {
    const t = (await todos()).filter(r => r.id !== meu), u = await emUso(), usado = r => u.has('rv-' + chaveDe(r.id));
    return { livres: t.filter(r => !usado(r)).sort((a, b) => (b.valor.em || 0) - (a.valor.em || 0)), abertos: t.filter(usado) };
  };
  const r = await ver();
  if (!esperar || r.livres.length || !r.abertos.length) return r;
  await new Promise(ok => setTimeout(ok, 600));
  return ver();
}
const ler = async id => (await db.run(['meta'], 'readonly', s => db.req(s.meta.get(chaveDe(id)))))?.valor;

// Passa a usar um rascunho existente nesta janela. Só lê: se for interrompido, o rascunho continua guardado.
export async function assumir(id) {
  if (!(await reservar(id))) return null;
  const v = await ler(id);
  if (!v) { soltar(id); return null; }
  soltar(meu); meu = id; ultimo = null;
  return v;
}
export async function apagarOutro(id) {
  if (!(await reservar(id))) return false;
  try { await db.run(['meta'], 'readwrite', s => db.req(s.meta.delete(chaveDe(id)))); } finally { soltar(id); }
  return true;
}
// Guarda um rascunho vindo de uma versão anterior, sem o associar ainda a esta janela. Nunca escreve por cima de outro:
// se já houver um com este id, só acrescenta um novo quando as linhas forem diferentes.
export const importar = (id, valor) => db.run(['meta'], 'readwrite', async s => {
  const ja = await db.req(s.meta.get(chaveDe(id)));
  if (ja && JSON.stringify(ja.valor.linhas) === JSON.stringify(valor.linhas)) return;
  await db.req(s.meta.add({ chave: chaveDe(ja ? id + '-' + uid() : id), valor }));
});

// Grava o estado atual (null apaga). As gravações são feitas uma de cada vez, sempre com o estado mais recente.
export function gravar(valor) {
  const j = valor ? JSON.stringify(valor) : '';
  if (j === ultimo) return;
  ultimo = j; pendente = { chave: minhaChave(), j };
  fila = fila.then(async () => {
    const p = pendente; if (!p) return;
    pendente = null;
    try {
      await db.run(['meta'], 'readwrite', s => db.req(p.j ? s.meta.put({ chave: p.chave, valor: { ...JSON.parse(p.j), em: Date.now() } }) : s.meta.delete(p.chave)));
      if (falhou) { falhou = false; onEstado(false); }
    } catch (e) { if (ultimo === p.j) ultimo = null; if (!falhou) { falhou = true; onEstado(true); } }
  });
}
// Espera pelas gravações em curso. Devolve false se a última tiver falhado.
export async function esvaziar() { await fila; return !falhou; }
// A venda foi gravada e o rascunho removido na mesma transação: não há nada para apagar.
export function removido() { ultimo = ''; }
