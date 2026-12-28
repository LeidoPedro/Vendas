// Interface: ecrãs, folhas (sheets) e eventos. Mantém os fluxos aprovados no protótipo.
import { $, esc, pad, iso, pd, add, today as T, daysBetween, MO, dm, dmy, wdS, longD, dt, tm, nf, pl, uid, validNum, validDate, fmtInt, fmtEur } from './util.js';
import * as S from './store.js';
import * as B from './backup.js';
import * as TL from './talao.js';
import * as RA from './rascunho.js';
const st = S.st, ed = S.ed, so = S.so, tot = S.tot, lab = S.lab;
export const APP = { versao: '1.3.1', installPrompt: null };

const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} }
};
const sumU = vs => vs.reduce((s, v) => s + tot(v), 0);
const inS = (v, sid) => !sid || S.sid(v) === sid;
const sOpt = sel => S.allS().map(s => `<option value="${s.id}"${sel === s.id ? ' selected' : ''}>${esc(s.nome)}${s.ativo ? '' : ' (desativado)'}</option>`).join('');
const ALLN = Array.from({ length: 999 }, (_, i) => String(i + 1).padStart(3, '0'));
const TIPO = { criacao: 'Registada', correcao: 'Corrigida', anulacao: 'Anulada', reativacao: 'Reativada', codigo: 'Código alterado', talao: 'Número do talão alterado' };
function range(p, a, b) {
  const t = T();
  if (p === 'hoje') return [t, t];
  if (p === 'ontem') { const y = add(t, -1); return [y, y]; }
  if (p === '7d') return [add(t, -6), t];
  if (p === '30d') return [add(t, -29), t];
  if (p === 'mes') return [t.slice(0, 8) + '01', t];
  if (p === 'mesant') { const f = add(t.slice(0, 8) + '01', -1); return [f.slice(0, 8) + '01', f]; }
  if (p === 'ano') return [t.slice(0, 5) + '01-01', t];
  if (p === 'tudo') return [st.V.reduce((m, v) => v.dataVenda < m ? v.dataVenda : m, t), t];
  a = a || t; b = b || t;
  return a <= b ? [a, b] : [b, a];
}
const PL = { hoje: 'Hoje', ontem: 'Ontem', '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias', mes: 'Este mês', mesant: 'Mês anterior', ano: 'Este ano', tudo: 'Tudo', pers: 'Intervalo' };

/* ======================= REGISTAR ======================= */
let ctx, cur, lines = [], saving = false, busy = false, last = null, flash = -1, msg = { t: '', c: '' }, errF = '', tmp, draftKey = uid(), corr = null, lastDay = T();
let diaCtx = T(), inativoOk = '', recup = 0, porRecuperar = [], rascFalhou = false;
let rawbtLock = false;
const HINT = 'Escreva o número (001 a 999)';
const setMsg = (t, c = '') => { msg = { t, c }; };
const newCur = () => { cur = { num: '', uni: '', f: 'num', edit: -1 }; };
// Contexto do registo: data da venda, tipo de sorteio (sid) e data do sorteio (ds).
// A data do sorteio é sempre escolhida pelo utilizador: nunca é preenchida automaticamente.
function validCtx(c) {
  const t = T(), s = c && so(c.sid);
  const sid = s && s.ativo ? s.id : S.actS()[0].id;
  const ds = c && sid === c.sid && validDate(c.ds) ? c.ds : '';
  return { data: c && validDate(c.data) ? c.data : t, sid, ds };
}
// Num dia novo, a data do sorteio volta a ter de ser escolhida (nunca é preenchida automaticamente). A data da venda
// mantém-se, exceto se era a do próprio dia: nesse caso passa para a de hoje.
const doDia = (c, dia) => validCtx(!c || dia === T() ? c : { ...c, ds: '', data: c.data === dia ? '' : c.data });
// Há alguma coisa escrita que ainda não está gravada numa venda?
const temConteudo = () => !!(corr || lines.length || cur.num || cur.uni);
// diaCtx: dia em que a data da venda e o sorteio foram escolhidos ou confirmados. Com uma venda em curso, a data e o
// sorteio nunca mudam sozinhos: se forem de outro dia, têm de ser confirmados antes de guardar.
const porConfirmar = () => !corr && temConteudo() && diaCtx !== T();
function ajustarDia() { if (!temConteudo() && diaCtx !== T()) { ctx = doDia(ctx, diaCtx); diaCtx = T(); } }
// Depois de mudarem os tipos de sorteio (aqui ou noutra janela).
function ajustarCtx() {
  if (corr) return;
  const s = so(ctx.sid);
  if (!temConteudo() || !s) { if (!s) diaCtx = temConteudo() ? '' : T(); ctx = validCtx(ctx); } else if (!s.ativo && ctx.sid !== inativoOk) diaCtx = '';
}
function saveDraft() {
  if (saving) return;
  if (!temConteudo()) recup = 0;
  if (!corr) LS.set('rv-ctx', { data: ctx.data, sid: ctx.sid, ds: ctx.ds, dia: diaCtx });
  RA.gravar(temConteudo() ? { v: 1, linhas: lines, cur: { num: cur.num, uni: cur.uni, f: cur.f, alterar: cur.edit >= 0 }, ctx, dia: diaCtx, chave: draftKey, corr } : null);
}
// Um rascunho das versões até à 1.3.0 (localStorage) passa para a base de dados; só depois é apagado do sítio antigo.
async function importarAntigo() {
  const d = LS.get('rv-rascunho');
  if (!d) return;
  if (Array.isArray(d.linhas) && d.linhas.length) {
    const c = LS.get('rv-ctx') || {}, chave = typeof d.chave === 'string' && d.chave ? d.chave : uid();
    await RA.importar('antigo-' + chave, { v: 1, linhas: d.linhas, cur: {}, ctx: { data: c.data || c.dia, sid: c.sid, ds: c.ds }, dia: c.dia || '', chave, corr: null });
  }
  LS.del('rv-rascunho');
}
async function loadDraft() {
  const c = LS.get('rv-ctx');
  ctx = doDia(c, c && c.dia); newCur(); setMsg(HINT);
  if (ctx.data !== T()) setMsg(`A data da venda continua a ser ${dm(ctx.data)}.`, 'e');
  RA.aoMudarEstado(f => { rascFalhou = f; if (route === 'registar') drawReg(); });
  try {
    await RA.iniciar();
    await importarAntigo();
    porRecuperar = (await RA.outros(true)).livres;
    if (porRecuperar.length === 1) await recuperar(porRecuperar[0].id);
  } catch (e) { console.error(e); rascFalhou = true; }
}
// Repõe um rascunho nesta janela, que tem de estar vazia. Nunca grava uma venda nem dá números.
async function recuperar(id) {
  if (temConteudo()) { toast('Já há uma edição em curso nesta janela. Guarde-a ou descarte-a primeiro.'); return false; }
  const v = await RA.assumir(id);
  porRecuperar = (await RA.outros()).livres;
  if (!v) { toast('Este rascunho já não está disponível: foi aberto, guardado ou descartado noutra janela.'); return false; }
  const x = v.cur || {}, c = v.ctx || {}, s = so(c.sid);
  const L = (Array.isArray(v.linhas) ? v.linhas : []).filter(l => l && validNum(l.numero) && Number.isSafeInteger(l.unidades) && l.unidades > 0).map(l => ({ numero: l.numero, unidades: l.unidades }));
  const ex = !v.corr && st.V.find(y => y.chave && y.chave === v.chave);
  if (ex && ex.estado === 'ativa' && !x.num && S.mesmaVenda(ex, ed(ex.edicaoId), { dataVenda: c.data, sorteioId: c.sid, dataSorteio: c.ds, linhas: L })) {
    RA.gravar(null); setMsg(`O rascunho encontrado já estava guardado como venda ${ex.codigo}.`, 'k'); return false;
  }
  const antes = ctx;
  corr = v.corr || null; lines = L; draftKey = v.chave || uid(); last = null; recup = v.em || Date.now(); newCur();
  if (/^\d{1,3}$/.test(x.num) && /^\d*$/.test(x.uni) && Number.isSafeInteger(+x.uni)) {
    cur = { num: x.num, uni: x.uni, f: x.f === 'uni' ? 'uni' : 'num', edit: x.alterar ? lines.findIndex(l => l.numero === x.num) : -1 };
  }
  // A data e o sorteio voltam como estavam. O que já não for válido fica por escolher, e é sempre preciso confirmar.
  ctx = { data: validDate(c.data) ? c.data : T(), sid: s ? s.id : antes.sid, ds: s && validDate(c.ds) ? c.ds : '' };
  diaCtx = s && validDate(c.data) && (s.ativo || v.corr) ? v.dia || '' : '';
  setMsg(corr ? `A correção da venda ${corr.base.codigo} foi recuperada.` : porConfirmar() ? 'Rascunho de outro dia: confirme a data e o sorteio antes de guardar.' : 'A venda que estava em curso foi recuperada.', porConfirmar() ? 'e' : 'k');
  if (cur.edit >= 0 && cur.uni) setMsg(`Unidades do ${cur.num} por confirmar.`, 'e');
  return true;
}
// Limpa o ecrã depois de guardar ou descartar.
function limpar() {
  if (corr) { ctx = doDia(corr.prev, corr.prevDia); diaCtx = T(); corr = null; }
  lines = []; newCur(); draftKey = uid(); recup = 0; inativoOk = '';
  if (diaCtx !== T()) { ctx = doDia(ctx, diaCtx); diaCtx = T(); }
}
// Uma correção sem nada alterado pode ser cancelada sem perguntar.
const haPerda = () => !corr ? temConteudo() : !!(cur.num || (corr.motivo || '').trim() || ctx.data !== corr.base.dataVenda || JSON.stringify(lines) !== JSON.stringify(corr.base.linhas));
function descartar() {
  const c = corr; limpar(); closeAll();
  setMsg(c ? 'Correção descartada. A venda original não foi alterada.' : 'Rascunho descartado.'); drawReg();
}
const listaL = x => x.map(l => `${l.numero} × ${l.unidades}`).join(', ') || '—';
function conteudoHtml(r) {
  const c = r.ctx || {}, x = r.cur || {};
  return `<div class="lbl">${r.corr ? `Correção da venda ${esc(r.corr.base.codigo)}: ` : ''}${esc(c.ds ? S.labK(c.sid + '|' + c.ds) : so(c.sid)?.nome ?? 'sem sorteio')}, venda de ${validDate(c.data) ? dmy(c.data) : '—'}</div>
  <div class="edbox"><b>${esc(listaL(r.linhas || []))}</b>${x.num ? `<br>Por confirmar: ${esc(x.num)} × ${esc(x.uni || '…')}` : ''}</div>`;
}
const atual = () => ({ linhas: lines, cur, ctx, corr });
function descSheet() {
  return `<h2>${corr ? `Descartar a correção da venda ${esc(corr.base.codigo)}?` : 'Descartar a venda em curso?'}</h2>
  ${conteudoHtml(atual())}
  <p class="sub">${corr ? 'As alterações por guardar perdem-se. A venda original não é alterada.' : 'Esta venda ainda não foi guardada. Se a descartar, não é possível recuperá-la.'}</p>
  <div class="row2"><button class="btn" data-act="close">Continuar a editar</button><button class="btn a" data-act="desc-ok">Descartar</button></div>`;
}
function rascSheet() {
  return `<h2>Rascunhos por recuperar</h2><p class="sub">Edições que ficaram a meio noutras janelas. Nenhuma foi guardada como venda.</p>
  ${porRecuperar.map(r => `<div class="card">${conteudoHtml(r.valor)}<p class="sub">Última alteração: ${r.valor.em ? dt(r.valor.em) : '—'}</p><div class="row2"><button class="btn" data-act="ra-del" data-v="${esc(r.id)}">Descartar</button><button class="btn p" data-act="ra-rec" data-v="${esc(r.id)}">Recuperar</button></div></div>`).join('') || '<p class="sub">Não há rascunhos por recuperar.</p>'}`;
}
function rascDelSheet(id) {
  const r = porRecuperar.find(x => x.id === id);
  return `<h2>Descartar este rascunho?</h2>${r ? conteudoHtml(r.valor) : ''}<p class="sub">Não é possível recuperá-lo depois.</p>
  <div class="row2"><button class="btn" data-act="back">Voltar</button><button class="btn a" data-act="ra-del-ok" data-v="${esc(id)}">Descartar</button></div>`;
}
// «Substituir todos os dados» só é possível sem edições em curso, nesta ou noutras janelas.
async function edicoesEmCurso() {
  const o = await RA.outros(); porRecuperar = o.livres;
  return { aqui: temConteudo(), abertos: o.abertos.length, livres: o.livres.length };
}
function bloqueioSheet(b) {
  return `<h2>Há uma edição em curso</h2><p>Para não a perder, guarde-a ou descarte-a antes de substituir os dados.</p>
  ${b.aqui ? conteudoHtml(atual()) + '<button class="btn p w" data-act="go" data-v="registar">Ir para o Registar</button>' : ''}
  ${b.abertos ? `<p class="sub">${b.abertos === 1 ? 'Há uma edição' : `Há ${b.abertos} edições`} em curso noutra janela aberta. Termine-a nessa janela.</p>` : ''}
  ${b.livres ? '<button class="btn w" data-act="ra-ver">Ver rascunhos por recuperar</button>' : ''}`;
}
function key(k) {
  if (saving) return;
  if (/^\d$/.test(k)) {
    last = null;
    if (cur.f === 'num') {
      if (cur.num.length >= 3) cur.num = '';
      cur.num += k; cur.uni = ''; // as unidades já escritas eram do número anterior
      if (cur.num.length === 3) toUni(); else setMsg(HINT);
    } else {
      if (cur.uni === '' && k === '0') { setMsg('As unidades começam em 1.', 'e'); errF = 'uni'; }
      else if (Number.isSafeInteger(+(cur.uni + k))) { cur.uni += k; setMsg(cur.edit >= 0 ? 'Toque em Atualizar.' : corr ? 'Toque em Adicionar.' : 'Toque em Adicionar, ou diretamente em Guardar venda.'); }
    }
  } else if (k === 'del') {
    if (cur.f === 'uni') {
      if (cur.uni) cur.uni = cur.uni.slice(0, -1);
      else if (cur.edit >= 0) { newCur(); setMsg('Alteração cancelada.'); }
      else { cur.f = 'num'; cur.num = cur.num.slice(0, -1); setMsg(HINT); }
    } else { cur.num = cur.num.slice(0, -1); cur.uni = ''; setMsg(HINT); }
  } else if (k === 'ok') {
    if (cur.f === 'num') {
      if (!cur.num) { setMsg(lines.length ? (corr ? 'Escreva outro número ou toque em Guardar correção.' : 'Escreva outro número ou toque em Guardar venda.') : HINT); errF = 'num'; }
      else { cur.num = cur.num.padStart(3, '0'); toUni(); }
    } else if (!cur.uni) { setMsg('Indique as unidades.', 'e'); errF = 'uni'; }
    else addLine();
  }
  drawReg();
}
function toUni() {
  if (cur.num === '000') { setMsg('000 não é válido. Use 001 a 999.', 'e'); errF = 'num'; cur.num = ''; return; }
  cur.f = 'uni';
  const i = lines.findIndex(l => l.numero === cur.num);
  if (i >= 0) setMsg(`${cur.num} já está nesta venda (${lines[i].unidades} unid.). As unidades vão ser somadas.`, 'k');
  else setMsg('Agora as unidades.');
}
function addLine() {
  const n = cur.num, u = +cur.uni;
  if (cur.edit >= 0) { lines[cur.edit].unidades = u; flash = cur.edit; setMsg(`${n} passou a ${u} unid.`, 'k'); }
  else {
    const i = lines.findIndex(l => l.numero === n);
    if (i >= 0) { const o = lines[i].unidades; lines[i].unidades = o + u; flash = i; setMsg(`${n}: ${o} + ${u} = ${o + u} unid. (somadas na mesma linha)`, 'k'); }
    else { lines.push({ numero: n, unidades: u }); flash = lines.length - 1; setMsg(`${n} × ${u} adicionado. Próximo número?`, 'k'); }
  }
  newCur();
}
// Repõe uma linha removida, só se a venda em curso ainda for a mesma. A linha em alteração continua a ser a mesma.
function desfazer(lista, i, l) {
  if (lines !== lista || saving) return;
  const j = lines.findIndex(x => x.numero === l.numero), p = Math.min(i, lines.length);
  if (j >= 0) lines[j].unidades += l.unidades;
  else { lines.splice(p, 0, l); if (cur.edit >= p) cur.edit++; }
  setMsg(`${l.numero} reposto.`, 'k'); drawReg();
}
// Antes de mudar de linha ou de campo: se houver uma introdução por concluir, avisa em vez de a descartar.
function emCurso() {
  if (cur.edit >= 0 ? !cur.uni : !cur.num) return false;
  setMsg(cur.edit >= 0 ? `Unidades do ${cur.num} por confirmar: toque em Atualizar ou cancele.` : 'Primeiro adicione ou apague o número que está a escrever.', 'e');
  errF = cur.f; return true;
}
function preview() {
  const L = lines.map(l => ({ ...l }));
  if (cur.edit >= 0) { if (cur.uni) L[cur.edit].unidades = +cur.uni; }
  else if (cur.num.length === 3 && cur.uni) { const i = L.findIndex(l => l.numero === cur.num); if (i >= 0) L[i].unidades += +cur.uni; else L.push({ numero: cur.num, unidades: +cur.uni }); }
  return L;
}
async function save() {
  if (saving) return;
  if (porConfirmar()) { setMsg('Confirme a data da venda e o sorteio antes de guardar.', 'e'); drawReg(); tmp = { ...ctx }; openSheet(ctxSheet); return; }
  if (!ctx.ds) { setMsg('Escolha a data do sorteio antes de guardar (toque no cabeçalho).', 'e'); drawReg(); return; }
  if (cur.edit < 0 && cur.num && !cur.uni) { setMsg('Complete as unidades ou apague o número em curso.', 'e'); errF = cur.f === 'num' ? 'num' : 'uni'; drawReg(); return; }
  const L = preview();
  if (!L.length) { setMsg('Adicione pelo menos um número.', 'e'); errF = 'num'; drawReg(); return; }
  if (corr) { openSheet(corrSheet); return; }
  saving = true; drawReg();
  try {
    await RA.esvaziar(); // nenhuma gravação atrasada do rascunho pode ficar para depois da venda
    const v = await S.criarVenda({ dataVenda: ctx.data, sorteioId: ctx.sid, dataSorteio: ctx.ds, linhas: L, chave: draftKey, rascunho: RA.minhaChave() });
    RA.removido(); limpar(); last = v.id; flash = -1;
    setMsg('Pronto para a próxima venda. A data e o sorteio mantêm-se.', 'k');
    pedirPersistencia();
  } catch (e) { setMsg('A venda NÃO foi guardada: ' + e.message, 'e'); if (e.vendaExistente) openSheet(() => outraJanelaSheet(e.vendaExistente, L)); }
  finally { saving = false; drawReg(); }
}
// A mesma venda em curso foi guardada noutra janela, mas com outro conteúdo: a decisão é sempre do utilizador.
function outraJanelaSheet(v, L) {
  return `<h2>Esta venda já foi guardada noutra janela</h2>
  <p>Ficou gravada com o código <b>${v.codigo}</b>${v.estado === 'anulada' ? ' e depois foi anulada' : ''}, mas é diferente da que está aqui. Nada foi gravado agora.</p>
  <div class="lbl">Já gravada: ${esc(lab(ed(v.edicaoId)))}, venda de ${dmy(v.dataVenda)}</div><div class="edbox"><b>${listaL(v.linhas)}</b></div>
  <div class="lbl">Nesta janela: ${esc(S.labK(ctx.sid + '|' + ctx.ds))}, venda de ${dmy(ctx.data)}</div><div class="edbox"><b>${listaL(L)}</b></div>
  <p class="sub">Para não registar números duas vezes, volte à lista, retire os que já estão gravados e guarde de novo: a aplicação volta a perguntar. «Guardar como venda nova» grava tudo o que está nesta janela.</p>
  <button class="btn p w big" data-act="close">Voltar à lista</button>
  <button class="btn w" data-act="save-nova">Guardar como venda nova</button>`;
}
function startCorr(id) {
  const v = st.V.find(x => x.id === id);
  if (!v || v.estado !== 'ativa') { toast('Só é possível corrigir vendas ativas.'); return; }
  if (corr) { toast('Já está a corrigir outra venda. Termine ou cancele essa correção.'); closeAll(); go('registar'); return; }
  if (temConteudo()) { toast('Há uma venda em curso no Registar. Guarde-a ou descarte-a antes de corrigir.'); return; }
  const e = ed(v.edicaoId);
  corr = { id, prev: { ...ctx }, prevDia: diaCtx, motivo: '', base: { codigo: v.codigo, versao: v.versao || 1, dataVenda: v.dataVenda, edicaoId: v.edicaoId, linhas: v.linhas.map(l => ({ ...l })) } };
  ctx = { data: v.dataVenda, sid: e.sorteioId, ds: e.dataSorteio };
  lines = v.linhas.map(l => ({ ...l })); newCur(); last = null;
  setMsg(`A corrigir a venda ${v.codigo}. Altere o que for preciso e toque em Guardar correção.`, 'k');
  closeAll(); go('registar');
}
async function guardarCorr(versaoBase) {
  if (saving || !corr) return;
  const id = corr.id; saving = true;
  try {
    await RA.esvaziar();
    await S.corrigirVenda(id, { dataVenda: ctx.data, sorteioId: ctx.sid, dataSorteio: ctx.ds, linhas: preview() }, corr.motivo, { rascunho: RA.minhaChave(), versaoBase });
    RA.removido(); limpar(); last = id; closeAll();
    setMsg('Correção guardada. Pronto para a próxima venda.', 'k'); toast('Venda corrigida. O registo de alterações guarda os valores anteriores.');
  } catch (e) {
    // A venda pode ter mudado depois de esta folha ser mostrada: volta a mostrá-la, já com os valores atuais.
    await S.reload().catch(() => {}); drawSheet();
    setMsg('A correção NÃO foi guardada: ' + e.message, 'e'); toast(e.message);
  } finally { saving = false; drawReg(); }
}
function drawReg() {
  ajustarDia();
  const w = [], t = T();
  if (rascFalhou) w.push('ATENÇÃO: não foi possível guardar o rascunho. Se a aplicação fechar, perde o que ainda não guardou.');
  if (porConfirmar()) w.push(`${diaCtx ? `Rascunho de ${dm(diaCtx)}: confirme` : 'Confirme'} a data e o sorteio.`);
  if (ctx.data !== t && !(porConfirmar() && ctx.data === diaCtx)) w.push(`Atenção: a data da venda (${dm(ctx.data)}) não é a de hoje (${dm(t)}).`);
  if (!ctx.ds) w.push('Escolha a data do sorteio: toque aqui.');
  else if (ctx.ds < ctx.data) w.push(`A data do sorteio (${dm(ctx.ds)}) é anterior à data da venda.`);
  const c = $('#ctx'); c.className = 'ctx' + (w.length ? ' w' : '');
  c.innerHTML = `<span><small>Data da venda</small><b>${ctx.data === t ? 'Hoje' : wdS(ctx.data)} ${dm(ctx.data)}</b></span><i class="sep"></i><span><small>${esc(so(ctx.sid)?.nome ?? '')}</small><b>${ctx.ds ? 'Sorteio ' + wdS(ctx.ds) + ' ' + dm(ctx.ds) : 'Sem data do sorteio'}</b></span><span class="chg">Alterar</span>${w.length ? `<span class="warn">${w.join(' ')}</span>` : ''}`;
  const lv = last && st.V.find(x => x.id === last);
  if (corr) {
    const v = st.V.find(x => x.id === corr.id);
    const est = !v ? ' (já não existe)' : v.estado !== 'ativa' ? ' (anulada entretanto)' : (v.versao || 1) !== corr.base.versao ? ' (alterada entretanto)' : '';
    $('#done').innerHTML = `<div class="corr"><span>${recup ? 'Rascunho recuperado: correção da' : 'A corrigir a'} venda ${esc(corr.base.codigo)}${est}</span><button data-act="desc">${recup ? 'Descartar' : 'Cancelar'}</button></div>`;
  } else if (recup && temConteudo()) {
    $('#done').innerHTML = `<div class="corr"><span>Rascunho recuperado</span><button data-act="desc">Descartar</button></div>`;
  } else {
    $('#done').innerHTML = lv ? `<div class="done"><svg class="i" viewBox="0 0 24 24"><path d="M5 12.5 10 17 19 7"/></svg><div><b>Venda ${lv.codigo} ${lv.versao > 1 ? 'corrigida' : 'guardada'}</b><span>${pl(lv.linhas.length, 'número', 'números')} · ${tot(lv)} unid. · ${esc(lab(ed(lv.edicaoId)))}</span></div>${lv.estado === 'ativa' ? `<button data-act="talao" data-v="${lv.id}">Talão</button><button data-act="anular" data-v="${lv.id}">Anular</button>` : ''}</div>` : '';
  }
  $('#lines').innerHTML = lines.length ? lines.map((l, i) => `<div class="ln${i === flash ? ' fl' : ''}${i === cur.edit ? ' ed' : ''}"><button class="lb" data-act="ln" data-v="${i}"><span class="n tn">${l.numero}</span><span class="x">×</span><span class="u tn">${l.unidades}</span><span class="hint">${i === cur.edit ? 'a alterar' : 'unid.'}</span></button><button class="rm" data-act="rm" data-v="${i}" aria-label="Remover ${l.numero}"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join('') : `<p class="empty">Ainda sem números nesta venda.<br>Escreva o número e as unidades no teclado.</p>`;
  if (!corr && !recup && temConteudo()) $('#lines').insertAdjacentHTML('beforeend', '<button class="lnk" data-act="desc">Descartar venda em curso</button>');
  if (porRecuperar.length) $('#lines').insertAdjacentHTML('beforeend', `<button class="lnk" data-act="ra-ver">${pl(porRecuperar.length, 'rascunho', 'rascunhos')} por recuperar: ver</button>`);
  const fe = $('#lines .fl'); if (fe) fe.scrollIntoView({ block: 'nearest' }); flash = -1;
  const fn = $('#f-num'), fu = $('#f-uni');
  fn.className = 'fld' + (cur.f === 'num' ? ' on' : '') + (errF === 'num' ? ' err' : '');
  fu.className = 'fld' + (cur.f === 'uni' ? ' on' : '') + (errF === 'uni' ? ' err' : '') + (cur.uni.length > 6 ? ' lg' : '') + (cur.uni.length > 10 ? ' xl' : '');
  fn.querySelector('b').innerHTML = [0, 1, 2].map(i => cur.num[i] ?? '<i>_</i>').join('');
  fu.querySelector('b').innerHTML = cur.uni || (cur.edit >= 0 ? `<i>${lines[cur.edit].unidades}</i>` : '<i>0</i>');
  fn.querySelector('span').textContent = cur.edit >= 0 ? 'A alterar' : 'Número';
  errF = '';
  const m = $('#msg'); m.className = 'msg' + (msg.c ? ' ' + msg.c : ''); m.innerHTML = `<span>${esc(msg.t)}</span>`;
  if (cur.edit >= 0) m.insertAdjacentHTML('beforeend', '<button class="lnk" data-act="ed-cancel">Cancelar alteração</button>');
  $('#k-ok').textContent = cur.f === 'num' ? 'Seguinte' : cur.edit >= 0 ? 'Atualizar' : 'Adicionar';
  const P = preview(), s = $('#save');
  s.disabled = saving || !P.length;
  s.className = 'save' + (corr ? ' c' : '');
  const info = P.length ? ` · ${pl(P.length, 'número', 'números')} · ${P.reduce((a, l) => a + l.unidades, 0)} unid.` : '';
  s.textContent = saving ? 'A guardar…' : (corr ? 'Guardar correção' : 'Guardar venda') + info;
  saveDraft();
}

/* ======================= FOLHAS ======================= */
const stack = [];
function openSheet(f) { stack.push(f); drawSheet(); }
function back() { stack.pop(); drawSheet(); }
function closeAll() { stack.length = 0; drawSheet(); }
function drawSheet() {
  const app = $('#app'), sh = $('#sheet');
  if (!stack.length) { app.classList.remove('so'); return; }
  sh.innerHTML = `<div class="sh-top">${stack.length > 1 ? '<button class="lnk" data-act="back">‹ Voltar</button>' : '<span></span>'}<button class="lnk" data-act="close">Fechar</button></div>` + stack[stack.length - 1]();
  app.classList.add('so'); sh.scrollTop = 0;
}
function ctxSheet() {
  if (corr) return `<h2>Data e sorteio da venda</h2>
  <label class="lbl" for="c-date">Data da venda</label>
  <div class="row"><input class="in" type="date" id="c-date" value="${tmp.data}"><button class="chip${tmp.data === T() ? ' on' : ''}" data-act="c-today">Hoje</button></div>
  <div class="lbl">Sorteio</div>
  <div class="edbox"><b>${esc(S.labK(tmp.sid + '|' + tmp.ds))}</b></div>
  <p class="sub">Numa correção não é possível mudar o sorteio (tipo ou data). Para isso, anule esta venda e registe uma nova no sorteio correto.</p>
  <button class="btn p w big" data-act="c-ok">Usar nesta venda</button>`;
  const s0 = so(tmp.sid), chips = S.actS(); if (s0 && !s0.ativo) chips.push(s0);
  const sug = S.sugestoesData(tmp.sid, tmp.data).filter(d => d !== tmp.ds);
  return `<h2>${porConfirmar() ? 'Confirme a data e o sorteio' : 'Data e sorteio da venda'}</h2>
  ${porConfirmar() ? `<p class="sub">${diaCtx ? `Esta venda foi começada em ${dmy(diaCtx)}.` : 'A data ou o tipo de sorteio precisam de confirmação.'} Verifique os valores, altere-os se for preciso e toque em «Usar nesta venda».</p>` : ''}
  <label class="lbl" for="c-date">Data da venda</label>
  <div class="row"><input class="in" type="date" id="c-date" value="${tmp.data}"><button class="chip${tmp.data === T() ? ' on' : ''}" data-act="c-today">Hoje</button></div>
  <div class="lbl">Sorteio</div>
  <div class="chips wr">${chips.map(s => `<button class="chip${s.id === tmp.sid ? ' on' : ''}" data-act="c-sid" data-v="${s.id}">${esc(s.nome)}</button>`).join('')}<button class="chip add" data-act="s-new" data-v="ctx">+ Criar novo tipo de sorteio</button></div>
  <label class="lbl" for="c-ds">Data do sorteio</label>
  <input class="in" type="date" id="c-ds" value="${tmp.ds}">
  ${sug.length ? `<p class="sub" style="margin:8px 0 4px">Datas já usadas com ${esc(s0?.nome ?? '')} (toque para escolher):</p><div class="chips wr">${sug.map(d => `<button class="chip" data-act="c-dsug" data-v="${d}">${wdS(d)} ${dmy(d)}</button>`).join('')}</div>` : ''}
  ${tmp.ds && tmp.ds < tmp.data ? '<p class="msg e">A data do sorteio é anterior à data da venda.</p>' : ''}
  <button class="btn p w big" data-act="c-ok"${tmp.ds ? '' : ' disabled'}>Usar nesta venda</button>
  ${tmp.ds ? '' : '<p class="sub">Escolha a data do sorteio para continuar.</p>'}`;
}
let sf = { id: null, from: 'mais' };
function sorteioSheet() {
  const s = sf.id ? so(sf.id) : null;
  return `<h2>${s ? 'Alterar tipo de sorteio' : 'Novo tipo de sorteio'}</h2>
  <p class="sub">${s ? 'O novo nome passa a aparecer em todo o histórico. As vendas continuam associadas a este sorteio.' : 'Um tipo de sorteio (como o Totobola) identifica as vendas, juntamente com a data do sorteio escolhida em cada venda.'}</p>
  <label class="lbl" for="s-nome">Nome do sorteio *</label><input class="in" id="s-nome" maxlength="40" autocomplete="off" placeholder="Ex.: Outro Sorteio" value="${s ? esc(s.nome) : ''}">
  <label class="lbl" for="s-obs">Descrição ou observações (opcional)</label><textarea class="in ta" id="s-obs" rows="3" maxlength="200" placeholder="Ex.: sorteio semanal, à quinta-feira">${s ? esc(s.observacoes) : ''}</textarea>
  <p class="msg e" id="s-err" aria-live="polite"></p>
  <button class="btn p w big" data-act="s-save">${s ? 'Guardar alterações' : 'Criar tipo de sorteio'}</button>`;
}
function sDelSheet(id) {
  const s = so(id);
  return `<h2>Eliminar o sorteio ${esc(s.nome)}?</h2><p>Este sorteio ainda não tem vendas, por isso pode ser eliminado sem afetar o histórico.</p>
  <div class="row2"><button class="btn" data-act="back">Cancelar</button><button class="btn a" data-act="s-del" data-v="${id}">Eliminar</button></div>`;
}
function diffHtml(a, b) {
  const o = [], kOf = x => x.k ?? S.kE(ed(x.edicaoId));
  if (a.dataVenda !== b.dataVenda) o.push(`<li>Data da venda: ${dmy(a.dataVenda)} → <b>${dmy(b.dataVenda)}</b></li>`);
  if (kOf(a) !== kOf(b)) o.push(`<li>Sorteio: ${esc(S.labK(kOf(a)))} → <b>${esc(S.labK(kOf(b)))}</b></li>`);
  const ma = new Map(a.linhas.map(l => [l.numero, l.unidades])), mb = new Map(b.linhas.map(l => [l.numero, l.unidades]));
  for (const [n, u] of mb) { if (!ma.has(n)) o.push(`<li class="p">+ ${n} × ${u}</li>`); else if (ma.get(n) !== u) o.push(`<li>${n}: ${ma.get(n)} → <b>${u}</b> unid.</li>`); }
  for (const [n, u] of ma) if (!mb.has(n)) o.push(`<li class="m">− ${n} × ${u}</li>`);
  return o;
}
function corrSheet() {
  const v = st.V.find(x => x.id === corr.id), L = preview();
  const novo = { dataVenda: ctx.data, k: ctx.sid + '|' + ctx.ds, linhas: L };
  if (!v || v.estado !== 'ativa') return `<h2>Não é possível guardar esta correção</h2><p>${v ? `A venda ${v.codigo} foi anulada entretanto. Para a corrigir, reative-a primeiro no Histórico.` : `A venda ${esc(corr.base.codigo)} já não existe neste telemóvel.`} A correção continua guardada como rascunho.</p>${conteudoHtml(atual())}<button class="btn w" data-act="close">Fechar</button>`;
  const d = diffHtml(v, novo), ver = v.versao || 1, mudou = ver !== corr.base.versao;
  return `<h2>${mudou ? `A venda ${v.codigo} foi alterada entretanto` : `Guardar a correção da venda ${v.codigo}?`}</h2>
  ${mudou ? `<p>Depois de começar esta correção, a venda foi alterada, nesta ou noutra janela:</p><ul class="diff">${diffHtml(corr.base, v).join('') || '<li>Sem diferenças nos valores.</li>'}</ul><p><b>Se guardar agora, em relação aos valores atuais:</b></p>` : ''}
  ${d.length ? `<ul class="diff">${d.join('')}</ul><p class="sub">Os valores anteriores ficam guardados no registo de alterações da venda.</p>` : '<p class="sub">Não há alterações em relação à venda original.</p>'}
  <label class="lbl" for="c-mot">Motivo (opcional)</label><input class="in" id="c-mot" placeholder="Ex.: número trocado" autocomplete="off" value="${esc(corr.motivo)}">
  <div class="row2"><button class="btn" data-act="back">Voltar</button><button class="btn p" data-act="corr-ok" data-v="${ver}"${d.length ? '' : ' disabled'}>${mudou ? 'Guardar mesmo assim' : 'Guardar correção'}</button></div>`;
}
function vendaSheet(id) {
  const v = st.V.find(x => x.id === id); if (!v) return '<p class="sub">Venda não encontrada.</p>';
  const e = ed(v.edicaoId), an = v.estado === 'anulada';
  const h = st.A.filter(x => x.vendaId === id).sort((a, b) => a.em - b.em);
  return `<div class="vh"><h2>Venda ${v.codigo}</h2>${an ? '<em class="pill a">Anulada</em>' : '<em class="pill">Ativa</em>'}${v.versao > 1 ? `<em class="pill g">Versão ${v.versao}</em>` : ''}</div>
  <dl class="dl"><dt>Data da venda</dt><dd>${dmy(v.dataVenda)}</dd><dt>Sorteio</dt><dd>${esc(so(e?.sorteioId)?.nome ?? '—')}</dd><dt>Data do sorteio</dt><dd>${e ? dmy(e.dataSorteio) : '—'}</dd><dt>Talão n.º</dt><dd>${v.talao ?? '—'}</dd><dt>Registada em</dt><dd>${dt(v.registadoEm)}</dd>${v.versao > 1 ? `<dt>Alterada em</dt><dd>${dt(v.alteradoEm)}</dd>` : ''}</dl>
  <table class="t"><thead><tr><th>Número</th><th class="r">Unidades</th></tr></thead><tbody>${v.linhas.map(l => `<tr><td class="nb">${l.numero}</td><td class="r">${l.unidades}</td></tr>`).join('')}<tr class="tt"><td>Total</td><td class="r">${tot(v)}</td></tr></tbody></table>
  ${an ? '<p class="sub">Venda anulada: continua consultável, mas não conta nos totais e não imprime talão.</p>' : ''}
  ${an ? `<button class="btn p w" style="margin-bottom:14px" data-act="reativar" data-v="${id}">Reativar</button>` : `<div class="row2"><button class="btn" data-act="talao" data-v="${id}">Ver talão</button><button class="btn" data-act="corrigir" data-v="${id}">Corrigir</button></div>`}
  ${an ? '' : `<button class="btn a w" style="margin-top:0" data-act="anular" data-v="${id}">Anular venda</button>`}
  <h3>Registo de alterações</h3><ul class="log">${h.map(x => { const d = x.tipo === 'correcao' && x.antes && x.depois ? diffHtml(x.antes, x.depois) : []; return `<li><b>${TIPO[x.tipo] || esc(x.tipo)}</b> · ${dt(x.em)}${x.motivo ? ' · ' + esc(x.motivo) : ''}${d.length ? `<ul class="diff">${d.join('')}</ul>` : ''}</li>`; }).join('')}</ul>`;
}
function confirmSheet(id, m) {
  const v = st.V.find(x => x.id === id), an = m === 'anular';
  return `<h2>${an ? 'Anular' : 'Reativar'} a venda ${v.codigo}?</h2>
  <p>${an ? 'A venda fica no histórico, marcada como anulada, e deixa de contar nos totais. Pode reativá-la mais tarde.' : 'A venda volta a contar nos totais e nas estatísticas.'}</p>
  <p class="sub">${pl(v.linhas.length, 'número', 'números')} · ${tot(v)} unid. · ${esc(lab(ed(v.edicaoId)))}</p>
  <label class="lbl" for="c-mot">Motivo (opcional)</label><input class="in" id="c-mot" placeholder="${an ? 'Ex.: cliente desistiu' : 'Ex.: anulada por engano'}" autocomplete="off">
  <div class="row2"><button class="btn" data-act="back">Cancelar</button><button class="btn ${an ? 'a' : 'p'}" data-act="conf" data-v="${id}" data-m="${m}">${an ? 'Anular venda' : 'Reativar venda'}</button></div>`;
}
// Talão de 58 mm: a pré-visualização mostra exatamente as linhas que saem no papel (ver talao.js).
function talaoSheet(id) {
  const v = st.V.find(x => x.id === id);
  if (!v) return '<p class="sub">Venda não encontrada.</p>';
  if (!TL.podeImprimir(v)) return `<h2>Talão n.º ${v.talao ?? '—'} · venda ${v.codigo}</h2><p class="sub">Esta venda está anulada: não é possível imprimir o talão. Continua disponível no Histórico.</p><button class="btn w" data-act="back">Voltar</button>`;
  return `<h2>Talão n.º ${v.talao ?? '—'} · venda ${v.codigo}</h2>
  <div class="tlw">${TL.talaoHtml(v)}</div>
  <button class="btn p w big" data-act="rawbt" data-v="${id}"${rawbtLock ? ' disabled' : ''}>${rawbtLock ? 'A enviar…' : 'Imprimir (RawBT)'}</button>
  <button class="btn w" data-act="print" data-v="${id}">Imprimir ou guardar PDF</button>
  <p class="sub">«Imprimir (RawBT)» envia o talão diretamente para a impressora térmica de 58 mm através da app RawBT. «Imprimir ou guardar PDF» abre o menu de impressão do Android.</p>`;
}
function numStats(k) {
  const m = new Map();
  for (const v of S.act()) {
    if (k && S.kV(v) !== k) continue;
    for (const l of v.linhas) { let o = m.get(l.numero); if (!o) { o = { u: 0, c: 0, last: 0 }; m.set(l.numero, o); } o.u += l.unidades; o.c++; o.last = Math.max(o.last, v.registadoEm); }
  }
  return m;
}
function numSheet(n) {
  const o = numStats('').get(n) || { u: 0, c: 0, last: 0 };
  const per = new Map();
  for (const v of S.act()) for (const l of v.linhas) if (l.numero === n) { const k = S.kV(v); let p = per.get(k); if (!p) { p = { u: 0, c: 0 }; per.set(k, p); } p.u += l.unidades; p.c++; }
  const rows = [...per].map(([k, p]) => ({ k, sid: k.split('|')[0], d: k.split('|')[1], ...p })).filter(r => r.k).sort((a, b) => b.d.localeCompare(a.d));
  const vs = st.V.filter(v => v.linhas.some(l => l.numero === n)).sort((a, b) => b.registadoEm - a.registadoEm);
  const se = nu.sc === 'ed' && nu.k ? nu.k : null, sp = se && per.get(se);
  return `<div class="nbig tn">${n}</div>
  <div class="nst"><div class="st"><b class="tn">${nf(o.u)}</b><span>unid. no total histórico</span></div><div class="st"><b class="tn">${o.c}</b><span>vendas</span></div><div class="st"><b class="tn">${o.last ? dm(iso(new Date(o.last))) : '—'}</b><span>último registo</span></div></div>
  ${se ? `<div class="edbox">Só no sorteio <strong>${esc(S.labK(se))}</strong>: <b class="tn">${sp ? sp.u : 0}</b> unid. em ${pl(sp ? sp.c : 0, 'venda', 'vendas')}</div>` : ''}
  <h3>Por sorteio</h3>
  ${rows.length ? `<div class="scroll"><table class="t"><thead><tr><th>Sorteio</th><th class="r">Data do sorteio</th><th class="r">Unid.</th><th class="r">Vendas</th></tr></thead><tbody>${rows.map(r => `<tr class="${se && r.k === se ? 'cur' : ''}"><td>${esc(so(r.sid)?.nome ?? '')}</td><td class="r">${dmy(r.d)}</td><td class="r"><b>${r.u}</b></td><td class="r">${r.c}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Este número ainda não tem vendas.</p>'}
  ${vs.length ? `<h3>Vendas com o ${n}</h3>${vs.slice(0, 20).map(v => vcard(v, n)).join('')}${vs.length > 20 ? `<p class="sub">E mais ${vs.length - 20} no Histórico (pesquise ${n}).</p>` : ''}` : ''}`;
}
function vcard(v, hit) {
  const e = ed(v.edicaoId), an = v.estado === 'anulada';
  return `<button class="vc${an ? ' an' : ''}" data-act="venda" data-v="${v.id}"><span class="vt"><b class="tn">${v.codigo}</b><span>${tm(v.registadoEm)}</span><span>${esc(lab(e))}</span>${an ? '<em class="pill a">Anulada</em>' : v.versao > 1 ? '<em class="pill g">Corrigida</em>' : ''}<strong class="tn">${tot(v)} unid.</strong></span><span class="nums">${v.linhas.map(l => `<span class="tn${hit && (hit.length === 3 ? l.numero === hit : l.numero.includes(hit)) ? ' hit' : ''}">${l.numero}<i>×${l.unidades}</i></span>`).join('')}</span></button>`;
}
function replSheet() {
  const r = imp.resumo;
  return `<h2>Substituir todos os dados?</h2>
  <p>Os dados atuais deste telemóvel (${pl(st.V.length, 'venda', 'vendas')}) vão ser apagados e trocados pelos da cópia (${pl(r.vendas, 'venda', 'vendas')}).</p>
  <p class="sub">Antes de substituir, a aplicação guarda automaticamente uma cópia de segurança dos dados atuais (ficheiro «registo-vendas-copia-…» nas Transferências).</p>
  <div class="row2"><button class="btn" data-act="back">Cancelar</button><button class="btn a" data-act="imp-replace-ok">Substituir</button></div>`;
}

/* ======================= INÍCIO ======================= */
let ini = { p: '7d', sid: '', a: '', b: '' };
function bsInfo() {
  const u = st.meta.ultimaCopia, n = st.V.length;
  if (!u && !n) return { c: '', t: 'Cópias de segurança', p: 'Quando começar a registar vendas, faça cópias de segurança regularmente e guarde-as fora do telemóvel.' };
  if (!u) return { c: 'r', t: 'Ainda não fez nenhuma cópia de segurança', p: `Tem ${pl(n, 'venda', 'vendas')} guardadas só neste telemóvel. Faça uma cópia agora.` };
  const dias = Math.floor((Date.now() - u.em) / 86400000);
  const desde = st.V.filter(v => Math.max(v.registadoEm, v.alteradoEm || 0) > u.em).length;
  const c = dias > 14 || desde >= 150 ? 'r' : dias >= 7 || desde >= 50 ? 'a' : 'g';
  return { c, t: `Última cópia: ${dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : 'há ' + dias + ' dias'} (${dt(u.em)})`, p: (desde ? `${pl(desde, 'venda nova ou alterada', 'vendas novas ou alteradas')} desde então.` : 'Sem vendas novas desde então.') + (c === 'g' ? '' : ' Faça uma cópia nova.') };
}
function drawIni() {
  const t = T(), [a, b] = range(ini.p, ini.a, ini.b);
  const all = S.act().filter(v => inS(v, ini.sid)), P = all.filter(v => v.dataVenda >= a && v.dataVenda <= b);
  const hoje = sumU(all.filter(v => v.dataVenda === t)), mes = sumU(all.filter(v => v.dataVenda.slice(0, 7) === t.slice(0, 7)));
  const nums = new Map(); P.forEach(v => v.linhas.forEach(l => nums.set(l.numero, (nums.get(l.numero) || 0) + l.unidades)));
  let s0 = a; if (add(s0, 6) > b) s0 = add(b, -6); if (add(s0, 30) < b) s0 = add(b, -30);
  const days = []; for (let d = s0; d <= b; d = add(d, 1)) days.push(d);
  const byD = new Map(); all.forEach(v => byD.set(v.dataVenda, (byD.get(v.dataVenda) || 0) + tot(v)));
  const mx = Math.max(1, ...days.map(d => byD.get(d) || 0));
  const bs = S.allS().filter(s => !ini.sid || s.id === ini.sid).map(s => ({ s, u: sumU(P.filter(v => S.sid(v) === s.id)) })).filter(x => x.s.ativo || x.u > 0 || ini.sid);
  const mb = Math.max(1, ...bs.map(x => x.u));
  const top = [...nums].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 5), mt = top.length ? top[0][1] : 1;
  const rec = st.V.filter(v => inS(v, ini.sid)).sort((x, y) => y.registadoEm - x.registadoEm).slice(0, 5);
  const bi = bsInfo();
  $('#v-inicio').innerHTML = `<div class="hd"><h1>Início</h1></div>
  ${bi.c === 'a' || bi.c === 'r' ? `<div class="bs-card ${bi.c}"><b>${bi.t}</b><p>${bi.p}</p><button class="btn w" data-act="go" data-v="copias">Fazer cópia de segurança</button></div>` : ''}
  <div class="chips">${['hoje', '7d', 'mes', 'pers'].map(p => `<button class="chip${ini.p === p ? ' on' : ''}" data-act="ip" data-v="${p}">${p === '7d' ? '7 dias' : PL[p]}</button>`).join('')}</div>
  ${ini.p === 'pers' ? `<div class="flt"><div><label class="lbl" for="i-a">De</label><input class="in" type="date" id="i-a" value="${a}"></div><div><label class="lbl" for="i-b">Até</label><input class="in" type="date" id="i-b" value="${b}"></div></div>` : ''}
  <select class="in" id="i-sid" aria-label="Sorteio" style="margin-top:6px"><option value="">Todos os sorteios</option>${sOpt(ini.sid)}</select>
  <div class="hero" style="margin-top:10px"><small>Unidades vendidas · ${PL[ini.p]}${ini.p === 'pers' ? ` (${dm(a)} a ${dm(b)})` : ''}${ini.sid ? ' · ' + esc(so(ini.sid)?.nome ?? '') : ''}</small><div class="bigN tn">${nf(sumU(P))}</div>
   <div class="bars" aria-label="Unidades por dia">${days.map(d => `<i class="${d < a || d > b ? 'o' : ''}" style="height:${Math.round((byD.get(d) || 0) / mx * 100)}%" title="${dm(d)}: ${byD.get(d) || 0} unid."></i>`).join('')}</div>
   <div class="ax"><span>${dm(days[0])}</span><span>unidades por dia</span><span>${dm(days[days.length - 1])}</span></div></div>
  <div class="stats"><div class="st"><b class="tn">${nf(hoje)}</b><span>unid. hoje</span></div><div class="st"><b class="tn">${nf(mes)}</b><span>unid. este mês</span></div><div class="st"><b class="tn">${nf(P.length)}</b><span>vendas no período</span></div><div class="st"><b class="tn">${nf(nums.size)}</b><span>números diferentes no período</span></div></div>
  <h2>Por sorteio</h2>${bs.map(x => `<div class="hb"><span>${esc(x.s.nome)}</span><span class="tr"><i style="width:${Math.round(x.u / mb * 100)}%"></i></span><b class="tn">${nf(x.u)}</b></div>`).join('')}
  <h2>Números mais vendidos</h2>${top.length ? top.map(([n, u]) => `<button class="hb" data-act="num" data-v="${n}"><span class="nb tn">${n}</span><span class="tr"><i style="width:${Math.round(u / mt * 100)}%"></i></span><b class="tn">${nf(u)} unid.</b></button>`).join('') : '<p class="sub">Sem vendas neste período.</p>'}
  <h2>Últimos registos</h2>${rec.map(v => vcard(v)).join('') || '<p class="sub">Ainda não há vendas. Toque em Registar para começar.</p>'}`;
}

/* ======================= HISTÓRICO ======================= */
let hi = { p: '7d', sid: '', k: '', q: '', mu: 0, more: false, a: '', b: '' };
function drawHist() {
  const [a, b] = range(hi.p, hi.a, hi.b), n2 = (hi.sid ? 1 : 0) + (hi.k ? 1 : 0) + (hi.mu ? 1 : 0);
  $('#v-historico').innerHTML = `<h1>Histórico</h1>
  <div class="chips">${['hoje', 'ontem', '7d', 'mes', 'tudo', 'pers'].map(p => `<button class="chip${hi.p === p ? ' on' : ''}" data-act="hp" data-v="${p}">${p === '7d' ? '7 dias' : PL[p]}</button>`).join('')}</div>
  ${hi.p === 'pers' ? `<div class="flt"><div><label class="lbl" for="h-a">De</label><input class="in" type="date" id="h-a" value="${a}"></div><div><label class="lbl" for="h-b">Até</label><input class="in" type="date" id="h-b" value="${b}"></div></div>` : ''}
  <div class="row" style="margin-top:6px"><input class="in" id="h-q" inputmode="numeric" autocomplete="off" placeholder="Número ou nº da venda" value="${esc(hi.q)}"><button class="chip${n2 || hi.more ? ' on' : ''}" data-act="hmore">Filtros${n2 ? ' (' + n2 + ')' : ''}</button></div>
  ${hi.more ? `<div class="flt"><select class="in" id="h-sid" aria-label="Sorteio"><option value="">Todos os sorteios</option>${sOpt(hi.sid)}</select>
  <select class="in" id="h-k" aria-label="Data do sorteio"><option value="">Todas as datas do sorteio</option>${S.chavesSorteio(hi.sid).map(k => `<option value="${k}"${hi.k === k ? ' selected' : ''}>${esc(hi.sid ? 'Sorteio ' + dmy(k.split('|')[1]) : S.labK(k))}</option>`).join('')}</select></div>
  <select class="in" id="h-mu" aria-label="Unidades por venda" style="margin-top:8px">${[[0, 'Qualquer quantidade'], [5, 'Vendas com 5 ou mais unidades'], [10, 'Vendas com 10 ou mais unidades'], [20, 'Vendas com 20 ou mais unidades'], [50, 'Vendas com 50 ou mais unidades']].map(([x, t]) => `<option value="${x}"${hi.mu === x ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}
  <div id="h-list"></div>`;
  drawHistList();
}
let histMax = 150;
function drawHistList() {
  const [a, b] = range(hi.p, hi.a, hi.b), q = hi.q.replace(/\D/g, '');
  const rows = st.V.filter(v => v.dataVenda >= a && v.dataVenda <= b && inS(v, hi.sid) && (!hi.k || S.kV(v) === hi.k) && tot(v) >= hi.mu && (!q || (q.length <= 3 ? v.linhas.some(l => q.length === 3 ? l.numero === q : l.numero.includes(q)) : v.codigo.includes(q)))).sort((x, y) => y.dataVenda.localeCompare(x.dataVenda) || y.registadoEm - x.registadoEm);
  const ac = rows.filter(v => v.estado === 'ativa'), na = rows.length - ac.length;
  let h = `<p class="sum">${pl(ac.length, 'venda', 'vendas')} · ${nf(sumU(ac))} unidades${na ? ` · ${pl(na, 'anulada', 'anuladas')}, fora dos totais` : ''}</p>`;
  if (!rows.length) h += '<p class="empty">Nenhuma venda com estes filtros.</p>';
  let d = '';
  for (const v of rows.slice(0, histMax)) {
    if (v.dataVenda !== d) { d = v.dataVenda; const g = rows.filter(x => x.dataVenda === d && x.estado === 'ativa'); h += `<div class="dh">${longD(d)}<span>${pl(g.length, 'venda', 'vendas')} · ${nf(sumU(g))} unid.</span></div>`; }
    h += vcard(v, q.length <= 3 ? q : '');
  }
  if (rows.length > histMax) h += `<button class="btn w" data-act="hmax">Mostrar mais (${rows.length - histMax} restantes)</button>`;
  $('#h-list').innerHTML = h;
}

/* ======================= NÚMEROS ======================= */
let nu = { sc: 'all', k: '', view: 'grid', c: 0, sort: 'desc', only: true, q: '', max: 60 };
function drawNum() {
  const ks = S.chavesSorteio(), kc = ctx.sid + '|' + ctx.ds;
  if (nu.sc === 'ed' && !ks.includes(nu.k)) { nu.k = ks.includes(kc) ? kc : ks[0] || ''; if (!nu.k) nu.sc = 'all'; }
  const se = nu.sc === 'ed' ? nu.k : null;
  $('#v-numeros').innerHTML = `<h1>Números</h1>
  <div class="seg"><button data-act="nsc" data-v="all" class="${nu.sc === 'all' ? 'on' : ''}">Total histórico</button><button data-act="nsc" data-v="ed" class="${nu.sc === 'ed' ? 'on' : ''}">Por sorteio</button></div>
  ${se ? `<label class="lbl" for="n-ed">Sorteio e data</label><select class="in" id="n-ed">${S.allS().filter(s => ks.some(k => k.startsWith(s.id + '|'))).map(s => `<optgroup label="${esc(s.nome)}">${ks.filter(k => k.startsWith(s.id + '|')).map(k => `<option value="${k}"${k === nu.k ? ' selected' : ''}>${esc(s.nome)} · sorteio ${dmy(k.split('|')[1])}</option>`).join('')}</optgroup>`).join('')}</select>` : ''}
  <div class="scope${se ? ' ed' : ''}" id="n-scope"></div>
  <input class="in" id="n-q" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="Pesquisar número (ex.: 7, 25 ou 125)" value="${esc(nu.q)}">
  <div id="n-body"></div>`;
  drawNumBody();
}
function drawNumBody() {
  const se = nu.sc === 'ed' ? nu.k : null, m = numStats(se || '');
  let tu = 0; m.forEach(o => { tu += o.u; });
  $('#n-scope').innerHTML = se ? `<b>Só o sorteio ${esc(S.labK(se))}</b>. Estes totais não incluem outros sorteios nem outras datas.<br>${pl(m.size, 'número', 'números')} com vendas · ${nf(tu)} unidades` : `<b>Total histórico</b>: todas as vendas ativas, de todos os sorteios e datas.<br>${pl(m.size, 'número', 'números')} com vendas · ${nf(tu)} unidades`;
  const mx = Math.max(1, ...[...m.values()].map(o => o.u));
  const row = n => { const o = m.get(n); return `<button class="nr" data-act="num" data-v="${n}"><span class="nn tn">${n}</span><span><span class="meta">${o ? `${pl(o.c, 'venda', 'vendas')} · último ${tm(o.last)}` : 'Sem vendas'}</span><span class="tr"><i style="width:${o ? Math.max(2, Math.round(o.u / mx * 100)) : 0}%"></i></span></span><b class="tn">${o ? nf(o.u) : 0} <small>unid.</small></b></button>`; };
  let h = '';
  if (nu.q) {
    const q = nu.q, r = ALLN.filter(n => n.includes(q)).sort((x, y) => (x === q ? -1 : y === q ? 1 : 0) || x.indexOf(q) - y.indexOf(q) || x.localeCompare(y));
    h = `<p class="sum">${q === '000' ? '000 não existe: os números vão de 001 a 999.' : q.length === 3 ? '' : `${pl(r.length, 'número contém', 'números contêm')} «${esc(q)}»`}</p>${r.slice(0, 100).map(row).join('')}`;
  } else {
    h = `<div class="seg" style="margin-top:10px"><button data-act="nv" data-v="grid" class="${nu.view === 'grid' ? 'on' : ''}">Grelha</button><button data-act="nv" data-v="list" class="${nu.view === 'list' ? 'on' : ''}">Lista</button></div>`;
    if (nu.view === 'grid') {
      const cs = Array.from({ length: 10 }, (_, c) => { let u = 0; m.forEach((o, n) => { if (Math.floor(+n / 100) === c) u += o.u; }); return u; });
      h += `<div class="cents">${cs.map((u, c) => `<button data-act="nc" data-v="${c}" class="${nu.c === c ? 'on' : ''}">${c === 0 ? '001' : c + '00'}–${c}99<small class="tn">${nf(u)} u.</small></button>`).join('')}</div><div class="grid">`;
      for (let i = nu.c * 100; i < nu.c * 100 + 100; i++) {
        if (i === 0) { h += '<span class="cell ph"></span>'; continue; }
        const n = String(i).padStart(3, '0'), o = m.get(n);
        if (!o) { h += `<button class="cell z" data-act="num" data-v="${n}"><b>${n}</b><span>·</span></button>`; continue; }
        const p = Math.round(14 + 76 * Math.sqrt(o.u / mx));
        h += `<button class="cell${p > 52 ? ' hi' : ''}" style="--p:${p}%" data-act="num" data-v="${n}"><b>${n}</b><span>${o.u}</span></button>`;
      }
      h += `</div><p class="leg">Cor mais forte = mais unidades${se ? ' neste sorteio' : ' no total'}. Toque num número para ver o detalhe.</p>`;
    } else {
      const r = nu.only ? [...m.keys()] : ALLN.slice(), U = n => m.get(n)?.u || 0;
      r.sort(nu.sort === 'desc' ? (x, y) => U(y) - U(x) || x.localeCompare(y) : nu.sort === 'asc' ? (x, y) => U(x) - U(y) || x.localeCompare(y) : nu.sort === 'n9' ? (x, y) => y.localeCompare(x) : (x, y) => x.localeCompare(y));
      h += `<div class="lc"><select class="in" id="n-sort" aria-label="Ordenar">${[['desc', 'Mais vendidos primeiro'], ['asc', 'Menos vendidos primeiro'], ['n1', 'Número 001 → 999'], ['n9', 'Número 999 → 001']].map(([k, t]) => `<option value="${k}"${nu.sort === k ? ' selected' : ''}>${t}</option>`).join('')}</select><button class="chip${nu.only ? ' on' : ''}" data-act="nonly">Só com vendas</button></div>`;
      h += r.slice(0, nu.max).map(row).join('');
      if (r.length > nu.max) h += `<button class="btn w" data-act="nmore">Mostrar mais (${r.length - nu.max} restantes)</button>`;
      if (!r.length) h += '<p class="empty">Sem números com vendas.</p>';
    }
  }
  $('#n-body').innerHTML = h;
}

/* ======================= MAIS ======================= */
let armaz = { persist: null, uso: null };
async function lerArmazenamento() {
  try { armaz.persist = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : 'na'; } catch (_) { armaz.persist = 'na'; }
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); armaz.uso = e.usage; } } catch (_) {}
}
async function pedirPersistencia(forcar) {
  if (!navigator.storage || !navigator.storage.persist) return 'na';
  if (!forcar && st.meta.persistPedido) return;
  let ok = false;
  try { ok = (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (_) {}
  try { await S.setMeta('persistPedido', { em: Date.now(), ok }); } catch (_) {}
  armaz.persist = ok; return ok;
}
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function drawMais() {
  const uk = new Map(); S.act().forEach(v => { const k = S.kV(v); uk.set(k, (uk.get(k) || 0) + tot(v)); });
  const bi = bsInfo();
  $('#v-mais').innerHTML = `<div class="hd"><h1>Mais</h1></div>
  <div class="bs-card ${bi.c}"><b>${bi.t}</b><p>${bi.p}</p><button class="btn w" data-act="go" data-v="copias">Fazer cópia de segurança</button></div>
  <button class="menu" data-act="go" data-v="estatisticas"><span>Estatísticas<small>Rankings, evolução e comparação de períodos e sorteios</small></span><span class="chev">›</span></button>
  <button class="menu" data-act="go" data-v="consulta"><span>Consulta de vendas por sorteio<small>Números, unidades e valores de cada sorteio (controlo interno)</small></span><span class="chev">›</span></button>
  <button class="menu" data-act="go" data-v="copias"><span>Cópias de segurança e exportação<small>Guardar, recuperar e exportar para CSV</small></span><span class="chev">›</span></button>
  <h2>Tipos de sorteio</h2><p class="sub">Cada venda fica associada a um tipo de sorteio e à data do sorteio, escolhidos no registo. Um tipo desativado deixa de aparecer no registo, mas o histórico mantém-se.</p>
  <button class="btn w" data-act="s-new" data-v="mais" style="margin:0 0 12px">+ Criar novo tipo de sorteio</button>
  ${S.allS().map(s => { const ks = S.chavesSorteio(s.id), nv = st.V.filter(v => S.sid(v) === s.id).length; return `<div class="card${s.ativo ? '' : ' off'}"><div class="sh"><h3>${esc(s.nome)}</h3>${s.predefinido ? '<em class="pill g">Predefinido</em>' : '<em class="pill">Personalizado</em>'}${s.ativo ? '' : '<em class="pill w">Desativado</em>'}</div>
  ${s.observacoes ? `<p class="sub" style="margin:4px 0 6px">${esc(s.observacoes)}</p>` : ''}
  ${s.predefinido ? '' : `<div class="acts"><button class="lnk" data-act="s-edit" data-v="${s.id}">Alterar nome</button><button class="lnk" data-act="s-tog" data-v="${s.id}">${s.ativo ? 'Desativar' : 'Reativar'}</button>${nv ? '' : `<button class="lnk dan" data-act="s-delask" data-v="${s.id}">Eliminar</button>`}</div>${nv ? `<p class="sub" style="margin:0 0 6px">Tem ${pl(nv, 'venda', 'vendas')}: não pode ser eliminado, apenas desativado.</p>` : ''}`}
  ${ks.slice(0, 5).map(k => { const d = k.split('|')[1]; return `<div class="er"><span><b>Sorteio ${wdS(d)} ${dmy(d)}</b><small>${nf(uk.get(k) || 0)} unid. vendidas</small></span></div>`; }).join('')}${ks.length > 5 ? `<p class="sub" style="margin:4px 0 0">E mais ${pl(ks.length - 5, 'data', 'datas')} de sorteio (ver no Histórico).</p>` : ''}${ks.length ? '' : '<p class="sub" style="margin:4px 0 0">Ainda sem vendas.</p>'}</div>`; }).join('')}
  <h2>Aplicação</h2>
  <div class="card">
   <dl class="kv"><dt>Instalação</dt><dd>${standalone() ? 'Aberta como aplicação instalada' : APP.installPrompt ? 'Pode ser instalada' : 'Aberta no navegador'}</dd>
   <dt>Proteção dos dados</dt><dd id="m-persist">${armaz.persist === true ? 'Armazenamento persistente concedido' : armaz.persist === false ? 'Armazenamento persistente não concedido' : armaz.persist === 'na' ? 'Este navegador não indica' : 'A verificar…'}</dd>
   <dt>Espaço usado</dt><dd>${armaz.uso != null ? (armaz.uso / 1048576).toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' MB' : '—'}</dd>
   <dt>Versão</dt><dd>${APP.versao}</dd></dl>
   ${!standalone() && APP.installPrompt ? '<button class="btn p w" data-act="install">Instalar aplicação</button>' : ''}
   ${!standalone() && !APP.installPrompt ? '<p class="sub">Para instalar: no Chrome, abra o menu ⋮ e escolha «Instalar aplicação» ou «Adicionar ao ecrã principal».</p>' : ''}
   ${armaz.persist === false ? '<button class="btn w" data-act="persist">Pedir armazenamento persistente</button><p class="sub">O Chrome decide se concede esta proteção (é mais provável com a aplicação instalada e usada com frequência). Sem ela, o Android pode apagar os dados se o telemóvel ficar sem espaço.</p>' : ''}
   <p class="sub">Os dados ficam guardados apenas neste telemóvel, nesta aplicação. Não há cópia automática na cloud: se limpar os dados do Chrome, desinstalar a aplicação ou mudar de telemóvel, só os recupera com uma cópia de segurança. A aplicação não tem palavra-passe própria: a proteção de acesso é o bloqueio do telemóvel.</p>
  </div>`;
  if (armaz.persist === null || armaz.uso === null) lerArmazenamento().then(() => { if (route === 'mais') drawMais(); });
}

/* ======================= CÓPIAS ======================= */
let imp = null, partilhaOK = null;
function drawCopias() {
  const bi = bsInfo();
  if (partilhaOK === null) partilhaOK = B.podePartilhar('teste.json', new Blob(['{}'], { type: 'application/json' }));
  const r = imp && imp.resumo;
  $('#v-copias').innerHTML = `<div class="bar-top"><button class="lnk" data-act="go" data-v="mais">‹ Mais</button></div><h1>Cópias de segurança</h1>
  <div class="bs-card ${bi.c}"><b>${bi.t}</b><p>${bi.p}</p></div>
  <h2>Fazer uma cópia completa</h2>
  <p class="sub">Guarda todas as vendas, sorteios, datas de sorteio e o registo de alterações num ficheiro JSON. Envie-o para fora do telemóvel (Google Drive, email ou computador): uma cópia que fica só no telemóvel não protege contra perda ou avaria.</p>
  <div class="row2">${partilhaOK ? '<button class="btn p" data-act="bk-share">Partilhar cópia</button>' : ''}<button class="btn${partilhaOK ? '' : ' p'}" data-act="bk-save"${partilhaOK ? '' : ' style="grid-column:1/-1"'}>Guardar ficheiro</button></div>
  <h2>Recuperar uma cópia</h2>
  <p class="sub">Use para recuperar dados ou passar para outro telemóvel. Primeiro escolha o ficheiro: a aplicação mostra o que contém antes de alterar alguma coisa.</p>
  <button class="btn w" data-act="imp-pick">Escolher ficheiro de cópia…</button>
  ${imp ? (imp.ok ? `<div class="card" style="margin-top:10px"><b>${esc(imp.nome)}</b>
   <dl class="kv"><dt>Criada em</dt><dd>${r.exportadoEm ? dt(Date.parse(r.exportadoEm)) : '—'}</dd><dt>Vendas</dt><dd>${nf(r.vendas)} (${nf(r.ativas)} ativas · ${nf(r.unidades)} unid.)</dd><dt>Período</dt><dd>${r.de ? dmy(r.de) + ' a ' + dmy(r.ate) : '—'}</dd><dt>Sorteios</dt><dd>${r.sorteios}</dd><dt>Alterações</dt><dd>${r.alteracoes}</dd></dl>
   <button class="btn p w" data-act="imp-merge">Juntar aos dados atuais</button>
   <p class="sub">Acrescenta o que falta e mantém o que já existe. Não cria duplicados: uma venda que já existe não é repetida.</p>
   <button class="btn a w" data-act="imp-replace">Substituir todos os dados</button>
   <p class="sub">Apaga os dados atuais e fica só com os da cópia. Faz antes uma cópia automática dos dados atuais.</p>
   <button class="btn w" data-act="imp-cancel">Cancelar</button></div>`
   : `<div class="card" style="margin-top:10px"><b>Não é possível usar este ficheiro</b><ul class="errs">${imp.erros.map(x => `<li>${esc(x)}</li>`).join('')}</ul><button class="btn w" data-act="imp-cancel">Fechar</button></div>`) : ''}
  <h2>Exportar para consulta (CSV)</h2>
  <p class="sub">Uma linha por número vendido, com a venda, as datas, o sorteio, a data do sorteio, as unidades e o estado. Abre no Excel ou no Google Sheets. Não serve para recuperar dados: para isso use a cópia completa.</p>
  <div class="row2">${partilhaOK ? '<button class="btn" data-act="csv-share">Partilhar CSV</button>' : ''}<button class="btn" data-act="csv-save"${partilhaOK ? '' : ' style="grid-column:1/-1"'}>Guardar CSV</button></div>
  <div class="note">Mudar de telemóvel: no telemóvel antigo faça «Guardar ficheiro» e envie-o para o novo (Drive ou email). No novo, instale a aplicação, abra «Escolher ficheiro de cópia…» e use «Substituir todos os dados» (ou «Juntar», se já tiver registado vendas no novo).</div>`;
}
async function entregar(nome, blob, partilha, titulo) {
  if (partilha) {
    try { await B.partilhar(nome, blob, titulo); return true; }
    catch (e) { if (e && e.name === 'AbortError') return false; B.transferir(nome, blob); return true; }
  }
  B.transferir(nome, blob); return true;
}
function depoisDeImportar(r) {
  imp = null;
  ajustarCtx();
  const partes = [pl(r.novos, 'registo novo', 'registos novos')];
  if (r.atualizados) partes.push(pl(r.atualizados, 'atualizado', 'atualizados'));
  if (r.iguais) partes.push(`${nf(r.iguais)} já ${r.iguais === 1 ? 'existia' : 'existiam'}`);
  if (r.recodificadas) partes.push(pl(r.recodificadas, 'venda com novo código (ver o registo de alterações)', 'vendas com novo código (ver o registo de alterações)'));
  if (r.renomeados) partes.push(pl(r.renomeados, 'sorteio renomeado', 'sorteios renomeados'));
  if (r.renumerados) partes.push(pl(r.renumerados, 'talão com número repetido renumerado (ver o registo de alterações)', 'talões com número repetido renumerados (ver o registo de alterações)'));
  render(); toast('Cópia recuperada: ' + partes.join(', ') + '.');
}

/* ======================= ESTATÍSTICAS ======================= */
let es = { p: '30d', sid: '', a: '', b: '', g: 'dia' };
const wk = s => add(s, -((pd(s).getDay() + 6) % 7));
function drawEst() {
  const [a, b] = range(es.p, es.a, es.b), n = daysBetween(a, b) + 1;
  const base = S.act().filter(v => inS(v, es.sid));
  const P = base.filter(v => v.dataVenda >= a && v.dataVenda <= b);
  const pa = add(a, -n), pb = add(a, -1), Q = base.filter(v => v.dataVenda >= pa && v.dataVenda <= pb);
  const uP = sumU(P), uQ = sumU(Q);
  const nums = new Map(); P.forEach(v => v.linhas.forEach(l => nums.set(l.numero, (nums.get(l.numero) || 0) + l.unidades)));
  const delta = (x, y) => y ? `<span class="delta ${x >= y ? 'up' : 'dn'}">${x >= y ? '+' : '−'}${Math.abs(Math.round((x - y) / y * 100))}%</span>` : '<span class="delta">—</span>';
  let g = es.g, note = '';
  if (g === 'dia' && n > 92) { g = 'semana'; note = 'Período longo: evolução mostrada por semana.'; }
  const buckets = [];
  if (g === 'dia') for (let d = a; d <= b; d = add(d, 1)) buckets.push({ k: d, l: dm(d) });
  else if (g === 'semana') for (let d = wk(a); d <= b; d = add(d, 7)) buckets.push({ k: d, l: 'sem. ' + dm(d) });
  else { let [y, m] = a.split('-').map(Number); const [yb, mb2] = b.split('-').map(Number); while (y < yb || (y === yb && m <= mb2)) { buckets.push({ k: `${y}-${pad(m)}`, l: MO[m - 1].slice(0, 3) + '/' + String(y).slice(2) }); m++; if (m > 12) { m = 1; y++; } } }
  const keyOf = d => g === 'dia' ? d : g === 'semana' ? wk(d) : d.slice(0, 7);
  const bm = new Map(); P.forEach(v => { const k = keyOf(v.dataVenda); bm.set(k, (bm.get(k) || 0) + tot(v)); });
  const mx = Math.max(1, ...buckets.map(x => bm.get(x.k) || 0));
  const porS = S.allS().map(s => { const vs = P.filter(v => S.sid(v) === s.id); return { s, u: sumU(vs), c: vs.length }; }).filter(x => x.u > 0);
  const top = [...nums].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 10);
  const low = [...nums].sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0])).slice(0, 10);
  const mt = top.length ? top[0][1] : 1;
  const rowN = ([nn, u]) => `<button class="hb" data-act="num" data-v="${nn}"><span class="nb tn">${nn}</span><span class="tr"><i style="width:${Math.max(2, Math.round(u / mt * 100))}%"></i></span><b class="tn">${nf(u)} unid.</b></button>`;
  $('#v-estatisticas').innerHTML = `<div class="bar-top"><button class="lnk" data-act="go" data-v="mais">‹ Mais</button></div><h1>Estatísticas</h1>
  <div class="chips">${['7d', '30d', 'mes', 'mesant', 'ano', 'pers'].map(p => `<button class="chip${es.p === p ? ' on' : ''}" data-act="ep" data-v="${p}">${{ '7d': '7 dias', '30d': '30 dias', mes: 'Este mês', mesant: 'Mês anterior', ano: 'Este ano', pers: 'Intervalo' }[p]}</button>`).join('')}</div>
  ${es.p === 'pers' ? `<div class="flt"><div><label class="lbl" for="e-a">De</label><input class="in" type="date" id="e-a" value="${a}"></div><div><label class="lbl" for="e-b">Até</label><input class="in" type="date" id="e-b" value="${b}"></div></div>` : ''}
  <select class="in" id="e-sid" aria-label="Sorteio" style="margin-top:6px"><option value="">Todos os sorteios</option>${sOpt(es.sid)}</select>
  <p class="sum">${dmy(a)} a ${dmy(b)} · ${pl(n, 'dia', 'dias')}</p>
  <div class="stats"><div class="st"><b class="tn">${nf(uP)}</b><span>unidades ${delta(uP, uQ)}</span></div><div class="st"><b class="tn">${nf(P.length)}</b><span>vendas ${delta(P.length, Q.length)}</span></div><div class="st"><b class="tn">${(uP / n).toLocaleString('pt-PT', { maximumFractionDigits: 1 })}</b><span>unidades por dia, em média</span></div><div class="st"><b class="tn">${nf(nums.size)}</b><span>números diferentes</span></div></div>
  <p class="sub">Variação face ao período anterior com a mesma duração (${dmy(pa)} a ${dmy(pb)}: ${nf(uQ)} unid. em ${pl(Q.length, 'venda', 'vendas')}).</p>
  <h2>Evolução</h2>
  <div class="seg s3" style="margin-bottom:8px">${[['dia', 'Diária'], ['semana', 'Semanal'], ['mes', 'Mensal']].map(([k, t]) => `<button data-act="eg" data-v="${k}" class="${es.g === k ? 'on' : ''}">${t}</button>`).join('')}</div>
  <div class="ev"><div class="ax" style="margin:0"><span>máx. ${nf(mx)} unid.</span><span>${g === 'dia' ? 'por dia' : g === 'semana' ? 'por semana' : 'por mês'}</span></div>
   <div class="bars">${buckets.map(x => `<i style="height:${Math.round((bm.get(x.k) || 0) / mx * 100)}%" title="${x.l}: ${bm.get(x.k) || 0} unid."></i>`).join('')}</div>
   <div class="ax"><span>${buckets[0] ? buckets[0].l : ''}</span><span>${buckets.length > 1 ? buckets[buckets.length - 1].l : ''}</span></div></div>
  ${note ? `<p class="sub">${note}</p>` : ''}
  <h2>Comparação entre sorteios</h2>
  ${porS.length ? `<div class="scroll"><table class="t"><thead><tr><th>Sorteio</th><th class="r">Unid.</th><th class="r">Vendas</th><th class="r">% unid.</th></tr></thead><tbody>${porS.sort((x, y) => y.u - x.u).map(x => `<tr><td>${esc(x.s.nome)}</td><td class="r"><b>${nf(x.u)}</b></td><td class="r">${nf(x.c)}</td><td class="r">${Math.round(x.u / uP * 100)}%</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Sem vendas neste período.</p>'}
  <h2>Números mais vendidos</h2>${top.length ? top.map(rowN).join('') : '<p class="sub">Sem vendas neste período.</p>'}
  <h2>Números menos vendidos</h2>${low.length ? low.map(rowN).join('') + `<p class="sub">Só entram números com pelo menos uma venda no período. ${pl(999 - nums.size, 'número não teve', 'números não tiveram')} vendas.</p>` : '<p class="sub">Sem vendas neste período.</p>'}`;
}

/* ======================= CONSULTA POR SORTEIO ======================= */
// Só para controlo interno (não aparece nos talões). Contam as vendas ativas, com as linhas atuais (já corrigidas).
// O mesmo número em vários talões do mesmo sorteio soma as unidades e conta como um único número.
let co = { k: '' };
export function consultaSorteio(k) {
  const vs = st.V.filter(v => S.kV(v) === k), ativas = vs.filter(v => v.estado === 'ativa');
  const m = new Map();
  for (const v of ativas) for (const l of v.linhas) m.set(l.numero, (m.get(l.numero) || 0n) + BigInt(l.unidades));
  const cats = [['Com 1 unidade', u => u === 1n], ['Com 2 unidades', u => u === 2n], ['Com 3 ou mais unidades', u => u >= 3n]].map(([t, fn]) => {
    let n = 0, u = 0n; m.forEach(x => { if (fn(x)) { n++; u += x; } });
    return { t, n, u, c: u * TL.PRECO_CENTIMOS };
  });
  const u = [...m.values()].reduce((a, b) => a + b, 0n);
  return { cats, total: { n: m.size, u, c: u * TL.PRECO_CENTIMOS }, vendas: ativas.length, anuladas: vs.length - ativas.length };
}
function drawCons() {
  const ks = S.chavesSorteio(), kc = ctx.sid + '|' + ctx.ds;
  if (!ks.includes(co.k)) co.k = ks.includes(kc) ? kc : ks[0] || '';
  const top = `<div class="bar-top"><button class="lnk" data-act="go" data-v="mais">‹ Mais</button></div><h1>Consulta de vendas</h1>
  <p class="sub">Totais de cada sorteio (tipo e data), só para controlo interno. Contam apenas as vendas válidas, com as correções feitas; as vendas anuladas ficam de fora. Valores a 0,50 € por unidade.</p>`;
  if (!co.k) { $('#v-consulta').innerHTML = top + '<p class="empty">Ainda não há vendas registadas.</p>'; return; }
  const c = consultaSorteio(co.k);
  $('#v-consulta').innerHTML = top + `<label class="lbl" for="co-k">Sorteio</label><select class="in" id="co-k">${S.allS().filter(s => ks.some(k => k.startsWith(s.id + '|'))).map(s => `<optgroup label="${esc(s.nome)}">${ks.filter(k => k.startsWith(s.id + '|')).map(k => `<option value="${k}"${k === co.k ? ' selected' : ''}>${esc(s.nome)} · sorteio ${dmy(k.split('|')[1])}</option>`).join('')}</optgroup>`).join('')}</select>
  <h2>${esc(S.labK(co.k))}</h2>
  <div class="scroll"><table class="t"><thead><tr><th></th><th class="r">Números</th><th class="r">Unidades</th><th class="r">Valor</th></tr></thead><tbody>
  ${c.cats.map(x => `<tr><td>${x.t}</td><td class="r">${nf(x.n)}</td><td class="r">${fmtInt(x.u)}</td><td class="r">${fmtEur(x.c)}</td></tr>`).join('')}
  <tr class="tt"><td>Total</td><td class="r">${nf(c.total.n)}</td><td class="r">${fmtInt(c.total.u)}</td><td class="r">${fmtEur(c.total.c)}</td></tr></tbody></table></div>
  <p class="sum">${pl(c.vendas, 'venda válida', 'vendas válidas')}${c.anuladas ? ` · ${pl(c.anuladas, 'venda anulada', 'vendas anuladas')} (não ${c.anuladas === 1 ? 'conta' : 'contam'})` : ''}</p>`;
}

/* ======================= NAVEGAÇÃO ======================= */
const R = ['registar', 'inicio', 'historico', 'numeros', 'mais', 'estatisticas', 'copias', 'consulta'];
let route = 'registar';
export function render() { ({ registar: drawReg, inicio: drawIni, historico: drawHist, numeros: drawNum, mais: drawMais, estatisticas: drawEst, copias: drawCopias, consulta: drawCons })[route](); }
function go(want) {
  const h = typeof want === 'string' ? want : location.hash.slice(1);
  route = R.includes(h) ? h : 'registar';
  if (typeof want === 'string') try { history.replaceState(null, '', '#' + route); } catch (_) {}
  const navR = route === 'estatisticas' || route === 'copias' || route === 'consulta' ? 'mais' : route;
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + route));
  document.querySelectorAll('nav.bar button').forEach(b => b.classList.toggle('on', b.dataset.v === navR));
  closeAll(); render(); $('main').scrollTop = 0;
}
let tT;
export function toast(t, labl, fn) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(t)}</span>${labl ? `<button class="lnk" id="t-act">${esc(labl)}</button>` : ''}`;
  el.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => el.classList.remove('on'), t.length > 80 ? 6500 : 4000);
  if (fn) $('#t-act').onclick = () => { fn(); el.classList.remove('on'); };
}
async function run(fn) {
  if (busy) return; busy = true;
  try { await fn(); } catch (e) { toast(e && e.message ? e.message : 'Ocorreu um erro.'); console.error(e); } finally { busy = false; }
}
export function onVisible() {
  const t = T();
  // Num dia novo, a data do sorteio volta a ter de ser escolhida (nunca é preenchida automaticamente).
  if (t !== lastDay) { lastDay = t; ajustarDia(); render(); }
  RA.outros().then(o => { if (o.livres.length !== porRecuperar.length) { porRecuperar = o.livres; if (route === 'registar') drawReg(); } }).catch(() => {});
}
export function showUpdate(fn) {
  const u = $('#upd'); u.hidden = false;
  // Só atualiza depois de o rascunho estar gravado.
  u.querySelector('button').onclick = async () => {
    if (saving) return;
    saveDraft();
    if (!(await RA.esvaziar()) && temConteudo()) { toast('Não foi possível guardar o rascunho. Guarde a edição em curso antes de atualizar.'); return; }
    fn();
  };
}

/* ======================= EVENTOS ======================= */
function bind() {
  $('#pad').addEventListener('mousedown', e => e.preventDefault());
  $('#app').addEventListener('click', ev => {
    const t = ev.target.closest('[data-act],[data-k]'); if (!t) return;
    if (t.dataset.k) { key(t.dataset.k); return; }
    const a = t.dataset.act, v = t.dataset.v;
    if (saving && a !== 'go') return; // enquanto grava, nada pode mudar a edição em curso
    switch (a) {
      case 'go': go(v); break;
      case 'ctx': tmp = { ...ctx }; openSheet(ctxSheet); break;
      case 'fnum': if (cur.edit >= 0) { if (emCurso()) { drawReg(); break; } newCur(); } cur.f = 'num'; setMsg(HINT); drawReg(); break;
      case 'funi': if (cur.num.length === 3 || cur.edit >= 0) { cur.f = 'uni'; setMsg('Agora as unidades.'); } else if (cur.num) { cur.num = cur.num.padStart(3, '0'); toUni(); } else { setMsg('Escreva primeiro o número.', 'e'); errF = 'num'; } drawReg(); break;
      case 'ln': { const i = +v; if (emCurso()) { drawReg(); break; } cur = { num: lines[i].numero, uni: '', f: 'uni', edit: i }; setMsg(`Novas unidades para ${lines[i].numero} (atuais: ${lines[i].unidades}).`, 'k'); drawReg(); break; }
      case 'ed-cancel': { const l = lines[cur.edit]; if (!l) break; newCur(); setMsg(`Alteração cancelada. O ${l.numero} mantém ${l.unidades} unid.`); drawReg(); break; }
      case 'rm': { const i = +v, lista = lines, l = lines.splice(i, 1)[0]; if (cur.edit === i) newCur(); else if (cur.edit > i) cur.edit--; setMsg(`${l.numero} removido.`); drawReg(); toast(`${l.numero} × ${l.unidades} removido`, 'Desfazer', () => desfazer(lista, i, l)); break; }
      case 'save': save(); break;
      case 'save-nova': if (saving || !stack.length) break; closeAll(); draftKey = uid(); save(); break;
      case 'desc': if (haPerda()) openSheet(descSheet); else descartar(); break;
      case 'desc-ok': if (stack.length) descartar(); break;
      case 'ra-ver': run(async () => { porRecuperar = (await RA.outros()).livres; closeAll(); openSheet(rascSheet); }); break;
      case 'ra-rec': run(async () => { await S.reload(); await recuperar(v); closeAll(); go('registar'); }); break;
      case 'ra-del': openSheet(() => rascDelSheet(v)); break;
      case 'ra-del-ok': run(async () => { const ok = await RA.apagarOutro(v); porRecuperar = (await RA.outros()).livres; back(); if (!porRecuperar.length) closeAll(); render(); toast(ok ? 'Rascunho descartado.' : 'Este rascunho está aberto noutra janela.'); }); break;
      case 'corr-ok': guardarCorr(+v); break;
      case 'corrigir': startCorr(v); break;
      case 'close': closeAll(); break;
      case 'back': back(); break;
      case 'c-today': tmp.data = T(); drawSheet(); break;
      case 'c-sid': if (corr) break; if (tmp.sid !== v) { tmp.sid = v; tmp.ds = ''; } drawSheet(); break;
      case 'c-dsug': if (corr) break; tmp.ds = v; drawSheet(); break;
      case 'c-ok': if (!validDate(tmp.ds)) { toast('Escolha a data do sorteio.'); break; } ctx = { data: tmp.data, sid: tmp.sid, ds: tmp.ds }; diaCtx = T(); inativoOk = tmp.sid; closeAll(); setMsg('Data e sorteio atualizados.', 'k'); drawReg(); break;
      case 'venda': openSheet(() => vendaSheet(v)); break;
      case 'talao': openSheet(() => talaoSheet(v)); break;
      case 'rawbt': {
        const x = st.V.find(y => y.id === v);
        if (!TL.podeImprimir(x)) { toast('As vendas anuladas não imprimem talão.'); break; }
        if (!/Android/i.test(navigator.userAgent)) { toast('A impressão pelo RawBT só funciona no telemóvel Android. Aqui, use «Imprimir ou guardar PDF».'); break; }
        if (rawbtLock) break;
        // Um envio por toque: o botão fica bloqueado 5 segundos (evita talões repetidos).
        const btnTxt = on => document.querySelectorAll('[data-act="rawbt"]').forEach(b => { b.disabled = on; b.textContent = on ? 'A enviar…' : 'Imprimir (RawBT)'; });
        rawbtLock = true; btnTxt(true);
        setTimeout(() => { rawbtLock = false; btnTxt(false); }, 5000);
        try { TL.imprimirRawBT(x); toast('Talão enviado para o RawBT.'); } catch (e) { toast(e.message); }
        break;
      }
      case 'print': {
        const x = st.V.find(y => y.id === v);
        if (!TL.podeImprimir(x)) { toast('As vendas anuladas não imprimem talão.'); break; }
        const pr = $('#print'); pr.innerHTML = TL.talaoHtml(x);
        // Página com 58 mm de largura e a altura exata do talão (mede o talão fora do ecrã).
        pr.style.cssText = 'display:block;position:absolute;left:-9999px;top:0;width:58mm';
        const mm = Math.ceil(pr.getBoundingClientRect().height * 25.4 / 96) + 6;
        pr.style.cssText = '';
        let pg = document.getElementById('pg-talao');
        if (!pg) { pg = document.createElement('style'); pg.id = 'pg-talao'; document.head.appendChild(pg); }
        pg.textContent = `@page{size:58mm ${mm}mm;margin:0}`;
        setTimeout(() => window.print(), 50); break;
      }
      case 'anular': case 'reativar': openSheet(() => confirmSheet(v, a)); break;
      case 'conf': run(async () => { const an = t.dataset.m === 'anular', mot = $('#c-mot').value; const x = an ? await S.anularVenda(v, mot) : await S.reativarVenda(v, mot); if (an && last === v) last = null; back(); render(); toast(`Venda ${x.codigo} ${an ? 'anulada' : 'reativada'}.`); }); break;
      case 'num': openSheet(() => numSheet(v)); break;
      case 'ip': ini.p = v; drawIni(); break;
      case 'hp': hi.p = v; histMax = 150; drawHist(); break;
      case 'hmore': hi.more = !hi.more; drawHist(); break;
      case 'hmax': histMax += 150; drawHistList(); break;
      case 'nsc': nu.sc = v; drawNum(); break;
      case 'nv': nu.view = v; drawNumBody(); break;
      case 'nc': nu.c = +v; drawNumBody(); break;
      case 'nonly': nu.only = !nu.only; nu.max = 60; drawNumBody(); break;
      case 'nmore': nu.max += 60; drawNumBody(); break;
      case 'ep': es.p = v; drawEst(); break;
      case 'eg': es.g = v; drawEst(); break;
      case 's-new': sf = { id: null, from: v }; openSheet(sorteioSheet); setTimeout(() => { const i = $('#s-nome'); if (i) i.focus(); }, 260); break;
      case 's-edit': sf = { id: v, from: 'mais' }; openSheet(sorteioSheet); break;
      case 's-save': run(async () => {
        const nome = $('#s-nome').value, obs = $('#s-obs').value, er = $('#s-err');
        try {
          if (sf.id) { const old = so(sf.id).nome, s = await S.alterarSorteio(sf.id, nome, obs); back(); render(); toast(old === s.nome ? 'Sorteio atualizado.' : `${old} passou a chamar-se ${s.nome}.`); }
          else { const s = await S.criarSorteio(nome, obs); if (sf.from === 'ctx') { tmp.sid = s.id; tmp.ds = ''; } back(); render(); toast(`Sorteio ${s.nome} criado.`); }
        } catch (e) { er.textContent = e.message; $('#s-nome').focus(); }
      }); break;
      case 's-tog': run(async () => {
        const s = so(v), ativo = !s.ativo; await S.ativarSorteio(v, ativo); let extra = '';
        if (!ativo && ctx.sid === v && !corr) { inativoOk = ''; ajustarCtx(); extra = temConteudo() ? ' A venda em curso mantém este tipo, mas terá de o confirmar antes de guardar.' : ` O registo passa a usar ${so(ctx.sid).nome}.`; }
        drawMais(); toast(ativo ? `${s.nome} reativado.` : `${s.nome} desativado: deixa de aparecer no registo, mas o histórico mantém-se.${extra}`);
      }); break;
      case 's-delask': openSheet(() => sDelSheet(v)); break;
      case 's-del': run(async () => { const n = so(v).nome; try { await S.eliminarSorteio(v); back(); drawMais(); toast(`Sorteio ${n} eliminado.`); } catch (e) { back(); toast(e.message); } }); break;
      case 'install': run(async () => { const p = APP.installPrompt; if (!p) return; p.prompt(); const c = await p.userChoice; APP.installPrompt = null; drawMais(); if (c.outcome === 'accepted') toast('Aplicação instalada. Use-a sempre a partir do ícone.'); }); break;
      case 'persist': run(async () => { const ok = await pedirPersistencia(true); drawMais(); toast(ok === true ? 'Armazenamento persistente concedido.' : 'O Chrome não concedeu o armazenamento persistente. Mantenha as cópias de segurança em dia.'); }); break;
      case 'bk-share': case 'bk-save': run(async () => { const f = await B.ficheiroJSON(); const ok = await entregar(f.nome, f.blob, a === 'bk-share', 'Cópia de segurança'); if (ok) { await B.marcarCopia(f.backup); render(); toast(`Cópia criada: ${f.nome}. Confirme que fica guardada fora do telemóvel.`); } }); break;
      case 'csv-share': case 'csv-save': run(async () => { const f = B.csv(); await entregar(f.nome, f.blob, a === 'csv-share', 'Exportação CSV'); toast(`CSV exportado: ${f.nome}`); }); break;
      case 'imp-pick': { const i = $('#imp-file'); i.value = ''; i.click(); break; }
      case 'imp-cancel': imp = null; drawCopias(); break;
      case 'imp-merge': run(async () => { const r = await B.importar(imp.dados, 'juntar'); depoisDeImportar(r); }); break;
      case 'imp-replace': run(async () => { const b = await edicoesEmCurso(); openSheet(b.aqui || b.abertos || b.livres ? () => bloqueioSheet(b) : replSheet); }); break;
      case 'imp-replace-ok': run(async () => {
        const b = await edicoesEmCurso(); if (b.aqui || b.abertos || b.livres) { back(); openSheet(() => bloqueioSheet(b)); return; }
        if (st.V.length || st.E.length || st.S.some(s => !s.predefinido)) { const f = await B.ficheiroJSON(); B.transferir(f.nome, f.blob); }
        const r = await B.importar(imp.dados, 'substituir');
        await B.marcarCopia({ contagens: { vendas: st.V.length } });
        closeAll(); last = null; depoisDeImportar(r);
      }); break;
      case 'upd': break;
    }
  });
  $('#app').addEventListener('change', ev => {
    const t = ev.target;
    switch (t.id) {
      case 'c-date': tmp.data = t.value || T(); drawSheet(); break;
      case 'c-ds': if (corr) break; tmp.ds = validDate(t.value) ? t.value : ''; drawSheet(); break;
      case 'i-sid': ini.sid = t.value; drawIni(); break;
      case 'i-a': ini.a = t.value; drawIni(); break;
      case 'i-b': ini.b = t.value; drawIni(); break;
      case 'h-sid': hi.sid = t.value; hi.k = ''; drawHist(); break;
      case 'h-k': hi.k = t.value; drawHist(); break;
      case 'h-mu': hi.mu = +t.value; drawHist(); break;
      case 'h-a': hi.a = t.value; drawHist(); break;
      case 'h-b': hi.b = t.value; drawHist(); break;
      case 'n-ed': nu.k = t.value; drawNum(); break;
      case 'n-sort': nu.sort = t.value; nu.max = 60; drawNumBody(); break;
      case 'e-sid': es.sid = t.value; drawEst(); break;
      case 'co-k': co.k = t.value; drawCons(); break;
      case 'e-a': es.a = t.value; drawEst(); break;
      case 'e-b': es.b = t.value; drawEst(); break;
    }
  });
  $('#app').addEventListener('input', ev => {
    const t = ev.target;
    if (t.id === 'c-mot' && corr && stack[stack.length - 1] === corrSheet) { corr.motivo = t.value; saveDraft(); }
    if (t.id === 'h-q') { hi.q = t.value; histMax = 150; drawHistList(); }
    if (t.id === 'n-q') { t.value = t.value.replace(/\D/g, '').slice(0, 3); nu.q = t.value; drawNumBody(); }
  });
  $('#imp-file').addEventListener('change', ev => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return;
    run(async () => {
      try { const r = await B.lerFicheiro(f); imp = { ...r, nome: f.name }; }
      catch (e) { imp = { ok: false, erros: [e.message], nome: f.name }; }
      drawCopias();
    });
  });
  document.addEventListener('keydown', ev => {
    if (route !== 'registar' || stack.length) return;
    if (ev.target.matches && ev.target.matches('input,select,textarea')) return;
    if (/^\d$/.test(ev.key)) { key(ev.key); ev.preventDefault(); }
    else if (ev.key === 'Backspace') { key('del'); ev.preventDefault(); }
    else if (ev.key === 'Enter') { if (ev.target.tagName === 'BUTTON' && !ev.target.closest('#pad')) return; key('ok'); ev.preventDefault(); }
  });
  addEventListener('hashchange', () => go());
  S.onExternalChange(() => { ajustarCtx(); render(); });
}
export async function init() {
  await loadDraft(); bind(); go();
  if (porRecuperar.length && !temConteudo()) openSheet(rascSheet);
  if (st.V.length) pedirPersistencia();
}
