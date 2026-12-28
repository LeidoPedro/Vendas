// Camada mínima sobre o IndexedDB: abertura, migrações e transações.
// Todas as escritas passam por run(): ou a transação completa, ou nada fica gravado.
export const DB_NAME = 'registo-vendas';
export const DB_VER = 1;
export const STORES = ['sorteios', 'edicoes', 'vendas', 'alteracoes', 'meta'];
let db = null;

export function open() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('Este navegador não permite guardar dados (IndexedDB indisponível).'));
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = e => {
      const d = r.result;
      // Migrações: cada versão nova acrescenta um bloco "if (e.oldVersion < N)". Nunca apagar dados aqui.
      if (e.oldVersion < 1) {
        d.createObjectStore('sorteios', { keyPath: 'id' });
        const ed = d.createObjectStore('edicoes', { keyPath: 'id' });
        ed.createIndex('sorteioId', 'sorteioId');
        const v = d.createObjectStore('vendas', { keyPath: 'id' });
        v.createIndex('dataVenda', 'dataVenda');
        v.createIndex('edicaoId', 'edicaoId');
        v.createIndex('codigo', 'codigo', { unique: true });
        v.createIndex('chave', 'chave', { unique: true });
        const a = d.createObjectStore('alteracoes', { keyPath: 'id' });
        a.createIndex('vendaId', 'vendaId');
        d.createObjectStore('meta', { keyPath: 'chave' });
      }
    };
    r.onsuccess = () => {
      db = r.result;
      // Se outra janela abrir uma versão mais recente da base de dados, esta fecha-se e recarrega.
      db.onversionchange = () => { db.close(); location.reload(); };
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('A aplicação está aberta noutra janela com uma versão antiga. Feche as outras janelas e tente de novo.'));
  });
}

export const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// Executa fn(stores) numa única transação. fn só deve aguardar pedidos do IndexedDB.
export async function run(names, mode, fn) {
  // «strict»: a escrita só é dada como concluída depois de o sistema a passar para o disco.
  const t = db.transaction(names, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
  const s = {};
  for (const n of names) s[n] = t.objectStore(n);
  const done = new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Operação cancelada.'));
  });
  let out;
  try { out = await fn(s, t); }
  catch (e) { try { t.abort(); } catch (_) { /* já terminada */ } await done.catch(() => {}); throw e; }
  await done;
  return out;
}

export const getAll = name => run([name], 'readonly', s => req(s[name].getAll()));
