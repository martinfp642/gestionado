// Modo directo (assets/directo.js): el sitio habla con las hojas del sistema anterior, sin conector.
// Se carga el archivo en una ventana mínima y su fetch se enruta al Google simulado.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { createFake } = require('./fake-google');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const CLAVES = ['clave-secreta-1', 'clave-secreta-2', 'clave-secreta-3'];
const HEAD = {
  Inventario: ['ID', 'Nombre', 'Cantidad', 'Estado', 'Categoria', 'Descripcion', 'Foto', 'Ubicacion', 'FotoUbicacion'],
  Categorias: ['ID', 'Nombre'],
  AltasBajas: ['ID', 'Fecha', 'Tipo', 'ElementoID', 'ElementoNombre', 'Cantidad', 'Motivo', 'Usuario'],
  Solicitudes: ['ID', 'Nombre', 'FechaInicio', 'FechaFin', 'FechaNecesaria', 'Materiales', 'MaterialesExtra', 'Docente', 'DocenteEmail', 'Estado', 'FotoPreparada', 'ObservacionesPreparador', 'Laboratorio', 'DocumentoPractica', 'ImagenesPractica'],
  Usuarios: ['ID', 'Nombre', 'Email', 'Password', 'Rol', 'Laboratorios'],
  Bitacora: ['ID', 'Fecha', 'Tipo', 'Practica', 'Items', 'Usuario', 'Observaciones', 'Preparador', 'Laboratorio'],
};
const STEM = 'hoja-stem-0123456789abcdef', BIO = 'hoja-bio-0123456789abcdef', BIT = 'hoja-bitacora-0123456789abcdef';

function setup() {
  const g = createFake();
  const mk = (id, name, sheets) => g.files.set(id, { id, name, mimeType: g.SHEET, parents: [], appProperties: {}, strict: true, sheets });
  mk(STEM, 'Inventario STEM', {
    Inventario: [HEAD.Inventario,
      ['i1', 'Dinamómetro', 12, 'Funcionamiento', 'Mecánica', 'De 5 N', 'https://drive.google.com/thumbnail?id=FOTOVIEJA0001&sz=w400', 'Estante 4', 'https://drive.google.com/thumbnail?id=UBIC0001&sz=w400', '{"Bueno":10,"Regular":1,"Fuera de servicio":1}'],
      ['i2', 'Multímetro', 5, 'Reparación', 'Electrónica', '', '', '', ''],
      ['i3', 'Péndulo roto', 0, 'Dado de baja', 'Mecánica', '', '', '', '']],
    Categorias: [HEAD.Categorias, ['c1', 'Mecánica'], ['c2', 'Electrónica'], ['c3', 'Óptica']],
    AltasBajas: [HEAD.AltasBajas, ['m1', 46000, 'Alta', 'i1', 'Dinamómetro', 12, 'Compra', 'Pía']],
    Solicitudes: [HEAD.Solicitudes,
      ['s1', 'Caída libre', 46100, 46101, '2026-03-19:1,2|2026-03-20:3', 'Dinamómetro × 2', '', 'Dani Docente', 'doc@prueba.example', 'Pendiente', '', '', 'STEM', '', ''],
      ['s2', 'Circuitos', '2026-04-01', '2026-04-02', '2026-04-01:5', 'Multímetro × 1', 'Cables', 'Olga', 'otra@prueba.example', 'Preparada', 'https://drive.google.com/thumbnail?id=PREP0001&sz=w400', 'Todo en la mesa 2', 'STEM', '', '']],
    Usuarios: [HEAD.Usuarios,
      ['u1', 'Pía Preparadora', 'Prep@prueba.example', CLAVES[0], 'Preparador', 'STEM'],
      ['u2', 'Dani Docente', 'doc@prueba.example', CLAVES[1], 'Docente', 'STEM,Bio-Química'],
      ['u3', 'Rita Reemplazo', 'lista@prueba.example', CLAVES[2], 'Preparador', 'STEM, Bio-Química']],
  });
  mk(BIO, 'Inventario Bio', { Inventario: [HEAD.Inventario, ['j1', 'Microscopio', 8, 'Funcionamiento', 'Óptica', '', '', '', '']], Categorias: [HEAD.Categorias, ['k1', 'Óptica']] });
  mk(BIT, 'Bitácora', { Bitacora: [HEAD.Bitacora, ['b1', 46050, 'Práctica Preparada', 'Caída libre', 'Dinamómetro', 'Dani', '', 'Pía', 'STEM'], ['b2', '2026-02-01', 'Mantenimiento', 'Limpieza de lentes', '', 'Bea', '', 'Bea', 'Bio-Química']] });
  const entry = { nombre: 'Laboratorios HCA', modo: 'directo', laboratorios: ['STEM', 'Bio-Química'], hojas: { STEM, 'Bio-Química': BIO, bitacora: BIT }, usuarios: STEM,
    miembros: { [sha('admin@prueba.example')]: { rol: 'Admin', laboratorios: ['STEM', 'Bio-Química'] }, [sha('lista@prueba.example')]: { rol: 'Docente', laboratorios: ['Bio-Química'] },
      [sha('solohash@prueba.example')]: { rol: 'Docente', laboratorios: ['Bio-Química'] }, [sha('sinhojas@prueba.example')]: { rol: 'Docente', laboratorios: ['STEM'] } } };
  const everyone = ['admin@prueba.example', 'prep@prueba.example', 'doc@prueba.example', 'lista@prueba.example', 'solohash@prueba.example', 'intruso@gmail.com'];
  g.state.acl = { [STEM]: everyone, [BIO]: everyone, [BIT]: everyone };
  const seen = []; // todo lo que Google le devuelve al sitio
  /** Una pestaña del navegador: su propia ventana, su almacenamiento y su cuenta de Google. */
  function tab(email) {
    const store = new Map(), win = { cuenta: email, prompts: [] };
    g.state.access['tok-' + email] = { aud: g.clientId, email };
    const ctx = { console, URL, TextEncoder, Date, Math, JSON, Promise, setTimeout, clearTimeout, crypto: crypto.webcrypto, encodeURIComponent, decodeURIComponent,
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
      google: { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: (p) => { win.prompts.push(p.prompt); win.scope = o.scope; Promise.resolve().then(() => (win.cuenta ? o.callback({ access_token: 'tok-' + win.cuenta, expires_in: 3600 }) : o.error_callback({ type: 'popup_failed_to_open' }))); } }) } } },
      fetch: async (url, opt = {}) => {
        let body = opt.body == null ? null : opt.body; if (body && (opt.headers['Content-Type'] || '').includes('json')) body = JSON.parse(body);
        const out = g.rest(opt.method || 'GET', url, body, opt.headers.Authorization); seen.push(JSON.stringify(out));
        return { ok: !out.error, status: out.error ? out.error.code : 200, json: async () => out };
      } };
    ctx.window = ctx; ctx.G = { cfg: { GOOGLE_CLIENT_ID: g.clientId, ROOT_FOLDER: 'Gestionado Archivos' } };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'directo.js'), 'utf8'), ctx);
    const cfg = ctx.G.directo.parse(entry), D = cfg && ctx.G.directo.create(cfg, 'hca');
    return { D, win, store, ctx, cfg };
  }
  const as = async (email) => { const t = tab(email); t.session = await t.D.signIn(true); return t; };
  const sheet = (id, n) => g.files.get(id).sheets[n];
  return { g, tab, as, sheet, entry, seen };
}
const plain = (o) => JSON.parse(JSON.stringify(o));
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('ficha: se valida y la ficha con conector sigue siendo otra cosa', () => {
  const { tab, entry } = setup(), { ctx, cfg } = tab('admin@prueba.example'), parse = ctx.G.directo.parse;
  assert.deepEqual(plain(cfg.labs), ['STEM', 'Bio-Química']);
  assert.deepEqual(plain(cfg.modules), { inventario: true, solicitudes: true, bitacora: true });
  assert.equal(parse({ d: 'AKfy', i: 'abc' }), null); // ficha con conector
  assert.equal(parse({ ...entry, hojas: { ...entry.hojas, STEM: '"><script>' } }), null);
  assert.equal(parse({ ...entry, laboratorios: [] }), null);
  assert.equal(parse({ ...entry, usuarios: 'corto' }), null);
  const raro = parse({ ...entry, miembros: { 'no-es-huella': { rol: 'Admin' }, [sha('x@y.uy')]: { rol: 'Jefe', laboratorios: ['STEM', 'Inventado'] } } });
  assert.deepEqual(plain(raro.members), { [sha('x@y.uy')]: { rol: 'Docente', labs: ['STEM'] } });
  // la ficha real del repositorio es válida y no guarda correos ni nombres
  const real = fs.readFileSync(path.join(__dirname, '..', 'instituciones.json'), 'utf8'), hca = parse(JSON.parse(real).hca);
  assert.equal(hca.name, 'Laboratorios HCA'); assert.equal(Object.keys(hca.members).length, 6);
  assert.equal(Object.values(hca.members).filter((m) => m.rol === 'Admin').length, 1);
  assert.doesNotMatch(real, /@/);
});

test('acceso: huella en la ficha, fila en «Usuarios» que manda, y quien no está no entra', async () => {
  const { g, tab, as } = setup();
  const admin = await as('admin@prueba.example'); // solo por huella
  assert.deepEqual(plain(admin.session.me), { email: 'admin@prueba.example', name: 'admin', role: 'Admin', labs: ['STEM', 'Bio-Química'] });
  assert.deepEqual(plain(admin.session.inst), { name: 'Laboratorios HCA', labs: ['STEM', 'Bio-Química'], modules: { inventario: true, solicitudes: true, bitacora: true } });
  assert.match(admin.win.scope, /auth\/spreadsheets .*auth\/drive\.file email$/);
  assert.deepEqual(admin.win.prompts, ['select_account']);
  const prep = await as('prep@prueba.example'); // solo en la hoja (y con mayúsculas en la hoja)
  assert.deepEqual(plain(prep.session.me), { email: 'prep@prueba.example', name: 'Pía Preparadora', role: 'Preparador', labs: ['STEM'] });
  const lista = await as('lista@prueba.example'); // en los dos lados: manda la hoja
  assert.deepEqual([lista.session.me.role, plain(lista.session.me.labs)], ['Preparador', ['STEM', 'Bio-Química']]);
  assert.deepEqual([(await as('solohash@prueba.example')).session.me.role, plain((await as('solohash@prueba.example')).session.me.labs)], ['Docente', ['Bio-Química']]);
  // no está en ningún lado
  const out = tab('intruso@gmail.com');
  await assert.rejects(out.D.signIn(true), (err) => err.code === 'denied' && /Tu cuenta intruso@gmail\.com no está habilitada/.test(err.message));
  assert.equal(out.D.remembered(), false);
  await assert.rejects(out.D.call('inv', 'STEM'), (err) => err.code === 'auth');
  // está habilitada pero nadie le compartió las hojas: se le dice qué pedir, con su dirección
  await assert.rejects(tab('sinhojas@prueba.example').D.signIn(true), (err) => err.code === 'share' && /compartan? con sinhojas@prueba\.example/.test(err.message));
  // una hoja suelta sin compartir: el mismo aviso al usarla
  g.state.acl[BIO] = ['admin@prueba.example'];
  await assert.rejects(lista.D.call('inv', 'Bio-Química'), (err) => err.code === 'share' && /lista@prueba\.example/.test(err.message));
  // correo sin verificar
  const dudosa = tab('doc@prueba.example'); g.state.access['tok-doc@prueba.example'].verified = false;
  await assert.rejects(dudosa.D.signIn(true), (err) => err.code === 'denied' && /no nos confirmó/.test(err.message));
});

test('sesión: se recuerda con una marca (nunca el token) y se renueva sola', async () => {
  const { g, as } = setup(), t = await as('prep@prueba.example');
  assert.equal(t.D.remembered(), true);
  assert.deepEqual([...t.store.entries()], [['gst-directo:hca', '1']]);
  // el token vence: Google responde 401, se pide otro sin preguntar y el pedido sale igual
  delete g.state.access['tok-prep@prueba.example']; g.state.access['tok-nuevo'] = { aud: g.clientId, email: 'prep@prueba.example' };
  const real = t.ctx.google.accounts.oauth2.initTokenClient;
  t.ctx.google.accounts.oauth2.initTokenClient = (o) => ({ requestAccessToken: (p) => { t.win.prompts.push(p.prompt); Promise.resolve().then(() => o.callback({ access_token: 'tok-nuevo', expires_in: 3600 })); } });
  assert.equal((await t.D.call('inv', 'STEM')).items.length, 2);
  assert.deepEqual(t.win.prompts, ['select_account', '']);
  // si no se puede renovar, la sesión se da por vencida
  delete g.state.access['tok-nuevo']; t.ctx.google.accounts.oauth2.initTokenClient = real; t.win.cuenta = '';
  await assert.rejects(t.D.call('inv', 'STEM'), (err) => err.code === 'auth');
  t.D.signOut(); assert.equal(t.D.remembered(), false);
});

test('permisos: rol y laboratorio se respetan en cada operación', async () => {
  const { as } = setup(), doc = await as('doc@prueba.example'), prep = await as('prep@prueba.example'), solo = await as('solohash@prueba.example');
  const no = (p, re) => assert.rejects(p, (err) => re.test(err.message));
  for (const [op, extra] of [['invSave', { item: { nombre: 'X', cantidad: 1, categoria: 'Mecánica' } }], ['invDelete', { id: 'i1' }], ['invImport', { rows: [] }], ['catSave', { name: 'Nueva' }], ['catDelete', { name: 'Óptica' }],
    ['movs', {}], ['movAdd', { id: 'i1', tipo: 'Alta', cantidad: 1, motivo: 'x' }], ['solReady', { id: 's1' }], ['bits', {}], ['bitSave', { bit: {} }], ['bitDelete', { id: 'b1' }]]) await no(doc.D.call(op, 'STEM', extra), /Tu rol no permite/);
  for (const op of ['users', 'userSave', 'userDelete']) { await no(doc.D.call(op), /Solo quien administra/); await no(prep.D.call(op), /Solo quien administra/); }
  await no(prep.D.call('inv', 'Bio-Química'), /No tenés acceso a ese laboratorio/);
  await no(solo.D.call('inv', 'STEM'), /No tenés acceso a ese laboratorio/);
  await no(prep.D.call('borrarTodo', 'STEM'), /Acción desconocida/);
  await no(prep.D.call('constructor', 'STEM'), /Acción desconocida/);
  assert.equal((await doc.D.call('inv', 'STEM')).items.length, 2); // el docente sí consulta el inventario
  // el docente ve solo sus solicitudes; quien prepara, todas las del laboratorio
  assert.deepEqual((await doc.D.call('sols', 'STEM')).sols.map((s) => s.id), ['s1']);
  assert.deepEqual((await prep.D.call('sols', 'STEM')).sols.map((s) => s.id), ['s2', 's1']);
});

test('inventario: lee la estructura anterior y escribe en las mismas columnas', async () => {
  const { g, as, sheet } = setup(), prep = await as('prep@prueba.example'), call = (op, extra) => prep.D.call(op, 'STEM', extra);
  const { items, cats } = await call('inv');
  assert.deepEqual(plain(cats), ['Mecánica', 'Electrónica', 'Óptica']);
  assert.deepEqual(plain(items[0]), { id: 'i1', nombre: 'Dinamómetro', cantidad: 12, estado: 'Funcionamiento', categoria: 'Mecánica', descripcion: 'De 5 N', ubicacion: 'Estante 4',
    foto: 'https://drive.google.com/thumbnail?id=FOTOVIEJA0001&sz=w400', bueno: 10, regular: 1, fuera: 1 }); // la foto del sistema anterior se sigue viendo
  assert.deepEqual([items[1].estado, items[1].bueno, items.length], ['Reparación', null, 2]); // «Dado de baja» no se lista
  // editar: misma fila, se conservan la foto y la foto de ubicación, la distribución va como JSON en la columna J
  await call('invSave', { item: { ...items[0], cantidad: 10, bueno: 9, regular: 1, fuera: 0, descripcion: '=HYPERLINK("http://x")' } });
  assert.deepEqual(sheet(STEM, 'Inventario')[1], ['i1', 'Dinamómetro', 10, 'Funcionamiento', 'Mecánica', '\'=HYPERLINK("http://x")', 'https://drive.google.com/thumbnail?id=FOTOVIEJA0001&sz=w400', 'Estante 4',
    'https://drive.google.com/thumbnail?id=UBIC0001&sz=w400', '{"Bueno":9,"Regular":1,"Fuera de servicio":0}']);
  assert.equal((await call('inv')).items[0].descripcion, '=HYPERLINK("http://x")'); // al leer vuelve el texto tal cual
  await assert.rejects(call('invSave', { item: { nombre: 'X', cantidad: 1, categoria: 'Inventada' } }), /categoría de la lista/);
  await assert.rejects(call('invSave', { item: { nombre: 'X', cantidad: 5, categoria: 'Óptica', bueno: 1, regular: 1, fuera: 1 } }), /suma/);
  await assert.rejects(call('invSave', { item: { id: 'no-existe', nombre: 'X', cantidad: 5, categoria: 'Óptica' } }), /No encontramos ese elemento/);
  // nuevo con foto: va al Drive de quien la sube, compartida por enlace, y se guarda como miniatura de Drive (formato anterior)
  const { id } = await call('invSave', { item: { nombre: 'Láser', cantidad: 3, categoria: 'Óptica', estado: 'Funcionamiento', ubicacion: '+arriba', foto: PNG } });
  const row = sheet(STEM, 'Inventario').at(-1), up = [...g.files.values()].find((f) => f.upload);
  assert.deepEqual(row, [id, 'Láser', 3, 'Funcionamiento', 'Óptica', '', `https://drive.google.com/thumbnail?id=${up.id}&sz=w400`, "'+arriba", '', '']);
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual([up.owner, up.shared], ['prep@prueba.example', { role: 'reader', type: 'anyone' }]);
  const dir = g.files.get(up.parents[0]), root = g.files.get(dir.parents[0]);
  assert.deepEqual([root.name, dir.name, root.parents], ['Gestionado Archivos', 'Laboratorio', ['root']]);
  assert.deepEqual(sheet(STEM, 'AltasBajas').at(-1).slice(2), ['Alta', id, 'Láser', 3, 'Alta inicial en el inventario', 'Pía Preparadora']);
  assert.match(sheet(STEM, 'AltasBajas').at(-1)[1], /^\d{4}-\d{2}-\d{2}$/);
  // quitar la foto
  await call('invSave', { item: { id, nombre: 'Láser', cantidad: 3, categoria: 'Óptica', foto: '' } });
  assert.equal(sheet(STEM, 'Inventario').at(-1)[6], '');
  // alta y baja de unidades: se busca la fila en el momento (otra persona pudo insertar filas mientras tanto)
  sheet(STEM, 'Inventario').splice(1, 0, ['i0', 'Recién agregado por otra persona', 1, 'Funcionamiento', 'Óptica', '', '', '', '']);
  assert.equal((await call('movAdd', { id: 'i1', tipo: 'Baja', cantidad: 4, motivo: '-rotura' })).cantidad, 6);
  assert.deepEqual([sheet(STEM, 'Inventario')[1][2], sheet(STEM, 'Inventario')[2][2], sheet(STEM, 'Inventario')[2][9]], [1, 6, '']);
  assert.deepEqual(sheet(STEM, 'AltasBajas').at(-1).slice(2), ['Baja', 'i1', 'Dinamómetro', 4, "'-rotura", 'Pía Preparadora']);
  await assert.rejects(call('movAdd', { id: 'i1', tipo: 'Baja', cantidad: 99, motivo: 'x' }), /solo hay 6/);
  const movs = (await call('movs')).movs;
  assert.deepEqual([movs.length, movs[0].motivo, movs[0].tipo, movs.at(-1).fecha, movs.at(-1).usuario], [3, '-rotura', 'Baja', '2025-12-09', 'Pía']); // 46000 es una fecha de Sheets
  // dar de baja: solo cambia el estado (como el sistema anterior) y queda el movimiento
  await call('invDelete', { id: 'i2' });
  assert.deepEqual(sheet(STEM, 'Inventario').find((r) => r[0] === 'i2').slice(1, 4), ['Multímetro', 5, 'Dado de baja']);
  assert.equal((await call('inv')).items.some((x) => x.id === 'i2'), false);
  // categorías
  await call('catSave', { name: 'Mecánica clásica', old: 'Mecánica' });
  assert.deepEqual([sheet(STEM, 'Categorias')[1], sheet(STEM, 'Inventario').find((r) => r[0] === 'i1')[4]], [['c1', 'Mecánica clásica'], 'Mecánica clásica']);
  await assert.rejects(call('catSave', { name: 'Óptica' }), /Ya existe/);
  await assert.rejects(call('catDelete', { name: 'Óptica' }), /Hay elementos/);
  await call('catDelete', { name: 'Electrónica' }); // la usaba solo un elemento dado de baja
  await call('catSave', { name: '@Nueva' });
  assert.deepEqual(sheet(STEM, 'Categorias').map((r) => r[1]), ['Nombre', 'Mecánica clásica', 'Óptica', "'@Nueva"]);
  assert.deepEqual(plain((await call('inv')).cats), ['Mecánica clásica', 'Óptica', '@Nueva']);
  // importar: actualiza por nombre, agrega lo nuevo y crea la categoría que falte
  const before = sheet(STEM, 'Inventario').length;
  assert.equal((await call('invImport', { rows: [{ nombre: 'dinamómetro', cantidad: '20', categoria: 'Mecánica clásica', estado: 'Funcionamiento' }, { nombre: 'Probeta', cantidad: '7', categoria: 'Vidrio' }, { nombre: '' }] })).count, 2);
  assert.deepEqual([sheet(STEM, 'Inventario').length, sheet(STEM, 'Inventario').find((r) => r[0] === 'i1')[2], sheet(STEM, 'Inventario').at(-1).slice(1, 5), sheet(STEM, 'Categorias').at(-1)[1]], [before + 1, 20, ['Probeta', 7, 'Funcionamiento', 'Vidrio'], 'Vidrio']);
  // todo se escribió con RAW
  assert.ok(g.state.requests.filter((r) => /sheets\.googleapis/.test(r.url) && r.method !== 'GET' && /values/.test(r.url)).every((r) => /valueInputOption=RAW/.test(r.url) || r.body.valueInputOption === 'RAW'));
});

test('solicitudes y bitácora: del pedido del docente a la práctica preparada, sin mandar correos', async () => {
  const { g, as, sheet } = setup(), doc = await as('doc@prueba.example'), prep = await as('prep@prueba.example');
  const viejas = (await prep.D.call('sols', 'STEM')).sols;
  assert.deepEqual(plain(viejas[1]), { id: 's1', fecha: '', lab: 'STEM', practica: 'Caída libre', desde: '2026-03-19', hasta: '2026-03-20', dias: '19/03/2026: 1ra, 2da\n20/03/2026: 3ra', materiales: 'Dinamómetro × 2', extra: '',
    docente: 'Dani Docente', correo: 'doc@prueba.example', estado: 'Pendiente', observaciones: '', preparador: '', foto: '' });
  assert.deepEqual([viejas[0].estado, viejas[0].foto, viejas[0].observaciones, viejas[0].desde], ['Preparada', 'https://drive.google.com/thumbnail?id=PREP0001&sz=w400', 'Todo en la mesa 2', '2026-04-01']);
  const sol = { practica: 'Ley de Ohm', desde: '2026-05-04', hasta: '2026-05-08', dias: 'Lunes: 1ra, 2da\nMiércoles: 3ra', materiales: 'Multímetro × 2', extra: '=cmd|x' };
  const r = await doc.D.call('solSave', 'STEM', { sol });
  assert.deepEqual(sheet(STEM, 'Solicitudes').at(-1), [r.id, 'Ley de Ohm', '2026-05-04', '2026-05-08', 'Lunes: 1ra, 2da | Miércoles: 3ra', 'Multímetro × 2', "'=cmd|x", 'Dani Docente', 'doc@prueba.example', 'Pendiente', '', '', 'STEM', '', '']);
  // no se manda nada: se devuelve un mailto: para quienes preparan en ese laboratorio (según «Usuarios»)
  assert.equal(r.mail, false); assert.equal(g.mails.length, 0);
  assert.equal(r.aviso.to, 2);
  assert.match(r.aviso.href, /^mailto:prep@prueba\.example,lista@prueba\.example\?subject=Nueva%20solicitud%20de%20pr%C3%A1ctica%3A%20Ley%20de%20Ohm&body=/);
  assert.match(decodeURIComponent(r.aviso.href), /Docente: Dani Docente\nPeríodo: 04\/05\/2026 a 08\/05\/2026\nDías y horas:\nLunes: 1ra, 2da\nMiércoles: 3ra/);
  await assert.rejects(doc.D.call('solSave', 'STEM', { sol: { ...sol, hasta: '2026-01-01' } }), /fechas/);
  await assert.rejects(doc.D.call('solSave', 'STEM', { sol: { ...sol, dias: '' } }), /al menos un día/);
  const mias = (await doc.D.call('sols', 'STEM')).sols;
  assert.deepEqual([mias.length, mias[0].dias, mias[0].extra], [2, 'Lunes: 1ra, 2da\nMiércoles: 3ra', '=cmd|x']);
  // quien prepara la marca lista, con foto: columnas J:L de esa fila y una entrada en la bitácora compartida
  const ok = await prep.D.call('solReady', 'STEM', { id: r.id, obs: 'En la mesa 3', foto: PNG });
  const row = sheet(STEM, 'Solicitudes').at(-1), up = [...g.files.values()].find((f) => f.upload);
  assert.deepEqual(row.slice(7, 13), ['Dani Docente', 'doc@prueba.example', 'Preparada', `https://drive.google.com/thumbnail?id=${up.id}&sz=w400`, 'En la mesa 3', 'STEM']);
  assert.deepEqual(sheet(BIT, 'Bitacora').at(-1).slice(2), ['Práctica Preparada', 'Ley de Ohm', 'Multímetro × 2', 'Dani Docente', 'En la mesa 3', 'Pía Preparadora', 'STEM']);
  assert.match(ok.aviso.href, /^mailto:doc@prueba\.example\?subject=Pr%C3%A1ctica%20preparada/); assert.equal(g.mails.length, 0);
  await assert.rejects(prep.D.call('solReady', 'STEM', { id: r.id }), /ya estaba/);
  await assert.rejects(prep.D.call('solReady', 'STEM', { id: 'nada' }), /No encontramos esa solicitud/);
  // bitácora: una hoja para todos, filtrada por laboratorio
  const bits = (await prep.D.call('bits', 'STEM')).bits;
  assert.deepEqual(bits.map((b) => [b.fecha.length, b.tipo, b.tarea]), [[10, 'Práctica preparada', 'Ley de Ohm'], [10, 'Práctica preparada', 'Caída libre']]);
  assert.equal(bits[1].fecha, '2026-01-28');
  const nb = await prep.D.call('bitSave', 'STEM', { bit: { fecha: '2026-06-01', tipo: 'Reparación', tarea: 'Cambio de fusible', responsable: 'Pía', items: 'Multímetro', observaciones: '' } });
  assert.deepEqual(sheet(BIT, 'Bitacora').at(-1), [nb.id, '2026-06-01', 'Reparación', 'Cambio de fusible', 'Multímetro', 'Pía', '', 'Pía Preparadora', 'STEM']);
  await prep.D.call('bitSave', 'STEM', { bit: { id: 'b1', fecha: '2026-01-29', tipo: 'Práctica preparada', tarea: 'Caída libre (2)', responsable: 'Dani' } });
  assert.deepEqual(sheet(BIT, 'Bitacora')[1], ['b1', '2026-01-29', 'Práctica Preparada', 'Caída libre (2)', '', 'Dani', '', 'Pía Preparadora', 'STEM']);
  await assert.rejects(prep.D.call('bitSave', 'STEM', { bit: { id: 'b2', fecha: '2026-01-29', tarea: 'x', responsable: 'y' } }), /No encontramos esa entrada/); // es de otro laboratorio
  await assert.rejects(prep.D.call('bitDelete', 'STEM', { id: 'b2' }), /No encontramos esa entrada/);
  await prep.D.call('bitDelete', 'STEM', { id: 'b1' });
  assert.deepEqual(sheet(BIT, 'Bitacora').map((x) => x[0]).slice(0, 2), ['ID', 'b2']);
});

test('pestañas que faltan: leer no crea nada; escribir las crea con los títulos del sistema anterior', async () => {
  const { as, sheet } = setup(), admin = await as('admin@prueba.example');
  assert.deepEqual(plain(await admin.D.call('movs', 'Bio-Química')), { movs: [] });
  assert.deepEqual(plain(await admin.D.call('sols', 'Bio-Química')), { sols: [] });
  assert.equal(sheet(BIO, 'AltasBajas'), undefined); assert.equal(sheet(BIO, 'Solicitudes'), undefined);
  await admin.D.call('movAdd', 'Bio-Química', { id: 'j1', tipo: 'Alta', cantidad: 2, motivo: 'Donación' });
  assert.deepEqual(sheet(BIO, 'AltasBajas')[0], HEAD.AltasBajas); assert.equal(sheet(BIO, 'AltasBajas').length, 2);
  await admin.D.call('solSave', 'Bio-Química', { sol: { practica: 'Células', desde: '2026-05-04', hasta: '2026-05-04', dias: 'Lunes: 1ra', materiales: 'Microscopio × 4' } });
  assert.deepEqual(sheet(BIO, 'Solicitudes')[0], HEAD.Solicitudes); assert.equal(sheet(BIO, 'Solicitudes')[1][12], 'Bio-Química');
});

test('usuarios: el Admin administra la lista y la columna Password no se pide ni se escribe nunca', async () => {
  const { g, as, sheet, seen } = setup(), admin = await as('admin@prueba.example'), prep = await as('prep@prueba.example'), doc = await as('doc@prueba.example');
  await doc.D.call('solSave', 'STEM', { sol: { practica: 'P', desde: '2026-05-04', hasta: '2026-05-04', dias: 'Lunes: 1ra', materiales: 'x' } });
  const { users, fijos, hojas } = await admin.D.call('users');
  assert.deepEqual(plain(users), [{ id: 'u1', nombre: 'Pía Preparadora', email: 'prep@prueba.example', rol: 'Preparador', labs: ['STEM'] }, { id: 'u2', nombre: 'Dani Docente', email: 'doc@prueba.example', rol: 'Docente', labs: ['STEM', 'Bio-Química'] },
    { id: 'u3', nombre: 'Rita Reemplazo', email: 'lista@prueba.example', rol: 'Preparador', labs: ['STEM', 'Bio-Química'] }]);
  assert.equal(fijos, 4);
  assert.deepEqual(plain(hojas), [{ label: 'Hoja de STEM', url: `https://docs.google.com/spreadsheets/d/${STEM}/edit` }, { label: 'Hoja de Bio-Química', url: `https://docs.google.com/spreadsheets/d/${BIO}/edit` }, { label: 'Bitácora', url: `https://docs.google.com/spreadsheets/d/${BIT}/edit` }]);
  // agregar: Password queda vacía
  await admin.D.call('userSave', null, { user: { nombre: 'Nico Nuevo', email: ' Nico@PRUEBA.example ', rol: 'Docente', labs: ['Bio-Química', 'Inventado'] } });
  const nuevo = sheet(STEM, 'Usuarios').at(-1);
  assert.deepEqual(nuevo.slice(1), ['Nico Nuevo', 'nico@prueba.example', '', 'Docente', 'Bio-Química']);
  g.state.acl[STEM].push('nico@prueba.example'); g.state.acl[BIO].push('nico@prueba.example');
  assert.deepEqual(plain((await as('nico@prueba.example')).session.me), { email: 'nico@prueba.example', name: 'Nico Nuevo', role: 'Docente', labs: ['Bio-Química'] });
  await assert.rejects(admin.D.call('userSave', null, { user: { nombre: 'Otro', email: 'nico@prueba.example', rol: 'Docente', labs: ['STEM'] } }), /Ya hay una persona/);
  await assert.rejects(admin.D.call('userSave', null, { user: { nombre: 'Otro', email: 'sin-arroba', rol: 'Docente', labs: ['STEM'] } }), /correo/);
  await assert.rejects(admin.D.call('userSave', null, { user: { nombre: 'Otro', email: 'o@prueba.example', rol: 'Docente', labs: [] } }), /al menos un laboratorio/);
  await assert.rejects(admin.D.call('userSave', null, { user: { nombre: 'Otro', email: 'o@prueba.example', rol: 'Jefe', labs: ['STEM'] } }), /rol/);
  // editar rol y laboratorios: la contraseña vieja de esa fila queda como estaba
  await admin.D.call('userSave', null, { user: { id: 'u2', nombre: '=Dani', email: 'doc@prueba.example', rol: 'Preparador', labs: ['Bio-Química'] } });
  assert.deepEqual(sheet(STEM, 'Usuarios')[2], ['u2', "'=Dani", 'doc@prueba.example', CLAVES[1], 'Preparador', 'Bio-Química']);
  assert.deepEqual(plain((await as('doc@prueba.example')).session.me), { email: 'doc@prueba.example', name: '=Dani', role: 'Preparador', labs: ['Bio-Química'] });
  // quitar
  await admin.D.call('userDelete', null, { id: 'u1' });
  assert.deepEqual(sheet(STEM, 'Usuarios').map((r) => r[0]).slice(0, 3), ['ID', 'u2', 'u3']);
  assert.deepEqual(sheet(STEM, 'Usuarios').map((r) => r[3]).slice(1, 3), [CLAVES[1], CLAVES[2]]);
  await assert.rejects(admin.D.call('userDelete', null, { id: 'u1' }), /No encontramos/);
  void prep;
  // ningún pedido tocó la columna D de «Usuarios», y Google nunca nos devolvió una contraseña
  const us = g.state.requests.filter((r) => /Usuarios!/.test(r.url) || (r.body && r.body.data && r.body.data.some((d) => /Usuarios!/.test(d.range))));
  assert.ok(us.length > 10);
  const ranges = us.flatMap((r) => [...r.url.matchAll(/Usuarios!([A-Z]+\d*(?::[A-Z]+\d*)?)/g)].map((m) => [r.method, m[1]]).concat(((r.body && r.body.data) || []).map((d) => [r.method, d.range.split('!')[1]])));
  for (const [method, a1] of ranges) {
    if (method === 'POST' && a1 === 'A:F') continue; // agregar una fila (se revisa abajo)
    assert.match(a1, /^(A:C|E:F|A:A|A\d+:C\d+|E\d+:F\d+)$/, 'rango inesperado: ' + a1);
  }
  const appends = us.filter((r) => /:append/.test(r.url));
  assert.equal(appends.length, 1); assert.ok(appends.every((r) => r.body.values.every((v) => v.length === 6 && v[3] === '')));
  assert.ok(seen.length > 20); assert.ok(CLAVES.every((c) => seen.every((s) => !s.includes(c))));
});

test('fórmulas: lo que empieza con = + - @ se guarda como texto', () => {
  const { tab } = setup(), safe = tab('admin@prueba.example').ctx.G.directo.safe;
  assert.deepEqual(['=1+1', '+598', '-3', '@usuario', 'normal', '', 12, 0, '\tx'].map(safe), ["'=1+1", "'+598", "'-3", "'@usuario", 'normal', '', 12, 0, "'\tx"]);
});
