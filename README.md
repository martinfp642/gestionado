# Gestionado

Plataforma para que cada cliente gestione sus proyectos con **formularios**, **agendas de turnos** y **votaciones anónimas**.
Los datos se guardan en el Google Drive de cada cliente, dentro de la carpeta `Gestionado Archivos/<proyecto>/`.
Interfaz basada en [Tabler](https://github.com/tabler/tabler).

## Probar en local

```bash
npm install
DEV_LOGIN=1 npm start
```

El único ingreso es con Google. Para probar sin credenciales, `DEV_LOGIN=1` habilita un usuario de demostración: los "archivos de Drive"
se guardan en `data/drive/` y los correos (códigos de votación) aparecen en la «Bandeja de prueba» del panel.

## Conectar con Google

1. En [Google Cloud Console](https://console.cloud.google.com/) crear un proyecto y habilitar **Google Drive API**, **Google Sheets API** y **Gmail API**.
2. Configurar la pantalla de consentimiento OAuth con los permisos `drive.file` y `gmail.send`.
3. Crear credenciales «ID de cliente OAuth → Aplicación web» con URI de redirección `https://TU-DOMINIO/auth/google/callback`.
4. Copiar `.env.example` a `.env` y completar `BASE_URL`, `SECRET`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

Permisos que se piden al cliente:

- `drive.file`: Gestionado solo ve los archivos que él mismo crea. No accede al resto del Drive.
- `gmail.send` (solo al preparar una votación): enviar los códigos de verificación desde el Gmail del organizador.
  Es un permiso «sensible»: para uso público Google exige verificar la aplicación.

## Qué guarda cada parte

| Dato | Dónde |
|---|---|
| Respuestas de formularios y reservas (datos personales) | Hoja de cálculo en el Drive del cliente |
| Padrón de una votación (correos) | Hoja en el Drive del cliente |
| Resultados y comprobantes al cierre | Hoja en el Drive del cliente |
| Definición de formularios, cupos ocupados, urna de votos | Base SQLite del servidor (`data/gestionado.db`) |

## Votación: cómo se protege el secreto

- Solo votan los correos del padrón; el servidor guarda una huella HMAC de cada correo, no el correo.
- Verificación con código de 6 dígitos por correo (vence en 10 min, 5 intentos, envíos limitados).
- Doble confirmación antes de emitir; el voto no se puede cambiar.
- El padrón registra solo «ya votó», sin fecha. La urna guarda solo la opción, con identificador aleatorio, sin fecha
  y en una tabla cuyo orden físico no refleja el orden de emisión. No existe ningún dato que vincule persona y voto.
- Los resultados se muestran recién al cierre. Cada votante recibe un comprobante para verificar que su voto fue contado.
- La respuesta al pedir un código es idéntica esté o no el correo en el padrón.

Límite conocido: el anonimato se basa en que el servidor **no guarda** el vínculo, no en criptografía de extremo a extremo.
Quien administre el servidor debe ser de confianza (no agregar registros que asocien correo y voto).
Es adecuado para elecciones de comisiones, centros educativos o asambleas; no para elecciones con exigencia legal de auditoría.

## Estructura

- `src/server.js` arranque · `src/routes/` rutas (auth, panel, páginas públicas)
- `src/store/` almacenamiento (`google.js` Drive/Sheets, `local.js` modo de prueba)
- `src/google.js` OAuth y llamadas a las APIs · `src/mailer.js` correo
- `views/` plantillas EJS · `public/` estilos y script
