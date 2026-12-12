# Gestionado

Formularios, agendas de turnos y votaciones para organizaciones. Es un **sitio estático** (funciona en GitHub Pages, sin servidor)
y cada organizador guarda sus datos en **su propio Google Drive**, dentro de la carpeta `Gestionado Archivos/<proyecto>/`.

## Cómo funciona

| Quién | Qué hace | Con qué se conecta |
|---|---|---|
| Organizador | Inicia sesión con Google en `/app/`, crea proyectos y herramientas, ve los resultados | Su navegador habla directo con Google Drive y Sheets (permiso `drive.file`: solo los archivos que crea Gestionado) |
| Público | Abre un enlace o QR (`/r/?d=…&m=…`) y completa. **No necesita cuenta ni iniciar sesión** | El «conector»: un Google Apps Script instalado en la cuenta del organizador, que escribe en su Drive |

Cada herramienta es una hoja de cálculo en el Drive del organizador: la hoja visible (`Respuestas` o `Padrón`) y una hoja oculta
`_gestionado` con su configuración.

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

### 3. El conector (lo hace cada organizador, guiado desde el panel)
El panel muestra los pasos en **Conector**: crear un proyecto en script.google.com, pegar `apps-script/Code.gs`,
**Implementar → Aplicación web** («Ejecutar como: Yo», «Acceso: Cualquier usuario») y pegar la URL en el panel.

## Votación: cómo se protege el secreto

- Solo votan los correos del padrón, una vez cada uno; se valida el correo con un código de 6 dígitos (10 minutos, 5 intentos).
- Dos confirmaciones antes de emitir; el voto no se puede cambiar.
- No existe un registro voto por voto. El conector guarda solo el **total por opción** y una **huella** de los correos que ya votaron,
  sin fechas. En las hojas de Drive no se anota quién votó ni qué votó.
- Resultados recién al cierre, que es definitivo (reabrir no permite seguir votando).
- Pedir un código responde igual esté o no el correo en el padrón.

**Límite que hay que conocer:** el conector corre en la cuenta del organizador. Usado tal cual, el organizador no puede saber
qué votó cada persona; pero alguien con conocimientos técnicos que **modifique el conector** en su propia cuenta podría registrarlo.
Sirve para comisiones, centros educativos o asambleas donde se confía en quien organiza; no para elecciones con exigencia legal de auditoría.

Otros límites: los códigos se envían desde la cuenta del organizador (unos 100 correos por día en cuentas gratuitas, 1.500 en Google Workspace),
y el padrón admite algunos miles de votantes por la capacidad de almacenamiento del conector.

## Desarrollo

```bash
npm start   # sirve el sitio en http://localhost:3000
```

```bash
npm test    # prueba el conector con un Google simulado (test/fake-google.js)
```

Estructura: `index.html` portada · `app/` panel · `r/` página pública · `assets/` código y estilos ·
`apps-script/Code.gs` conector · `vendor/` Tabler, íconos y generador de QR.
