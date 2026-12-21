// IT: importación de las planillas anteriores, filas de la base y comprobantes.
const test = require('node:test'), assert = require('node:assert');
const D = require('../assets/it-datos.js');

test('filas: ida y vuelta, y las fórmulas quedan como texto', () => {
  const o = { ID: 'e1', Nombre: '=HYPERLINK("x")', Estado: 'Guardado', Notas: '+598' };
  const row = D.toRow('Equipos', o); assert.equal(row.length, 20); assert.equal(row[2][0], "'");
  const back = D.fromRows('Equipos', [D.keys('Equipos'), row, ['', 'sin id']]); assert.equal(back.length, 1); assert.equal(back[0].Nombre, o.Nombre); assert.equal(back[0]._n, 2); assert.equal(back[0].Notas, '+598');
  assert.equal(D.range('Equipos', 7), 'Equipos!A7:T7'); assert.equal(D.range('Cuentas'), 'Cuentas!A1:F');
});
test('importa las planillas anteriores sin pedir contraseñas', () => {
  assert.deepEqual(D.SOURCES.servidor, ['Usuarios!A1:C400']); assert.ok(D.SOURCES.impresoras.every((r) => /!A1:B400$|!E1:E400$/.test(r)));
  const r = D.importAll({
    distribucion: [[['Grado', 'Esp', 'Ing', 'Salón', 'Cargador', 'Estado', 'Historial', 'HDMI', 'edificio'], ['1ºA', 'Ana', 'Bea', 6, 'SI', 'Guardada', '', '', 'casona '], ['', '', '', '', '', '']],
      [['Ubicación', 'Grupo', 'Salón', 'Estado', 'Cargador', 'Historial', 'HDMI'], ['Piso de arriba', '2°1', 26, 'En el salón', 'En el salón'], ['', '1°2', 24, 'En Reparación', '']],
      [['Nombre', 'IP'], ['Impresora Toshiba - Biblioteca', '192.168.1.22', '', '', '', 'SERIE1'], ['PC X', '192.168.1.30', '', '', '', '', '123 456', 'AA:BB', 'RRHH']]],
    gestion: [[['ComputerName'], ['Recepción', 'Windows 11', '', '', '', '', 'i5', '', '', '', '7,8', 'ACME', 'H510', '', '', '', '', '446', '', 'F4:B5', '192.168.1.55', 'Ethernet']]],
    accessPoints: [[['Nombre'], ['Sec_PB_AP2', 'AP15', 'Secundaria', 'Planta baja', 'e8:26', 'Misma red', 'CNM1', 'R2X', '3.3']]],
    aires: [[['Salón'], ['20', 'Bandejas', 'PANABOX', 'OK', 'TRUE', 'Karina', 'K-1028E', '180', '', '108'], ['17', 'Entrepiso', 'GREE', 'ROTO', 'TRUE', '']], [['Salón'], ['7', 'Casona', 'Everest', '1', 'Primaria', 'PANABOX']], [['Salón'], ['20', 'Bandejas', '', 'ROTO', 'TRUE'], ['99', 'Otro', 'LG', 'OK']]],
    impresoras: [[['Usuario', 'Nombre de usuario'], ['Ana Sosa', 'asosa'], ['Luis', 'lpaz']], [['emails'], ['ana@prueba.example'], ['no es mail']]],
    servidor: [[['Nombre', 'Apellido', 'Usuario'], ['Ana', 'Sosa', 'asosa']]],
  }, '2026-12-15 10:00');
  assert.equal(r.Equipos.length, 4); assert.equal(r.Equipos[0].Estado, 'Guardado'); assert.equal(r.Equipos[0].Responsable, 'Ana / Bea'); assert.equal(r.Equipos[0]['Ubicación'], 'casona');
  assert.equal(r.Equipos[2]['Ubicación'], 'Piso de arriba'); assert.equal(r.Equipos[2].Estado, 'En reparación'); assert.equal(r.Equipos[3].Tipo, 'Computadora de gestión'); assert.equal(r.Equipos[3].IP, '192.168.1.55');
  assert.equal(r.Red.length, 3); assert.equal(r.Red[0].Tipo, 'Impresora'); assert.equal(r.Red[1].AnyDesk, '123 456'); assert.equal(r.Red[2].Tipo, 'Access point');
  assert.equal(r.Salones.length, 4); const s20 = r.Salones.find((x) => x['Salón'] === '20'); assert.equal(s20['Aire estado'], 'OK'); assert.equal(s20['Televisor estado'], 'Roto'); assert.match(s20['Códigos'], /Brilliant 180 · Panabox 108/);
  assert.equal(r.Cuentas.length, 3); assert.equal(r.Cuentas[0].Correo, 'ana@prueba.example'); assert.equal(r.Cuentas[1].Correo, '');
  assert.equal(new Set([...r.Equipos, ...r.Red, ...r.Salones, ...r.Cuentas].map((x) => x.ID)).size, 14);
});
test('comprobantes y mensaje para Gmail', () => {
  const m = { ID: 'mabc1x9k2', Fecha: '2026-12-15 10:05', Tipo: 'Entrega', Equipo: 'Ceibal 7°1', Persona: 'Ana Sosa', Accesorios: 'Cargador', 'Estado del equipo': 'Bueno', Observaciones: '', 'Registró': 'it@prueba.example' };
  const r = D.receipt(m, 'HCA'); assert.equal(D.receiptNo(m), 'E-20261215-X9K2'); assert.match(r.subject, /Comprobante de entrega E-20261215-X9K2 · Ceibal 7°1/); assert.match(r.text, /Hola Ana Sosa:/); assert.match(r.text, /propiedad de la institución/); assert.doesNotMatch(r.text, /Observaciones/);
  const d = D.receipt(Object.assign({}, m, { Tipo: 'Devolución', Observaciones: 'Falta el cargador' }), 'HCA'); assert.match(d.subject, /devolución D-/); assert.match(d.text, /deja de estar a tu cargo/); assert.match(d.text, /Falta el cargador/);
  const raw = Buffer.from(D.mime('ana@prueba.example', r.subject, r.text).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.match(raw, /^To: ana@prueba\.example\r\nSubject: =\?UTF-8\?B\?/); const body = Buffer.from(raw.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8'); assert.equal(body, r.text);
  assert.throws(() => D.mime('ana@prueba.example\r\nBcc: otro@x.example', 'a', 'b')); assert.throws(() => D.mime('a b@c.d', 'a', 'b'));
});
test('registro por año: quién entregó y quién recibió, también sin entrega anotada', () => {
  const mv = (ID, Fecha, Tipo, EquipoID, Persona, who, year) => ({ ID, Fecha, Tipo, EquipoID, Equipo: 'Ceibal ' + EquipoID, Persona, 'Registró': who, 'Año': year || '' });
  const movs = [mv('1', '2026-03-02 08:00', 'Entrega', 'a', 'Ana', 'it1', '2026'), mv('2', '2026-12-10 12:00', 'Devolución', 'a', 'Ana', 'it2', '2026'), mv('3', '2026-12-11 09:00', 'Devolución', 'b', 'Luis', 'it2', '2026'),
    mv('4', '2026-12-14 09:00', 'Entrega', 'a', 'Eva', 'it1', '2027'), mv('5', '2025-03-01 09:00', 'Entrega', 'c', 'Leo', 'it1')];
  const r = D.yearRows(movs, '2026'); assert.equal(r.length, 2);
  assert.equal(r[0].entrega['Registró'], 'it1'); assert.equal(r[0].devolucion['Registró'], 'it2'); assert.equal(r[1].entrega, null); assert.equal(r[1].persona, 'Luis');
  const n = D.yearRows(movs, '2027'); assert.equal(n.length, 1); assert.equal(n[0].devolucion, null); assert.equal(D.yearRows(movs, 2025)[0].persona, 'Leo');
  assert.match(D.receipt(Object.assign({ Accesorios: '', Observaciones: '' }, movs[0]), 'HCA').text, /Año lectivo: 2026/);
});
test('script de IP fija: una computadora, solo ASCII y con los datos validados', () => {
  const sc = D.ipScript({ Nombre: "Dirección'; Remove-Item C:\\ -Recurse #", IP: ' 192.168.1.54 ', MAC: 'f4:b5:20:5c:df:65' }, { puerta: '', prefijo: '99', dns1: 'x', dns2: '' });
  assert.equal(sc.ip, '192.168.1.54'); assert.equal(sc.mac, 'F4B5205CDF65'); assert.deepEqual(sc.net, { prefijo: '24', puerta: '192.168.1.1', dns1: '192.168.1.1', dns2: '' });
  assert.match(sc.name, /^ip-fija-direccion-remove-item-c-recurse\.bat$/); assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(sc.text), 'ASCII'); assert.ok(!/[^\r]\n/.test(sc.text), 'CRLF');
  assert.match(sc.text, /\$nombre = 'Direccion Remove-Item C -Recurse'\r\n\$ip = '192\.168\.1\.54'\r\n\$prefijo = 24\r\n\$puerta = '192\.168\.1\.1'\r\n\$dns = @\('192\.168\.1\.1'\)\r\n\$mac = 'F4B5205CDF65'/);
  assert.ok(sc.text.startsWith('@echo off\r\n')); assert.equal(sc.text.split('#GST-PS').length, 3); assert.ok(sc.text.lastIndexOf('#GST-PS') > sc.text.indexOf('exit /b\r\n\r\n') - 1);
  const ps = sc.text.slice(sc.text.lastIndexOf('#GST-PS')); assert.ok(!/\bpause\b|^echo/m.test(ps)); assert.match(ps, /New-NetIPAddress -InterfaceIndex \$a\.ifIndex -IPAddress \$ip -PrefixLength \$prefijo -DefaultGateway \$puerta/);
  for (const [a, b] of [['{', '}'], ['(', ')']]) assert.equal(ps.split(a).length, ps.split(b).length, 'balance ' + a);
  assert.throws(() => D.ipScript({ Nombre: 'x', IP: '192.168.1.300' })); assert.throws(() => D.ipScript({ Nombre: 'x', IP: '' }));
  assert.equal(D.ipv4('10.0.0.5; calc'), ''); assert.equal(D.mac('zz'), '');
  const d = D.dhcpScript(); assert.match(d.text, /-Dhcp Enabled/); assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(d.text));
});
test('equipos por salón: agrupa, cuenta guardados y cargadores, y no usa el grupo', () => {
  const E = (Nombre, salon, Estado, Cargador) => ({ ID: Nombre, Nombre, 'Salón': salon, Estado, Cargador });
  const r = D.rooms([E('B', '10', 'Guardado', 'Sí'), E('A', '10', 'En el salón', 'No'), E('C', '2', 'Entregado', ''), E('D', '', 'Guardado', 'En el salón'), E('Z', '10', 'De baja', '')]);
  assert.deepEqual(r.map((x) => x.room), ['2', '10', '']); assert.deepEqual(r[1].items.map((x) => x.Nombre), ['A', 'B']);
  assert.deepEqual([r[1].total, r[1].stored, r[1].inRoom, r[1].other, r[1].noCharger, r[1].unknown], [2, 1, 1, 0, 1, 0]); assert.equal(r[0].other, 1); assert.equal(r[0].unknown, 1);
  assert.equal(D.charger('si'), 'si'); assert.equal(D.charger('En el salón'), 'si'); assert.equal(D.charger('No tiene'), 'no'); assert.equal(D.charger('Falta'), 'no'); assert.equal(D.charger(' '), '');
  assert.ok(D.TABLES.Equipos.cols.find((c) => c.k === 'Grupo').hide); assert.ok(D.keys('Equipos').includes('Grupo'));
});
test('los equipos nombrados por el grupo pasan a llamarse por el salón, y solo esos', () => {
  const r = D.renameByRoom([{ ID: 'a', Nombre: 'Ceibal 1ºA', Grupo: '1ºA', 'Salón': '6' }, { ID: 'b', Nombre: 'ceibal  2°b', Grupo: '2°B', 'Salón': 10 }, { ID: 'c', Nombre: 'Ceibal 3ºA', Grupo: '3ºA', 'Salón': '' },
    { ID: 'd', Nombre: 'Carrito azul', Grupo: '4ºA', 'Salón': '8' }, { ID: 'e', Nombre: 'Ceibal salón 24', Grupo: '1°2', 'Salón': '24' }, { ID: 'f', Nombre: 'Ceibal ', Grupo: '', 'Salón': '3' }]);
  assert.deepEqual(r.map((x) => [x.ID, x.Nombre]), [['a', 'Ceibal salón 6'], ['b', 'Ceibal salón 10']]); assert.equal(r[0].Grupo, '1ºA');
  assert.deepEqual(D.TABLES.Equipos.list.slice(0, 2), ['Salón', 'Nombre']);
});
