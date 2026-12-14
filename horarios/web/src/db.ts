// Los proyectos se guardan en este navegador (IndexedDB). No salen de la computadora.
import type { Project } from './modelo';
const open = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('gestionado-horarios', 1); r.onupgradeneeded = () => { r.result.createObjectStore('proyectos', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => { const t = db.transaction('proyectos', mode), q = fn(t.objectStore('proyectos')); t.oncomplete = () => { db.close(); res(q.result); }; t.onerror = () => { db.close(); rej(t.error); }; });
}
export const dbAll = () => run<Project[]>('readonly', (s) => s.getAll());
export const dbPut = (p: Project) => run('readwrite', (s) => s.put(p));
export const dbDel = (id: string) => run('readwrite', (s) => s.delete(id));
