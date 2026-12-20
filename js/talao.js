// Talão de venda para papel térmico de 58 mm (Go Infinity / Rongta RPP02N, 384 pontos, 32 colunas na Fonte A).
// Uma única montagem do talão (linhasTalao) serve para a pré-visualização, o PDF e a impressão por RawBT.
// O valor em euros é calculado aqui, na hora, e não é guardado em lado nenhum.
import { ed, so } from './store.js';
import { hm, dataHifen, fmtInt, fmtEur } from './util.js';

export const PRECO_CENTIMOS = 50n;   // 0,50 € por unidade, igual para todas as lotarias
export const COLUNAS = 32;           // Fonte A: 32 caracteres x 12 pontos = 384 pontos
const COLUNAS_DUPLA = 16;            // letra dupla (GS ! 0x11): 16 caracteres por linha
const TRACO = '-'.repeat(COLUNAS);

export const podeImprimir = v => !!v && v.estado === 'ativa';

// Parte um texto em linhas de no máximo w caracteres, cortando entre palavras.
function partir(texto, w) {
  const out = []; let cur = '';
  for (let p of String(texto).trim().split(/\s+/).filter(Boolean)) {
    while (p.length > w) { if (cur) { out.push(cur); cur = ''; } out.push(p.slice(0, w)); p = p.slice(w); }
    if (!p) continue;
    if (!cur) cur = p; else if (cur.length + 1 + p.length <= w) cur += ' ' + p; else { out.push(cur); cur = p; }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}
// Rótulo à esquerda e valor à direita; se não couberem os dois em 32 colunas, o valor passa para a linha seguinte.
const lr = (e, d, extra = {}) => e.length + 1 + d.length <= COLUNAS
  ? [{ t: e + d.padStart(COLUNAS - e.length), ...extra }]
  : [{ t: e, ...extra }, { t: d.padStart(COLUNAS), ...extra }];

// Linhas do talão: { t: texto, c: centrado, b: negrito, d: letra dupla }.
export function linhasTalao(v) {
  if (!podeImprimir(v)) throw new Error('As vendas anuladas não imprimem talão.');
  const e = ed(v.edicaoId), s = e && so(e.sorteioId);
  const L = [];
  for (const p of partir(s ? s.nome : '', COLUNAS_DUPLA)) L.push({ t: p, c: 1, b: 1, d: 1 });
  // Número do talão dentro do sorteio (tipo + data): gravado na venda ao guardá-la, igual em todas as reimpressões.
  if (v.talao) L.push({ t: 'TALÃO N.º ' + v.talao, c: 1 });
  L.push({ t: '' });
  // Data do sorteio associada à venda (tipo + data escolhidos no registo ou na última correção).
  L.push({ t: 'DATA DO SORTEIO', c: 1 });
  L.push({ t: e ? e.dataSorteio.split('-').reverse().join('-') : '', c: 1 });
  L.push({ t: '' });
  // Data e hora do registo original da venda (registadoEm): nunca a data ou hora atual.
  L.push({ t: 'DATA DE REGISTO', c: 1 });
  L.push({ t: dataHifen(v.registadoEm), c: 1 });
  L.push({ t: hm(v.registadoEm), c: 1 });
  L.push({ t: '' });
  L.push({ t: TRACO });
  // Tabela aprovada no teste 1: N.º (3) | UNIDADE termina na coluna 18 | VALOR termina na coluna 32.
  L.push({ t: 'N.º' + 'UNIDADE'.padStart(15) + 'VALOR'.padStart(14), b: 1 });
  let unidades = 0n, centimos = 0n;
  for (const l of v.linhas) {
    const u = BigInt(l.unidades), c = u * PRECO_CENTIMOS;
    unidades += u; centimos += c;
    const us = fmtInt(u), val = fmtEur(c);
    const esq = l.numero + (us.length < 15 ? us.padStart(15) : ' ' + us); // há sempre um espaço depois do número
    if (esq.length + 1 + val.length <= COLUNAS) L.push({ t: esq + val.padStart(COLUNAS - esq.length) });
    else { // valor demasiado comprido: passa para a linha de baixo, alinhado à direita
      L.push({ t: esq.length <= COLUNAS ? esq : l.numero + ' ' + fmtInt(u) });
      L.push({ t: val.padStart(COLUNAS) });
    }
  }
  L.push({ t: TRACO });
  L.push(...lr('NÚMEROS:', fmtInt(v.linhas.length)));
  L.push(...lr('UNIDADES:', fmtInt(unidades)));
  L.push(...lr('MONTANTE:', fmtEur(centimos), { b: 1 }));
  L.push({ t: TRACO });
  return L;
}

// Pré-visualização no ecrã e conteúdo do PDF (mesmas linhas do papel).
const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function talaoHtml(v) {
  return `<div class="tl">${linhasTalao(v).map(l => `<div class="${[l.c && 'c', l.b && 'b', l.d && 'd'].filter(Boolean).join(' ')}">${escH(l.t)}</div>`).join('')}</div>`;
}

/* ---------- ESC/POS ---------- */
// Metade superior (0x80-0xFF) da tabela CP858 (Multilingual Latin I + Euro), da tabela oficial.
// Validada na RPP02N no teste 3 de calibração (ESC t 19).
const CP858 = 'ÇüéâäàåçêëèïîìÄÅ' +
  'ÉæÆôöòûùÿÖÜø£Ø×ƒ' +
  'áíóúñÑªº¿®¬½¼¡«»' +
  '░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐' +
  '└┴┬├─┼ãÃ╚╔╩╦╠═╬¤' +
  'ðÐÊËÈ€ÍÎÏ┘┌█▄¦Ì▀' +
  'ÓßÔÒõÕµþÞÚÛÙýÝ¯´' +
  '­±‗¾¶§÷¸°¨·¹³²■ ';
const MAPA_CP858 = new Map([...CP858].map((c, i) => [c, 0x80 + i]));
// Conversão explícita Unicode -> CP858 (não depende da codificação do navegador).
// ASCII passa direto; acentos «decompostos» são juntados (NFC); o que a CP858 não tem sai como «?».
export function cp858(texto) {
  const out = [];
  for (const c of String(texto).normalize('NFC')) {
    const u = c.codePointAt(0);
    out.push(u >= 0x20 && u < 0x7f ? u : MAPA_CP858.get(c) ?? 0x3f);
  }
  return out;
}

const ESC = 0x1b, FS = 0x1c, GS = 0x1d, LF = 0x0a;
// Início aprovado nos testes: reinício, sequência B (FS . e depois ESC t 19), Fonte A, tamanho normal, espaçamento normal.
// Depois do ESC t 19 não se envia mais nenhum FS . (na RPP02N, isso volta a pôr a tabela CP437).
export const INICIO = [ESC, 0x40, FS, 0x2e, ESC, 0x74, 19, ESC, 0x21, 0x00, GS, 0x21, 0x00, ESC, 0x32, ESC, 0x61, 0];
export function escpos(v) {
  const b = [...INICIO];
  let al = 0, ng = 0, dp = 0;
  for (const l of linhasTalao(v)) {
    const a = l.c ? 1 : 0, n = l.b ? 1 : 0, d = l.d ? 0x11 : 0;
    if (a !== al) { b.push(ESC, 0x61, a); al = a; }
    if (n !== ng) { b.push(ESC, 0x45, n); ng = n; }
    if (d !== dp) { b.push(GS, 0x21, d); dp = d; }
    b.push(...cp858(l.t), LF);
  }
  if (ng) b.push(ESC, 0x45, 0);
  if (dp) b.push(GS, 0x21, 0);
  if (al) b.push(ESC, 0x61, 0);
  b.push(ESC, 0x64, 4);   // avança 4 linhas para cortar o papel
  return b;
}

// Endereço que o Chrome do Android entrega à aplicação RawBT (Bluetooth SPP para a impressora).
export function urlRawBT(bytes) {
  let s = ''; for (const x of bytes) s += String.fromCharCode(x);
  return 'intent:base64,' + btoa(s) + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
}
export function imprimirRawBT(v) {
  if (!podeImprimir(v)) throw new Error('As vendas anuladas não imprimem talão.');
  location.href = urlRawBT(escpos(v));
}
