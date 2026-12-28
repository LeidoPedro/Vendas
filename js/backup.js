// Cópias de segurança (JSON completo), recuperação e exportação CSV.
import * as db from './db.js';
import { st, reload, setMeta, so, ed, tot, normalizarTaloes } from './store.js';
import { intervalo } from './rascunho.js';
import { iso, pad, dmy, dt, validNum, validUni, validDate, uid } from './util.js';

export const FORMATO = 'registo-vendas-backup';
export const VERSAO = 1;
const stamp = () => { const d = new Date(); return `${iso(d)}-${pad(d.getHours())}${pad(d.getMinutes())}`; };

// Lê tudo numa só transação de leitura, para a cópia ser coerente.
export async function construir() {
  const data = await db.run(db.STORES, 'readonly', async s => {
    const o = {};
    for (const n of db.STORES) o[n] = await db.req(s[n].getAll());
    return o;
  });
  const meta = Object.fromEntries(data.meta.filter(m => m.chave === 'contador').map(m => [m.chave, m.valor]));
  return {
    formato: FORMATO, versao: VERSAO, exportadoEm: new Date().toISOString(),
    contagens: { sorteios: data.sorteios.length, edicoes: data.edicoes.length, vendas: data.vendas.length, alteracoes: data.alteracoes.length },
    dados: { sorteios: data.sorteios, edicoes: data.edicoes, vendas: data.vendas, alteracoes: data.alteracoes, meta }
  };
}
export async function ficheiroJSON() {
  const b = await construir();
  const nome = `registo-vendas-copia-${stamp()}.json`;
  return { nome, blob: new Blob([JSON.stringify(b)], { type: 'application/json' }), backup: b };
}
export async function marcarCopia(backup) {
  await setMeta('ultimaCopia', { em: Date.now(), vendas: backup.contagens.vendas });
}

// Entrega um ficheiro ao utilizador: transferência normal do navegador.
export function transferir(nome, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function podePartilhar(nome, blob) {
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File([blob], nome, { type: blob.type })] })); } catch (_) { return false; }
}
export async function partilhar(nome, blob, titulo) {
  await navigator.share({ files: [new File([blob], nome, { type: blob.type })], title: titulo });
}

/* ---------- validação de uma cópia ---------- */
export function validar(obj) {
  const er = [];
  const fail = m => { if (er.length < 6) er.push(m); };
  if (!obj || typeof obj !== 'object') return { ok: false, erros: ['O ficheiro não é uma cópia de segurança válida.'] };
  if (obj.formato !== FORMATO) return { ok: false, erros: ['Este ficheiro não é uma cópia de segurança desta aplicação.'] };
  if (typeof obj.versao !== 'number' || obj.versao > VERSAO) return { ok: false, erros: ['Esta cópia foi criada por uma versão mais recente da aplicação. Atualize a aplicação primeiro.'] };
  const d = obj.dados || {};
  for (const k of ['sorteios', 'edicoes', 'vendas', 'alteracoes']) if (!Array.isArray(d[k])) return { ok: false, erros: [`A cópia está incompleta (falta: ${k}).`] };
  const ids = new Set();
  const uniq = (id, o) => { if (typeof id !== 'string' || !id) { fail(`Registo sem identificador em ${o}.`); return; } if (ids.has(o + id)) fail(`Identificador repetido em ${o}.`); ids.add(o + id); };
  const sIds = new Set(), eIds = new Set(), vIds = new Set(), cods = new Set();
  for (const s of d.sorteios) { uniq(s.id, 'sorteios'); sIds.add(s.id); if (typeof s.nome !== 'string' || !s.nome.trim()) fail('Há um sorteio sem nome.'); }
  for (const e of d.edicoes) {
    uniq(e.id, 'edicoes'); eIds.add(e.id);
    if (e.ultimoTalao !== undefined && !(Number.isSafeInteger(e.ultimoTalao) && e.ultimoTalao >= 0)) fail('Há um sorteio com um número de talão inválido.');
    if (!sIds.has(e.sorteioId)) fail(`A edição ${e.designacao ?? e.id} refere um sorteio que não existe.`);
    if (typeof e.designacao !== 'string' || !e.designacao.trim()) fail('Há uma edição sem designação.');
    if (!validDate(e.dataSorteio)) fail(`A edição ${e.designacao} tem uma data inválida.`);
  }
  let min = '', max = '', ativas = 0, unid = 0;
  for (const v of d.vendas) {
    uniq(v.id, 'vendas'); vIds.add(v.id);
    if (typeof v.codigo !== 'string' || !/^\d{6,}$/.test(v.codigo)) fail('Há uma venda com código inválido.');
    else if (cods.has(v.codigo)) fail(`O código de venda ${v.codigo} está repetido.`); else cods.add(v.codigo);
    if (!validDate(v.dataVenda)) fail(`A venda ${v.codigo} tem uma data inválida.`);
    if (!eIds.has(v.edicaoId)) fail(`A venda ${v.codigo} refere uma edição que não existe.`);
    if (!['ativa', 'anulada'].includes(v.estado)) fail(`A venda ${v.codigo} tem um estado inválido.`);
    if (v.talao !== undefined && !(Number.isSafeInteger(v.talao) && v.talao > 0)) fail(`A venda ${v.codigo} tem um número de talão inválido.`);
    if (typeof v.registadoEm !== 'number') fail(`A venda ${v.codigo} não tem data de registo.`);
    if (!Array.isArray(v.linhas) || !v.linhas.length) fail(`A venda ${v.codigo} não tem números.`);
    else {
      const ns = new Set();
      for (const l of v.linhas) {
        if (!validNum(l.numero) || !validUni(l.unidades)) { fail(`A venda ${v.codigo} tem um número ou quantidade inválidos.`); break; }
        if (ns.has(l.numero)) fail(`A venda ${v.codigo} tem o número ${l.numero} repetido.`); ns.add(l.numero);
      }
    }
    if (validDate(v.dataVenda)) { if (!min || v.dataVenda < min) min = v.dataVenda; if (!max || v.dataVenda > max) max = v.dataVenda; }
    if (v.estado === 'ativa' && Array.isArray(v.linhas)) { ativas++; unid += v.linhas.reduce((a, l) => a + (Number(l.unidades) || 0), 0); }
  }
  for (const a of d.alteracoes) { uniq(a.id, 'alteracoes'); if (!vIds.has(a.vendaId)) fail('Há alterações de uma venda que não existe na cópia.'); }
  return {
    ok: !er.length, erros: er, dados: d,
    resumo: { exportadoEm: obj.exportadoEm, sorteios: d.sorteios.length, edicoes: d.edicoes.length, vendas: d.vendas.length, ativas, unidades: unid, alteracoes: d.alteracoes.length, de: min, ate: max }
  };
}

/* ---------- recuperação ---------- */
// modo 'juntar': acrescenta o que falta; quando o mesmo registo existe nos dois lados, fica a versão mais recente.
// modo 'substituir': apaga os dados atuais e grava os da cópia (a interface faz antes uma cópia de segurança automática).
export async function importar(d, modo) {
  const r = { novos: 0, atualizados: 0, iguais: 0, recodificadas: 0, renomeados: 0, renumerados: 0 };
  const newer = (inc, loc) => (inc.versao || 1) > (loc.versao || 1) || ((inc.versao || 1) === (loc.versao || 1) && (inc.alteradoEm || 0) > (loc.alteradoEm || 0));
  await db.run(db.STORES, 'readwrite', async s => {
    if (modo === 'substituir') {
      if (await db.req(s.meta.count(intervalo()))) throw new Error('Há uma edição em curso no Registar. Guarde-a ou descarte-a antes de substituir os dados.');
      for (const n of ['sorteios', 'edicoes', 'vendas', 'alteracoes']) await db.req(s[n].clear());
      await db.req(s.meta.delete('contador'));
    }
    // sorteios
    const locS = await db.req(s.sorteios.getAll());
    for (const x of d.sorteios) {
      const loc = locS.find(y => y.id === x.id);
      if (loc) {
        if (newer(x, loc)) { await db.req(s.sorteios.put({ ...x, predefinido: loc.predefinido })); r.atualizados++; } else r.iguais++;
      } else {
        const inc = { ...x };
        if (locS.some(y => y.nome.toLocaleLowerCase('pt') === inc.nome.toLocaleLowerCase('pt'))) { inc.nome = inc.nome + ' (importado)'; r.renomeados++; }
        await db.req(s.sorteios.add(inc)); locS.push(inc); r.novos++;
      }
    }
    // edições
    for (const x of d.edicoes) {
      const loc = await db.req(s.edicoes.get(x.id));
      // O último número de talão dado nunca diminui: fica sempre o maior dos dois lados.
      const ult = Math.max(x.ultimoTalao || 0, (loc && loc.ultimoTalao) || 0);
      if (!loc) { await db.req(s.edicoes.add(x)); r.novos++; }
      else if (newer(x, loc)) { await db.req(s.edicoes.put(ult ? { ...x, ultimoTalao: ult } : x)); r.atualizados++; }
      else { if (ult > (loc.ultimoTalao || 0)) await db.req(s.edicoes.put({ ...loc, ultimoTalao: ult })); r.iguais++; }
    }
    // vendas
    const mc = await db.req(s.meta.get('contador'));
    let cont = mc ? mc.valor : 0;
    for (const x of d.vendas) cont = Math.max(cont, parseInt(x.codigo, 10) || 0);
    const extraAlt = [];
    for (const x of d.vendas) {
      const loc = await db.req(s.vendas.get(x.id));
      if (loc) {
        // A venda que já existe neste telemóvel mantém o seu número de talão (o que já foi impresso).
        if (newer(x, loc)) { const nv = { ...x, codigo: loc.codigo, chave: loc.chave ?? x.chave }; const t = loc.talao ?? x.talao; if (t !== undefined) nv.talao = t; else delete nv.talao; await db.req(s.vendas.put(nv)); r.atualizados++; } else r.iguais++;
        continue;
      }
      const inc = { ...x };
      if (inc.chave && await db.req(s.vendas.index('chave').getKey(inc.chave))) delete inc.chave;
      if (await db.req(s.vendas.index('codigo').getKey(inc.codigo))) {
        const antigo = inc.codigo;
        do { cont++; inc.codigo = String(cont).padStart(6, '0'); } while (await db.req(s.vendas.index('codigo').getKey(inc.codigo)));
        extraAlt.push({ id: uid(), vendaId: inc.id, tipo: 'codigo', em: Date.now(), motivo: `O código ${antigo} já existia neste telemóvel; a venda passou a ${inc.codigo} na recuperação da cópia.`, antes: null, depois: null });
        r.recodificadas++;
      }
      await db.req(s.vendas.add(inc)); r.novos++;
    }
    // alterações (só se acrescentam; nunca se reescrevem)
    for (const x of d.alteracoes) {
      if (!(await db.req(s.alteracoes.get(x.id)))) { await db.req(s.alteracoes.add(x)); r.novos++; } else r.iguais++;
    }
    for (const a of extraAlt) await db.req(s.alteracoes.add(a));
    await db.req(s.meta.put({ chave: 'contador', valor: cont }));
    // Números de talão: dá número às vendas que não o têm (cópias antigas) e resolve números repetidos no mesmo sorteio.
    r.renumerados = (await normalizarTaloes(s)).renumerados;
  });
  await reload();
  return r;
}

export async function lerFicheiro(file) {
  if (file.size > 100 * 1024 * 1024) throw new Error('O ficheiro é demasiado grande para ser uma cópia desta aplicação.');
  const txt = await file.text();
  let obj;
  try { obj = JSON.parse(txt); } catch (_) { throw new Error('O ficheiro não está no formato JSON (pode estar danificado ou não ser uma cópia de segurança).'); }
  return validar(obj);
}

/* ---------- CSV ---------- */
const q = v => { const s = String(v ?? ''); return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function csv() {
  const head = ['Venda', 'Data da venda', 'Registada em', 'Sorteio', 'Data do sorteio', 'N.º do talão', 'Número', 'Unidades', 'Total da venda', 'Estado', 'Versão'];
  const rows = [head];
  const vs = st.V.slice().sort((a, b) => a.dataVenda.localeCompare(b.dataVenda) || a.registadoEm - b.registadoEm);
  for (const v of vs) {
    const e = ed(v.edicaoId), s = e && so(e.sorteioId);
    for (const l of v.linhas) rows.push([v.codigo, dmy(v.dataVenda), dt(v.registadoEm), s ? s.nome : '', e ? dmy(e.dataSorteio) : '', v.talao ?? '', l.numero, l.unidades, tot(v), v.estado === 'ativa' ? 'Ativa' : 'Anulada', v.versao || 1]);
  }
  const body = rows.map(r => r.map(q).join(';')).join('\r\n') + '\r\n';
  return { nome: `registo-vendas-${stamp()}.csv`, blob: new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }) };
}
