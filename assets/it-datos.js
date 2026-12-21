// Gestionado · IT. Lógica pura: tablas de la base, importación de las planillas anteriores y comprobantes.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ItDatos = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ESTADOS = ['En el salón', 'Guardado', 'Entregado', 'En reparación', 'De baja'];
  const NIVELES = ['Inicial', 'Primaria', 'Secundaria', 'Gestión', 'Otro'];
  /** Las pestañas de la base. El orden de `cols` es el orden de las columnas en la hoja. */
  const TABLES = {
    Equipos: { title: 'Equipos', one: 'equipo', icon: 'device-laptop', intro: 'Todas las computadoras y dispositivos: en qué salón están, quién los tiene y en qué estado.',
      cols: [{ k: 'ID' }, { k: 'Tipo', opt: ['Computadora Ceibal', 'Computadora de gestión', 'Tablet', 'Proyector', 'Otro'] }, { k: 'Nombre', req: true, hint: 'Cómo lo reconocen: «Ceibal 7°1», «Recepción».' }, { k: 'Nivel', opt: NIVELES }, { k: 'Salón', hint: 'El salón donde está la computadora. Es lo que se usa para controlarlas.' }, { k: 'Grupo', hide: true }, { k: 'Ubicación' },
        { k: 'Estado', opt: ESTADOS }, { k: 'Cargador', opt: ['Sí', 'No'] }, { k: 'Responsable' }, { k: 'Correo', type: 'email' }, { k: 'Marca y modelo' }, { k: 'Serie' }, { k: 'IP' }, { k: 'MAC' }, { k: 'AnyDesk' }, { k: 'HDMI', long: true }, { k: 'Historial', long: true }, { k: 'Notas', long: true }, { k: 'Actualizado', auto: true }],
      list: ['Salón', 'Nombre', 'Estado', 'Cargador', 'Responsable'], filters: ['Salón', 'Estado', 'Tipo'] },
    Movimientos: { title: 'Entregas y devoluciones', one: 'movimiento', icon: 'arrows-exchange', intro: '',
      cols: [{ k: 'ID' }, { k: 'Fecha' }, { k: 'Tipo' }, { k: 'EquipoID' }, { k: 'Equipo' }, { k: 'Persona' }, { k: 'Correo' }, { k: 'Documento' }, { k: 'Accesorios' }, { k: 'Estado del equipo' }, { k: 'Observaciones' }, { k: 'Registró' }, { k: 'Aviso' }, { k: 'Año' }], list: [], filters: [] },
    Red: { title: 'Red', one: 'dispositivo de red', icon: 'network', intro: 'Access points, impresoras y equipos con IP fija. Abrí una computadora para descargar el archivo que le deja su IP fija.',
      cols: [{ k: 'ID' }, { k: 'Nombre', req: true }, { k: 'Tipo', opt: ['Access point', 'Impresora', 'Computadora', 'Tablet', 'Servidor', 'Otro'] }, { k: 'Modelo' }, { k: 'Sector' }, { k: 'Ubicación' }, { k: 'IP' }, { k: 'MAC' }, { k: 'Serie' }, { k: 'Versión' }, { k: 'AnyDesk' }, { k: 'Notas', long: true }],
      list: ['Nombre', 'Tipo', 'Sector', 'IP', 'MAC'], filters: ['Tipo', 'Sector'] },
    Salones: { title: 'Salones', one: 'salón', icon: 'door', intro: 'Aire acondicionado, televisor y controles de cada salón.',
      cols: [{ k: 'ID' }, { k: 'Salón', req: true }, { k: 'Nivel', opt: NIVELES }, { k: 'Ubicación' }, { k: 'Aire', hint: 'Marca del aire acondicionado.' }, { k: 'Aire estado', opt: ['OK', 'Roto', 'No tiene'] }, { k: 'Control original' }, { k: 'Control universal' }, { k: 'Códigos', hint: 'Códigos para programar el control universal.' }, { k: 'Televisor' }, { k: 'Televisor estado', opt: ['OK', 'Roto', 'No tiene'] }, { k: 'A cargo' }, { k: 'Notas', long: true }],
      list: ['Salón', 'Nivel', 'Ubicación', 'Aire', 'Aire estado', 'Televisor estado'], filters: ['Nivel', 'Aire estado'] },
    Incidencias: { title: 'Incidencias', one: 'incidencia', icon: 'alert-triangle', intro: 'Lo que se rompe o falla, y cómo se resolvió.',
      cols: [{ k: 'ID' }, { k: 'Fecha', auto: true }, { k: 'Lugar', req: true, hint: 'Salón u oficina.' }, { k: 'Equipo' }, { k: 'Descripción', long: true, req: true }, { k: 'Reportó' }, { k: 'Estado', opt: ['Abierta', 'En curso', 'Resuelta'] }, { k: 'Resolución', long: true }, { k: 'Cerrada', auto: true }],
      list: ['Fecha', 'Lugar', 'Descripción', 'Estado'], filters: ['Estado'] },
    Cuentas: { title: 'Cuentas', one: 'cuenta', icon: 'users', intro: 'Quién tiene usuario en cada servicio (impresoras, servidor, tablets). Acá no se guardan contraseñas.',
      cols: [{ k: 'ID' }, { k: 'Servicio', req: true, opt: ['Impresoras', 'Servidor', 'Tablets', 'Wi-Fi', 'Otro'] }, { k: 'Persona' }, { k: 'Usuario' }, { k: 'Correo', type: 'email' }, { k: 'Notas', long: true }],
      list: ['Servicio', 'Persona', 'Usuario', 'Correo'], filters: ['Servicio'] },
  };
  const keys = (t) => TABLES[t].cols.map((c) => c.k);
  const letter = (n) => (n > 26 ? String.fromCharCode(64 + Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
  const range = (t, n) => `${t}!A${n || 1}:${letter(keys(t).length)}${n || ''}`;
  /** Un texto que empieza como fórmula se guarda como texto, no se ejecuta. */
  const safe = (v) => { const s = String(v == null ? '' : v).slice(0, 5000); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
  const txt = (v) => { const s = String(v == null ? '' : v); return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s; };
  const toRow = (t, o) => keys(t).map((k) => safe(o[k]));
  /** Filas de la hoja → objetos; `_n` es el número de fila. Las filas sin ID se ignoran. */
  const fromRows = (t, values) => (values || []).slice(1).map((r, i) => { const o = { _n: i + 2 }; keys(t).forEach((k, j) => { o[k] = txt(r[j]).trim(); }); return o; }).filter((o) => o.ID);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => { d = d || new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const nice = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ' ' + m[4] : ''}` : s || ''; };
  let seq = 0; const uid = (p) => p + Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 46656).toString(36);
  const MAIL = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']+$/;
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

  // ───── importación de las planillas anteriores
  const cell = (r, i) => txt(r && r[i]).trim();
  const body = (values) => (values || []).slice(1).filter((r) => r && r.some((c) => String(c == null ? '' : c).trim() !== ''));
  const estado = (v) => { const n = norm(v); return n.startsWith('guardad') ? 'Guardado' : n.includes('repar') ? 'En reparación' : n.includes('salon') ? 'En el salón' : n.includes('baja') ? 'De baja' : v ? v : 'En el salón'; };
  const roto = (v) => { const n = norm(v); return n === 'ok' ? 'OK' : n.includes('rot') ? 'Roto' : v; };
  /** Qué rangos se leen de cada planilla anterior. Nunca se piden las columnas de contraseñas. */
  const SOURCES = {
    distribucion: ['PRIMARIA!A1:I200', 'SECUNDARIA!A1:G200', "'IP de los equipos'!A1:I400"],
    gestion: ['system_info!A1:W200'],
    accessPoints: ["'Access Points'!A1:I300"],
    aires: ["'Controles de los aires Secundaria'!A1:J200", "'Controles de los aires Primaria'!A1:F200", "'Controles televisores - Secundaria'!A1:E200"],
    impresoras: ["'Usuarios nuevos 2026'!A1:B400", "'Usuarios nuevos 2026'!E1:E400"],
    servidor: ['Usuarios!A1:C400'],
  };
  /** Convierte lo leído (mismo orden que SOURCES) en filas nuevas para la base. */
  function importAll(src, now) {
    const out = { Equipos: [], Red: [], Salones: [], Cuentas: [] }, when = now || stamp(), g = (k, i) => (src[k] && src[k][i]) || [];
    for (const r of body(g('distribucion', 0))) { if (!cell(r, 0)) continue;
      out.Equipos.push({ ID: uid('e'), Tipo: 'Computadora Ceibal', Nombre: cell(r, 3) ? 'Ceibal salón ' + cell(r, 3) : 'Ceibal ' + cell(r, 0), Nivel: 'Primaria', 'Salón': cell(r, 3), Grupo: cell(r, 0), 'Ubicación': cell(r, 8), Estado: estado(cell(r, 5)), Cargador: cell(r, 4), Responsable: [cell(r, 1), cell(r, 2)].filter(Boolean).join(' / '), HDMI: cell(r, 7), Historial: cell(r, 6), Actualizado: when }); }
    let place = '';
    for (const r of body(g('distribucion', 1))) { place = cell(r, 0) || place; if (!cell(r, 1) && !cell(r, 2)) continue;
      out.Equipos.push({ ID: uid('e'), Tipo: 'Computadora Ceibal', Nombre: 'Ceibal salón ' + (cell(r, 2) || cell(r, 1)), Nivel: 'Secundaria', 'Salón': cell(r, 2), Grupo: cell(r, 1), 'Ubicación': place, Estado: estado(cell(r, 3)), Cargador: cell(r, 4), HDMI: cell(r, 6), Historial: cell(r, 5), Actualizado: when }); }
    for (const r of body(g('gestion', 0))) { if (!cell(r, 0)) continue;
      out.Equipos.push({ ID: uid('e'), Tipo: 'Computadora de gestión', Nombre: cell(r, 0), Nivel: 'Gestión', Estado: 'En el salón', 'Marca y modelo': [cell(r, 11), cell(r, 12)].filter(Boolean).join(' '), IP: cell(r, 20), MAC: cell(r, 19),
        Notas: [cell(r, 1), cell(r, 6), cell(r, 10) && cell(r, 10) + ' GB de memoria', cell(r, 17) && 'disco de ' + cell(r, 17) + ' GB', cell(r, 21)].filter(Boolean).join(' · '), Actualizado: when }); }
    for (const r of body(g('distribucion', 2))) { const name = cell(r, 0); if (!name) continue; const n = norm(name);
      out.Red.push({ ID: uid('r'), Nombre: name, Tipo: n.includes('impresora') ? 'Impresora' : n.includes('tablet') ? 'Tablet' : n.includes('servidor') || n.includes('server') ? 'Servidor' : 'Computadora', Sector: cell(r, 8), IP: cell(r, 1), MAC: cell(r, 7), AnyDesk: cell(r, 6),
        Notas: [cell(r, 2), cell(r, 3) && 'Antes: ' + cell(r, 3), cell(r, 4) && 'Desconectado de AD: ' + cell(r, 4), cell(r, 5)].filter(Boolean).join(' · ') }); }
    for (const r of body(g('accessPoints', 0))) { if (!cell(r, 0)) continue;
      out.Red.push({ ID: uid('r'), Nombre: cell(r, 0), Tipo: 'Access point', Modelo: cell(r, 1), Sector: cell(r, 2), 'Ubicación': cell(r, 3), MAC: cell(r, 4), Serie: cell(r, 6), 'Versión': cell(r, 8), Notas: [cell(r, 5) && 'Vínculo: ' + cell(r, 5), cell(r, 7) && 'SKU ' + cell(r, 7)].filter(Boolean).join(' · ') }); }
    const tv = new Map(body(g('aires', 2)).map((r) => [cell(r, 0), r]));
    for (const r of body(g('aires', 0))) { if (!cell(r, 0)) continue; const t = tv.get(cell(r, 0)); tv.delete(cell(r, 0));
      out.Salones.push({ ID: uid('s'), 'Salón': cell(r, 0), Nivel: 'Secundaria', 'Ubicación': cell(r, 1), Aire: cell(r, 2), 'Aire estado': roto(cell(r, 3)), 'Control original': /^(true|si|sí)$/i.test(cell(r, 4)) ? 'Sí' : /^false|no$/i.test(cell(r, 4)) ? 'No' : cell(r, 4), 'Control universal': cell(r, 6),
        'Códigos': [cell(r, 7) && 'Brilliant ' + cell(r, 7), cell(r, 8) && 'Everest ' + cell(r, 8), cell(r, 9) && 'Panabox ' + cell(r, 9)].filter(Boolean).join(' · '), Televisor: t ? cell(t, 2) : '', 'Televisor estado': t ? roto(cell(t, 3)) : '', 'A cargo': cell(r, 5) }); }
    for (const [room, t] of tv) if (room) out.Salones.push({ ID: uid('s'), 'Salón': room, Nivel: 'Secundaria', 'Ubicación': cell(t, 1), Televisor: cell(t, 2), 'Televisor estado': roto(cell(t, 3)) });
    for (const r of body(g('aires', 1))) { if (!cell(r, 0)) continue;
      out.Salones.push({ ID: uid('s'), 'Salón': cell(r, 0), Nivel: /kinder|inicial/i.test(cell(r, 4)) ? 'Inicial' : 'Primaria', 'Ubicación': cell(r, 1), Aire: cell(r, 2), 'Control original': cell(r, 3) && cell(r, 3) + ' control(es)', Televisor: cell(r, 5) }); }
    const users = g('impresoras', 0), mails = g('impresoras', 1);
    users.slice(1).forEach((r, i) => { if (!cell(r, 0) && !cell(r, 1)) return; const m = cell(mails[i + 1], 0); out.Cuentas.push({ ID: uid('c'), Servicio: 'Impresoras', Persona: cell(r, 0), Usuario: cell(r, 1), Correo: MAIL.test(m) ? m : '' }); });
    for (const r of body(g('servidor', 0))) { if (!cell(r, 2) && !cell(r, 0)) continue; out.Cuentas.push({ ID: uid('c'), Servicio: 'Servidor', Persona: [cell(r, 0), cell(r, 1)].filter(Boolean).join(' '), Usuario: cell(r, 2) }); }
    return out;
  }

  // ───── comprobantes
  const receiptNo = (m) => (m.Tipo === 'Devolución' ? 'D-' : 'E-') + String(m.Fecha || '').slice(0, 10).replace(/-/g, '') + '-' + String(m.ID || '').slice(-4).toUpperCase();
  const TERMS = ['El equipo es propiedad de la institución y se entrega para uso exclusivo en las actividades educativas.', 'Quien lo recibe se compromete a cuidarlo, a avisar enseguida de cualquier falla y a no prestarlo a terceros.', 'Los accesorios entregados (cargador y otros) quedan bajo su responsabilidad y deben devolverse junto con el equipo.'];
  /** Texto del comprobante que recibe la persona. `inst` es el nombre de la institución. */
  function receipt(m, inst) {
    const back = m.Tipo === 'Devolución', no = receiptNo(m), lines = [
      `Hola ${m.Persona}:`, '',
      back ? `Dejamos constancia de que devolviste el siguiente equipo. Este correo es tu comprobante de devolución.` : `Dejamos constancia de que recibiste el siguiente equipo. Este correo es tu comprobante de entrega.`, '',
      `Comprobante: ${no}`, `Fecha: ${nice(m.Fecha)}`, m['Año'] ? `Año lectivo: ${m['Año']}` : '', `Equipo: ${m.Equipo}`,
      m.Accesorios ? `Accesorios: ${m.Accesorios}` : '', m['Estado del equipo'] ? `Estado: ${m['Estado del equipo']}` : '', m.Observaciones ? `Observaciones: ${m.Observaciones}` : '',
      `${back ? 'Recibió' : 'Entregó'}: ${m['Registró']}`, '',
      ...(back ? ['Con esta devolución el equipo deja de estar a tu cargo.'] : TERMS.map((t) => '• ' + t)), '',
      'Si algo de esto no es correcto, respondé este correo.', '', inst || '',
    ].filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== ''));
    return { subject: `${back ? 'Comprobante de devolución' : 'Comprobante de entrega'} ${no} · ${m.Equipo}`, text: lines.join('\n').trim() + '\n' };
  }
  const b64 = (s) => { const bytes = new TextEncoder().encode(s); let bin = ''; for (const b of bytes) bin += String.fromCharCode(b); return (typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64')); };
  /** El mensaje listo para la API de Gmail (base64 «url-safe»). Rechaza direcciones raras para que no se cuelen encabezados. */
  function mime(to, subject, text) {
    if (!MAIL.test(to)) throw new Error('El correo no es válido.');
    const raw = [`To: ${to}`, `Subject: =?UTF-8?B?${b64(subject.replace(/[\r\n]+/g, ' '))}?=`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(text).replace(/(.{76})/g, '$1\r\n')].join('\r\n');
    return b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** El año lectivo de un movimiento: el anotado o, si falta, el de la fecha. */
  const yearOf = (m) => String(m['Año'] || '').trim() || String(m.Fecha || '').slice(0, 4);
  /** Registro de un año: una fila por préstamo, con quién entregó y quién recibió la devolución.
   *  Una devolución sin entrega anotada (equipos que ya estaban en uso) arma su propia fila. */
  function yearRows(movs, year) {
    const out = [], open = new Map();
    for (const m of movs.filter((x) => yearOf(x) === String(year) && (x.Tipo === 'Entrega' || x.Tipo === 'Devolución')).sort((a, b) => a.Fecha.localeCompare(b.Fecha))) {
      if (m.Tipo === 'Entrega') { const r = { equipo: m.Equipo, id: m.EquipoID, persona: m.Persona, entrega: m, devolucion: null }; out.push(r); open.set(m.EquipoID, r); }
      else { const r = open.get(m.EquipoID); if (r) { r.devolucion = m; open.delete(m.EquipoID); } else out.push({ equipo: m.Equipo, id: m.EquipoID, persona: m.Persona, entrega: null, devolucion: m }); }
    }
    return out.sort((a, b) => a.equipo.localeCompare(b.equipo, 'es', { numeric: true }));
  }

  // ───── IP fija: script para Windows
  const ipv4 = (v) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(v || '').trim()); return m && m.slice(1).every((x) => Number(x) <= 255) ? m.slice(1).map(Number).join('.') : ''; };
  const mac = (v) => { const h = String(v || '').replace(/[^0-9a-f]/gi, '').toUpperCase(); return h.length === 12 ? h : ''; };
  /** Solo letras sin tilde, números y signos simples: el script es ASCII y el nombre va entre comillas. */
  const plain = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._()-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const NET_DEFAULT = { prefijo: '24', puerta: '', dns1: '', dns2: '8.8.8.8' };
  /** Completa lo que falte de la red a partir de una IP: puerta de enlace .1 y el mismo DNS. */
  function network(cfg, ip) {
    const n = Object.assign({}, NET_DEFAULT, cfg || {}), base = ipv4(ip).split('.').slice(0, 3).join('.');
    const p = Math.round(Number(n.prefijo)); n.prefijo = String(p >= 8 && p <= 30 ? p : 24);
    n.puerta = ipv4(n.puerta) || (base ? base + '.1' : ''); n.dns1 = ipv4(n.dns1) || n.puerta; n.dns2 = ipv4(n.dns2);
    return n;
  }
  const BAT_HEAD = ['@echo off', 'setlocal', 'set "GST_SELF=%~f0"', 'net session >nul 2>&1', 'if errorlevel 1 (', '  echo Pidiendo permiso de administrador...', '  powershell -NoProfile -Command "Start-Process -FilePath $env:GST_SELF -Verb RunAs"', '  exit /b', ')',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$s = Get-Content -LiteralPath $env:GST_SELF -Raw; Invoke-Expression $s.Substring($s.LastIndexOf(\'#GST-PS\'))"', 'echo.', 'pause', 'exit /b', ''];
  const PS_PICK = [
    '$ErrorActionPreference = "Stop"',
    'function Elegir-Adaptador($mac) {',
    '  $todos = @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq "Up" })',
    '  if ($mac) { $a = $todos | Where-Object { ($_.MacAddress -replace "[-:]", "").ToUpper() -eq $mac } | Select-Object -First 1; if ($a) { return $a } }',
    '  $conPuerta = @(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | ForEach-Object { $_.InterfaceIndex })',
    '  $a = $todos | Where-Object { $conPuerta -contains $_.ifIndex } | Select-Object -First 1; if ($a) { return $a }',
    '  return ($todos | Select-Object -First 1)',
    '}',
    'function Volver-Automatico($i) {',
    '  Set-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -Dhcp Enabled',
    '  Get-NetRoute -InterfaceIndex $i -DestinationPrefix "0.0.0.0/0" -ErrorAction SilentlyContinue | Remove-NetRoute -Confirm:$false -ErrorAction SilentlyContinue',
    '  Set-DnsClientServerAddress -InterfaceIndex $i -ResetServerAddresses',
    '  ipconfig /renew | Out-Null',
    '}'];
  const bat = (ps) => BAT_HEAD.concat(['#GST-PS'], ps).join('\r\n') + '\r\n';
  /** Script .bat (con PowerShell adentro) que deja una IP fija en ESTA computadora. Valida todo lo que entra. */
  function ipScript(dev, cfg) {
    const ip = ipv4(dev && dev.IP); if (!ip) throw new Error('Ese equipo no tiene una IP valida cargada.');
    const n = network(cfg, ip); if (!n.puerta) throw new Error('Falta la puerta de enlace.');
    const name = plain(dev.Nombre) || 'equipo', m = mac(dev.MAC), dns = [n.dns1, n.dns2].filter(Boolean);
    const ps = PS_PICK.concat([
      `$nombre = '${name}'`, `$ip = '${ip}'`, `$prefijo = ${n.prefijo}`, `$puerta = '${n.puerta}'`, `$dns = @(${dns.map((d) => `'${d}'`).join(', ')})`, `$mac = '${m}'`,
      'try {',
      '  Write-Host ""; Write-Host "Gestionado IT - IP fija para: $nombre" -ForegroundColor Cyan',
      '  $a = Elegir-Adaptador $mac',
      '  if (-not $a) { throw "No hay ninguna placa de red conectada. Conecta el cable o el Wi-Fi y volve a correr este archivo." }',
      '  if ($mac -and (($a.MacAddress -replace "[-:]", "").ToUpper() -ne $mac)) { Write-Host "Atencion: esta computadora no tiene la MAC anotada en la planilla ($mac). Puede que no sea el equipo correcto." -ForegroundColor Yellow }',
      '  Write-Host ("Placa de red : " + $a.Name + " (" + $a.InterfaceDescription + ")")',
      '  Write-Host ("IP nueva     : $ip / $prefijo")', '  Write-Host ("Puerta       : $puerta")', '  Write-Host ("DNS          : " + ($dns -join ", "))',
      '  $ya = @(Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object { $_.IPAddress })',
      '  if (($ya -notcontains $ip) -and (Test-Connection -ComputerName $ip -Count 1 -Quiet -ErrorAction SilentlyContinue)) { Write-Host "Atencion: otra computadora ya responde en $ip. Si seguis, las dos van a tener problemas." -ForegroundColor Yellow }',
      '  $r = Read-Host "Escribi S y Enter para aplicar (cualquier otra cosa cancela)"',
      '  if ($r -notmatch "^[sS]") { Write-Host "Cancelado. No se cambio nada."; return }',
      '  Set-NetIPInterface -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -Dhcp Disabled',
      '  Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Remove-NetIPAddress -Confirm:$false -ErrorAction SilentlyContinue',
      '  Get-NetRoute -InterfaceIndex $a.ifIndex -DestinationPrefix "0.0.0.0/0" -ErrorAction SilentlyContinue | Remove-NetRoute -Confirm:$false -ErrorAction SilentlyContinue',
      '  New-NetIPAddress -InterfaceIndex $a.ifIndex -IPAddress $ip -PrefixLength $prefijo -DefaultGateway $puerta | Out-Null',
      '  Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses $dns',
      '  Start-Sleep -Seconds 4',
      '  if (Test-Connection -ComputerName $puerta -Count 2 -Quiet -ErrorAction SilentlyContinue) { Write-Host "Listo: la IP quedo fija en $ip y hay conexion." -ForegroundColor Green }',
      '  else {',
      '    Write-Host "La IP quedo puesta, pero la puerta de enlace $puerta no responde." -ForegroundColor Yellow',
      '    $v = Read-Host "Escribi V y Enter para volver a como estaba (automatico), o solo Enter para dejarla"',
      '    if ($v -match "^[vV]") { Volver-Automatico $a.ifIndex; Write-Host "Se volvio a IP automatica." }',
      '  }',
      '} catch { Write-Host ("No se pudo completar: " + $_) -ForegroundColor Red }']);
    return { name: 'ip-fija-' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'equipo') + '.bat', text: bat(ps), ip, net: n, mac: m };
  }
  /** Script para deshacer: vuelve la placa a IP automatica (DHCP). */
  function dhcpScript() {
    return { name: 'ip-automatica.bat', text: bat(PS_PICK.concat(['try {', '  $a = Elegir-Adaptador ""', '  if (-not $a) { throw "No hay ninguna placa de red conectada." }', '  Write-Host ("Placa de red: " + $a.Name)',
      '  $r = Read-Host "Escribi S y Enter para volver a IP automatica"', '  if ($r -notmatch "^[sS]") { Write-Host "Cancelado."; return }', '  Volver-Automatico $a.ifIndex', '  Write-Host "Listo: la IP vuelve a ser automatica." -ForegroundColor Green',
      '} catch { Write-Host ("No se pudo completar: " + $_) -ForegroundColor Red }'])) };
  }

  /** ¿Tiene cargador? 'si', 'no' o '' (sin anotar). Acepta lo que venía escrito en las planillas viejas. */
  function charger(v) { const n = norm(v); return !n ? '' : /^(no|sin|falta|perdido|roto)\b/.test(n) ? 'no' : 'si'; }
  /** Los equipos agrupados por salón, con la cuenta de guardados y de cargadores. Los dados de baja no cuentan. */
  function rooms(equipos) {
    const m = new Map();
    for (const x of equipos) { if (x.Estado === 'De baja') continue; const k = txt(x['Salón']).trim(); if (!m.has(k)) m.set(k, { room: k, items: [] }); m.get(k).items.push(x); }
    const out = [...m.values()].sort((a, b) => (a.room === '') - (b.room === '') || a.room.localeCompare(b.room, 'es', { numeric: true }));
    for (const r of out) {
      r.items.sort((a, b) => a.Nombre.localeCompare(b.Nombre, 'es', { numeric: true }));
      r.total = r.items.length; r.stored = r.items.filter((x) => x.Estado === 'Guardado').length; r.inRoom = r.items.filter((x) => x.Estado === 'En el salón').length;
      r.other = r.total - r.stored - r.inRoom; r.noCharger = r.items.filter((x) => charger(x.Cargador) === 'no').length; r.unknown = r.items.filter((x) => charger(x.Cargador) === '').length;
    }
    return out;
  }
  /** Equipos que todavía se llaman por el grupo («Ceibal 1ºA»): devuelve cada uno con el nombre por salón. */
  function renameByRoom(equipos) {
    return equipos.filter((x) => { const g = txt(x.Grupo).trim(), s = txt(x['Salón']).trim(); const sp = (v) => norm(v).replace(/\s+/g, ' '); return g && s && sp(x.Nombre) === sp('Ceibal ' + g); })
      .map((x) => Object.assign({}, x, { Nombre: 'Ceibal salón ' + txt(x['Salón']).trim() }));
  }
  return { renameByRoom, charger, rooms, TABLES, ESTADOS, SOURCES, TERMS, keys, range, letter, safe, txt, toRow, fromRows, stamp, nice, uid, norm, MAIL, importAll, yearOf, yearRows, ipv4, mac, network, ipScript, dhcpScript, receipt, receiptNo, mime };
});
