# Gestionado

Formularios, agendas de turnos y votaciones para organizaciones. Es un **sitio estático** (funciona en GitHub Pages, sin servidor)
y cada organizador guarda sus datos en **su propio Google Drive**, dentro de la carpeta `Gestionado Archivos/<proyecto>/`.

## Cómo funciona

| Quién | Qué hace | Con qué se conecta |
|---|---|---|
| Organizador | Inicia sesión con Google en `/app/`, crea proyectos y herramientas, ve los resultados | Su navegador habla directo con Google Drive y Sheets (permiso `drive.file`: solo los archivos que crea Gestionado) |
| Público | Abre un enlace o QR (`/r/?m=…`) y completa. **No necesita cuenta ni iniciar sesión** | El «conector» central de Gestionado (un Google Apps Script), que escribe en la hoja del organizador |

Cada herramienta es una hoja de cálculo en el Drive del organizador: la hoja visible (`Respuestas` o `Padrón`) y una hoja oculta
`_gestionado` con su configuración. Al crearla, el panel la comparte automáticamente con la cuenta del conector:
el organizador no instala ni configura nada.

## Puesta en marcha (una sola vez, la hace el dueño del sitio)

### 1. GitHub Pages y dominio
1. En el repositorio: **Settings → Pages → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
2. En **Custom domain** escribí tu dominio (eso crea el archivo `CNAME`) y activá **Enforce HTTPS**.
3. En el proveedor donde compraste el dominio, creá los registros DNS que indica GitHub
   (un `CNAME` de `www` hacia `USUARIO.github.io`, y los registros `A` de GitHub para el dominio raíz).

### 2. Google Cloud (ingreso con Google)
1. [console.cloud.google.com](https://console.cloud.google.com) → creá un proyecto.
2. **APIs y servicios → Biblioteca**: habilitá **Google Drive API** y **Google Sheets API**.
3. **Pantalla de consentimiento de OAuth**: tipo *Externo*, con el permiso `.../auth/drive.file`. Publicala («En producción») para que
   pueda entrar cualquier cuenta; `drive.file` no es un permiso sensible, así que no requiere la revisión larga de Google.
4. **Credenciales → Crear credencial → ID de cliente de OAuth → Aplicación web**. En **Orígenes autorizados de JavaScript**
   agregá tu dominio (ej. `https://tudominio.com`) y, para probar, `http://localhost:3000`.
5. Copiá el **ID de cliente** y pegalo en `assets/config.js` (`GOOGLE_CLIENT_ID`). Es público por diseño; **nunca** pongas el *client secret*.

### 3. El conector central (una sola vez)
Conviene usar una **cuenta de Google dedicada** (por ejemplo `gestionado.servicio@gmail.com`), no la personal:
esa cuenta va a tener acceso de edición a las hojas que los organizadores publiquen, y desde ella salen los correos con códigos de votación.

1. Con esa cuenta, abrí [script.google.com](https://script.google.com/home/projects/create) y creá un proyecto «Gestionado».
2. Borrá el contenido del editor y pegá el de [`apps-script/Code.gs`](apps-script/Code.gs).
3. **Implementar → Nueva implementación → Aplicación web**: «Ejecutar como: Yo», «Quién tiene acceso: Cualquier usuario». Autorizá los permisos
   (si aparece «Google no verificó esta aplicación»: Configuración avanzada → Ir a Gestionado).
4. Copiá la URL que termina en `/exec` y pegala en `assets/config.js` (`CONNECTOR_URL`), junto con el correo de esa cuenta (`CONNECTOR_EMAIL`).

Para actualizar el conector más adelante: pegá el código nuevo y elegí **Implementar → Administrar implementaciones → Editar → Versión nueva**
(así la URL no cambia).

## Votación: cómo se protege el secreto

- Solo votan los correos del padrón, una vez cada uno; se valida el correo con un código de 6 dígitos (10 minutos, 5 intentos).
- Dos confirmaciones antes de emitir; el voto no se puede cambiar.
- No existe un registro voto por voto. El conector guarda solo el **total por opción** y una **huella** de los correos que ya votaron,
  sin fechas. En las hojas de Drive no se anota quién votó ni qué votó.
- Resultados recién al cierre, que es definitivo (reabrir no permite seguir votando).
- Pedir un código responde igual esté o no el correo en el padrón.

**Quién puede ver qué:** el conteo vive en la cuenta del conector, fuera del Drive del organizador, así que el organizador no puede
ver ni alterar los votos. Quien administra esa cuenta tampoco tiene un registro voto por voto, pero es la parte en la que hay que confiar:
alguien que modificara el conector podría registrarlo. Sirve para comisiones, centros educativos o asambleas; no para elecciones con
exigencia legal de auditoría.

Otros límites:
- La cuenta del conector puede leer las hojas que los organizadores publican (lo necesita para escribir en ellas).
- Los códigos de votación salen de la cuenta del conector, con un tope **compartido entre todos los organizadores**:
  unos 100 correos por día en una cuenta gratuita de Gmail, 1.500 en Google Workspace.
- Si la cuenta de un organizador es institucional y no permite compartir archivos fuera de su organización, no va a poder publicar.

## Desarrollo

```bash
npm start   # sirve el sitio en http://localhost:3000
```

```bash
npm test    # prueba el conector con un Google simulado (test/fake-google.js)
```

Estructura: `index.html` portada · `app/` panel · `r/` página pública · `assets/` código y estilos ·
`apps-script/Code.gs` conector · `vendor/` Tabler, íconos y generador de QR.
