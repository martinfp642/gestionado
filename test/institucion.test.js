const test = require('node:test');
const assert = require('node:assert');
const { createFake } = require('./fake-google');

// Arma «Gestionado Archivos/Institución/<hoja>» como la deja el panel, con tres miembros.
function setup(modules = { inventario: true, solicitudes: true, bitacora: true }) {
  const g = createFake(), F = 'https://www.googleapis.com/drive/v3/files';
  const root = g.rest('POST', F, { name: 'Gestionado Archivos', mimeType: g.FOLDER }).id;
  const dir = g.rest('POST', F, { name: 'Institución', mimeType: g.FOLDER, parents: [root] }).id;
  const i = g.rest('POST', F, { name: 'Colegio', mimeType: g.SHEET, parents: [dir] }).id;
  g.files.get(i).sheets = {
    _gestionado: [[JSON.stringify({ type: 'inst', name: 'Colegio HCA', labs: ['STEM', 'Bio-Química'], modules })]],
    Miembros: [['Correo', 'Nombre', 'Rol', 'Laboratorios'], ['prep@hca.edu.uy', 'Pía Preparadora', 'Preparador', 'STEM'], ['Doc@hca.edu.uy', 'Dani Docente', 'Docente', 'STEM, Bio-Química'], ['otra@hca.edu.uy', 'Olga', 'Docente', 'Bio-Química']],
  };
  const login = (email, aud = g.clientId) => { g.state.tokens['cred-' + email] = { aud, email, email_verified: 'true' }; return g.script({ a: 'instLogin', i, credential: 'cred-' + email }); };
  const as = (email) => { const t = login(email).t; return (op, lab, extra) => g.script({ a: 'lab', t, op, lab, ...extra }); };
  return { g, i, login, as, sheet: (n) => g.files.get(i).sheets[n] };
}

test('acceso: solo entran correos habilitados, con un inicio de sesión emitido para Gestionado', () => {
  const { g, i, login } = setup();
  assert.equal(g.script({ a: 'instPublic', i }).name, 'Colegio HCA');
  const doc = login('doc@hca.edu.uy');
  assert.equal(doc.ok, true);
  assert.deepEqual([doc.me.role, doc.me.labs], ['Docente', ['STEM', 'Bio-Química']]);
  assert.equal(login('duena@example.com').me.role, 'Admin'); // la dueña del conector administra siempre
  const out = login('intruso@gmail.com');
  assert.deepEqual([out.ok, out.code], [false, 'auth']);
  assert.equal(login('doc@hca.edu.uy', 'otro-sitio.apps.googleusercontent.com').ok, false); // token emitido para otro sitio
  assert.equal(g.script({ a: 'instLogin', i, credential: 'inventada' }).ok, false);
  assert.equal(g.script({ a: 'lab', t: 'no-existe', op: 'inv', lab: 'STEM' }).code, 'auth');
});

test('permisos: el rol, el laboratorio y los módulos se respetan en cada pedido', () => {
  const { g, i, as, sheet } = setup({ inventario: true, solicitudes: false, bitacora: true });
  const doc = as('doc@hca.edu.uy'), prep = as('prep@hca.edu.uy');
  assert.equal(prep('catSave', 'STEM', { name: 'Óptica' }).ok, true);
  assert.equal(doc('inv', 'STEM').ok, true);
  assert.match(doc('invSave', 'STEM', { item: { nombre: 'Lupa', cantidad: 2, categoria: 'Óptica' } }).error, /rol/);
  assert.match(doc('bits', 'STEM').error, /rol/);
  assert.match(prep('inv', 'Bio-Química').error, /laboratorio/);
  assert.match(doc('sols', 'STEM').error, /módulo/);
  // quitar a alguien de la lista corta su sesión en el acto
  sheet('Miembros').splice(2, 1);
  assert.equal(doc('inv', 'STEM').code, 'auth');
});

test('inventario: alta, edición, movimientos, categorías y baja', () => {
  const { as, sheet, g } = setup();
  const prep = as('prep@hca.edu.uy');
  prep('catSave', 'STEM', { name: 'Mecánica' });
  assert.match(prep('invSave', 'STEM', { item: { nombre: 'Péndulo', cantidad: 4, categoria: 'Inexistente' } }).error, /categoría/);
  assert.match(prep('invSave', 'STEM', { item: { nombre: 'Péndulo', cantidad: 4, categoria: 'Mecánica', bueno: 1, regular: 1, fuera: 1 } }).error, /suma/);
  const id = prep('invSave', 'STEM', { item: { nombre: '=Péndulo', cantidad: 4, categoria: 'Mecánica', ubicacion: 'Estante 3', bueno: 3, regular: 1, fuera: 0,
    foto: 'data:image/jpeg;base64,' + Buffer.from('foto').toString('base64') } }).id;
  let it = prep('inv', 'STEM').items[0];
  assert.deepEqual([it.nombre, it.cantidad, it.bueno, it.ubicacion], ['=Péndulo', 4, 3, 'Estante 3']);
  assert.match(it.foto, /^https:\/\/drive\.google\.com\/thumbnail\?id=/);
  assert.equal([...g.files.values()].filter((f) => f.shared).length, 1);
  // editar sin tocar la foto la conserva
  prep('invSave', 'STEM', { item: { id, nombre: 'Péndulo simple', cantidad: 4, categoria: 'Mecánica', foto: it.foto } });
  assert.equal(prep('inv', 'STEM').items[0].foto, it.foto);
  assert.match(prep('movAdd', 'STEM', { id, tipo: 'Baja', cantidad: 9, motivo: 'Rotura' }).error, /solo hay 4/);
  assert.equal(prep('movAdd', 'STEM', { id, tipo: 'Baja', cantidad: 1, motivo: 'Rotura' }).cantidad, 3);
  assert.equal(prep('movAdd', 'STEM', { id, tipo: 'Alta', cantidad: 5, motivo: 'Compra' }).cantidad, 8);
  assert.deepEqual(prep('movs', 'STEM').movs.map((m) => [m.tipo, m.cantidad]), [['Alta', 5], ['Baja', 1], ['Alta', 4]]);
  // renombrar una categoría actualiza los elementos; no se elimina si está en uso
  assert.equal(prep('catSave', 'STEM', { name: 'Mecánica clásica', old: 'Mecánica' }).ok, true);
  assert.equal(prep('inv', 'STEM').items[0].categoria, 'Mecánica clásica');
  assert.match(prep('catDelete', 'STEM', { name: 'Mecánica clásica' }).error, /usan/);
  // importar: actualiza por nombre y crea lo nuevo (con su categoría)
  assert.equal(prep('invImport', 'STEM', { rows: [{ nombre: 'péndulo simple', cantidad: 10, categoria: 'Mecánica clásica' }, { nombre: 'Multímetro', cantidad: 2, categoria: 'Electrónica' }] }).count, 2);
  const inv = prep('inv', 'STEM');
  assert.deepEqual(inv.items.map((x) => [x.nombre, x.cantidad]), [['Péndulo simple', 10], ['Multímetro', 2]]);
  assert.deepEqual(inv.cats, ['Mecánica clásica', 'Electrónica']);
  // dar de baja lo saca de la lista pero queda en la hoja
  assert.equal(prep('invDelete', 'STEM', { id }).ok, true);
  assert.deepEqual(prep('inv', 'STEM').items.map((x) => x.nombre), ['Multímetro']);
  assert.equal(sheet('Inventario')[1][4], 'Dado de baja');
  // otro laboratorio no ve nada de esto
  assert.equal(as('otra@hca.edu.uy')('inv', 'Bio-Química').items.length, 0);
});

test('solicitudes y bitácora: el docente pide, el preparador prepara y quedan avisados', () => {
  const { as, g } = setup();
  const doc = as('doc@hca.edu.uy'), prep = as('prep@hca.edu.uy'), otra = as('otra@hca.edu.uy');
  const sol = { practica: 'Péndulo simple', desde: '2027-03-01', hasta: '2027-03-05', dias: 'Lunes 1 de marzo: 1ra, 2da', materiales: 'Péndulo (4)', extra: '' };
  assert.match(doc('solSave', 'STEM', { sol: { ...sol, desde: '2027-03-09' } }).error, /fechas/);
  assert.match(doc('solSave', 'STEM', { sol: { ...sol, dias: '' } }).error, /día/);
  const made = doc('solSave', 'STEM', { sol });
  assert.equal(made.mail, true);
  assert.deepEqual([g.mails[0].to, g.mails[0].cc], ['prep@hca.edu.uy', 'doc@hca.edu.uy']);
  otra('solSave', 'Bio-Química', { sol: { ...sol, practica: 'Titulación' } });
  // cada docente ve solo las suyas; el preparador, todas las de su laboratorio
  assert.deepEqual(doc('sols', 'STEM').sols.map((s) => [s.practica, s.estado]), [['Péndulo simple', 'Pendiente']]);
  assert.equal(doc('sols', 'Bio-Química').sols.length, 0);
  assert.equal(prep('sols', 'STEM').sols.length, 1);
  assert.match(doc('solReady', 'STEM', { id: made.id }).error, /rol/);
  assert.equal(prep('solReady', 'STEM', { id: made.id, obs: 'Quedó en la mesa 2' }).mail, true);
  assert.match(prep('solReady', 'STEM', { id: made.id }).error, /ya estaba/);
  assert.equal(g.mails.length, 2); // la de Bio-Química no tiene preparador asignado: no hay a quién avisar
  assert.equal(g.mails[1].to, 'doc@hca.edu.uy');
  assert.match(g.mails[1].body, /mesa 2/);
  assert.deepEqual(doc('sols', 'STEM').sols.map((s) => [s.estado, s.preparador]), [['Preparada', 'Pía Preparadora']]);
  // preparar deja una entrada automática en la bitácora; también se cargan a mano, se editan y se borran
  const auto = prep('bits', 'STEM').bits;
  assert.deepEqual(auto.map((b) => [b.tipo, b.tarea]), [['Práctica preparada', 'Péndulo simple']]);
  const id = prep('bitSave', 'STEM', { bit: { fecha: '2027-03-02', tipo: 'Mantenimiento', tarea: 'Calibrar balanzas', responsable: 'Pía' } }).id;
  prep('bitSave', 'STEM', { bit: { id, fecha: '2027-03-02', tipo: 'Mantenimiento', tarea: 'Calibrar balanzas y pesas', responsable: 'Pía' } });
  assert.ok(prep('bits', 'STEM').bits.some((b) => b.tarea === 'Calibrar balanzas y pesas'));
  prep('bitDelete', 'STEM', { id });
  assert.equal(prep('bits', 'STEM').bits.length, 1);
});
