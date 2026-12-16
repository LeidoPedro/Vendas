// Utilitários: datas locais (nunca UTC), formatação e escape de texto.
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return iso(d); };
export const today = () => iso(new Date());
export const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 86400000);

const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const WS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const MO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const dm = s => { const d = pd(s); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); };
export const dmy = s => dm(s) + '/' + s.slice(0, 4);
export const wdS = s => WS[pd(s).getDay()];
export const longD = s => {
  const d = pd(s), w = WD[d.getDay()], t = today();
  return (s === t ? 'Hoje' : s === add(t, -1) ? 'Ontem' : w[0].toUpperCase() + w.slice(1)) + ', ' + d.getDate() + ' de ' + MO[d.getMonth()] + (s.slice(0, 4) !== t.slice(0, 4) ? ' de ' + s.slice(0, 4) : '');
};
export const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
export const dt = t => dmy(iso(new Date(t))) + ' ' + hm(t);
export const tm = t => iso(new Date(t)) === today() ? hm(t) : dm(iso(new Date(t))) + ' ' + hm(t);
// Data DD-MM-AAAA (hora local) a partir de um momento em milissegundos, para o talão.
export const dataHifen = t => { const d = new Date(t); return pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear(); };
// Inteiro com milhares separados por espaço normal (a impressora não conhece o espaço especial do toLocaleString).
export const fmtInt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
// Euros a partir de cêntimos inteiros (BigInt), sem arredondamentos: 250n -> «2,50 €».
export const fmtEur = c => fmtInt(c / 100n) + ',' + String(c % 100n).padStart(2, '0') + ' €';
export const nf = n => Number(n).toLocaleString('pt-PT');
export const pl = (n, a, b) => nf(n) + ' ' + (n === 1 ? a : b);
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10));

// Regras de negócio dos números e unidades
export const NUM_RE = /^\d{3}$/;
export const validNum = n => typeof n === 'string' && NUM_RE.test(n) && n !== '000';
// Unidades: qualquer inteiro positivo, sem teto comercial. Só se exige que o número seja guardado com exatidão.
export const validUni = u => Number.isSafeInteger(u) && u > 0;
export const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(pd(s)) === s;
