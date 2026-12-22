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

## Disponibilidad horaria (campo de formulario)

Los formularios y agendas tienen un tipo de campo **Disponibilidad horaria**: una grilla semanal (hasta 7 días y 20 módulos, que se
definen al configurar el campo) donde cada docente marca, casilla por casilla, si *puede*, *prefiere que no* o *no puede*. En la hoja
se guarda un código compacto: una letra por módulo (`s`, `p`, `n`) y los días separados por `|`, por ejemplo `ssp|nns`; el panel lo
muestra resumido («Lu: no 1-3 · Vi: prefiere no 9-10»). El conector también puede devolver un horario publicado (acción `horario`):
lee un archivo JSON del Drive del organizador y lo entrega solo si el propio archivo dice `"schema": 1` y `"shared": true`.
Para todo esto **el conector tiene que ser la versión 4** (panel → *Conector* → *Actualizar el conector*).

## Institución: equipo, roles y laboratorios

Además de los proyectos, cada organizador puede crear **una institución** (panel → barra lateral → *Institución*):

- **Datos y enlace**: nombre, laboratorios o espacios y el enlace que se comparte con el equipo (con QR).
- **Miembros y roles**: lista de correos de Google habilitados, cada uno con su rol y sus laboratorios.
  - *Docente*: consulta el inventario y pide materiales para sus prácticas.
  - *Preparador*: además mantiene el inventario, prepara las solicitudes y lleva la bitácora de sus laboratorios.
  - *Admin*: como Preparador, en todos los laboratorios. Quien es dueño de la cuenta administra siempre.
- **Módulos**: Inventario, Solicitudes de práctica y Bitácora se prenden y apagan por separado.

Los miembros entran en `/e/` con el botón de Google. No hay contraseñas propias: el conector comprueba con Google
que el inicio de sesión es auténtico y fue emitido para este sitio, y revisa rol, laboratorio y módulo **en cada pedido**
(un cambio en el panel rige de inmediato). Todo se guarda en una hoja dentro de «Gestionado Archivos/Institución»,
con una pestaña por cosa (Miembros, Inventario, Categorías, Movimientos, Solicitudes, Bitácora). Los miembros no
necesitan acceso al Drive del organizador.

**Dos sistemas, cada uno por su lado.** El espacio de la institución se abre como *Laboratorio* (solicitudes de
práctica y bitácora) o como *Inventario* (elementos, categorías, altas y bajas). Cada uno tiene su menú y su enlace
(`/e/?…&s=lab` y `/e/?…&s=inv`); sin `s` se muestra una portada para elegir. En el panel están en la barra lateral,
bajo *Sistemas*, y se abren en una pestaña nueva.

**Secretaría → Horarios.** Generador de horarios que corre en el navegador (`/secretaria/horarios/`): se cargan
docentes, grupos y lecciones, el motor arma el horario y se imprime por grupo, por docente o como mural. Lee y escribe
el «aSc Timetables XML» de aSc Horarios. El código está en [`horarios/`](horarios/README.md).

**Secretaría → Calendario de APE.** Arma el calendario de los acompañamientos pedagógicos específicos (`/secretaria/ape/`):
se cargan los días (con los que hay que evitar o agregar), los docentes con su disponibilidad y la lista de estudiantes con
las materias que les quedaron. Ubica encuentros y desafíos sin que a ningún estudiante ni docente se le superpongan, deja
moverlos a mano y saca una ficha por persona para imprimir. Un APE también puede pedirse en «horas por semana»
(y de mañana o de tarde): el docente cumple su carga por nivel solo en las horas que tuvo en el año, y a quien tiene
varios APE no se le cruzan. Es JavaScript sin compilar y los datos quedan solo en el navegador.

**Secretaría → Firmas de correo.** Editor de firmas (`/secretaria/firmas/`): plantillas, bloques, código QR, diagnóstico de
compatibilidad y vista como en Gmail, Outlook y Apple Mail. Todo queda en el navegador; las imágenes se pueden publicar en el
Drive propio (carpeta «Imágenes de firmas», visibles para quien tenga el enlace) entrando con Google. Como Gmail no siempre
muestra las imágenes de Drive, también se pueden alojar en un repositorio público de GitHub con un token propio, que queda
solo en el navegador. Los logotipos de redes
salen del servicio público de Icons8. Si en `assets/config.js` se completan `IMG_CLOUD` e `IMG_PRESET` (Cloudinary, subida sin
firma; ambos valores son públicos), las imágenes se publican solas ahí y nadie tiene que conectar nada.

**IT (modo directo).** Una institución puede sumar a su ficha de `instituciones.json` un bloque `it` con la hoja de
cálculo que hace de base, la carpeta y las cuentas habilitadas (como huellas SHA-256). En `/<institución>/it` el equipo de IT
lleva el inventario de equipos, la red, los salones, las incidencias y las cuentas, y registra entregas y devoluciones: cada
una queda en la hoja y la persona recibe un comprobante por correo, enviado desde el Gmail de quien la registra (permiso
`gmail.send`, que se pide recién en ese momento). No se guardan contraseñas.

**Configuración en un archivo.** *Institución → Exportar e importar* descarga un `.json` con nombre, laboratorios,
módulos, miembros con roles y categorías (y, si se pide, los datos). El mismo archivo se puede importar en esta u otra
cuenta, incluso para crear la institución desde cero.

**Dirección corta.** Para que `gestionado.com.uy/hca` lleve al espacio de una institución (y `/hca/laboratorio` o `/hca/inventario` a cada sistema), hay que agregar su línea a
`instituciones.json` (el panel la muestra lista para copiar en *Datos y enlace*). `404.html` hace la redirección.

**Migrar desde un sistema anterior.** En *Institución → Migrar datos* se pegan los enlaces de las hojas de cálculo
viejas (pestañas `Inventario`, `Categorias`, `AltasBajas`, `Solicitudes`, `Bitacora`, `Usuarios`). El conector las lee
—solo si lo pide quien lo instaló— y copia su contenido a la institución. Se puede repetir sin duplicar; las contraseñas
del sistema anterior no se copian.

**Requisitos.** El conector tiene que ser la versión 3 o posterior (panel → *Conector* → *Actualizar el conector*), y
la pantalla de consentimiento de Google tiene que estar publicada (o los miembros cargados como usuarios de prueba).

## Modo directo (sin conector)

Para una institución que ya tiene sus hojas de cálculo y no quiere instalar el conector. El espacio (`/e/`, o su
dirección corta, por ejemplo `/hca`, `/hca/laboratorio`, `/hca/inventario`) funciona igual, pero `assets/directo.js`
reemplaza al conector: cada persona toca **Entrar con Google**, acepta los permisos y **su propio navegador** lee y
escribe las hojas con la API de Google Sheets. No hay nada que instalar ni que migrar.

**Cómo funciona.**
- Usa las hojas del sistema anterior **tal como están**: en la hoja de cada laboratorio las pestañas `Inventario`,
  `Categorias`, `AltasBajas`, `Solicitudes` (y `Usuarios` en una de ellas), y `Bitacora` en una hoja compartida. Mismas
  columnas y mismos formatos; solo se crea una pestaña si falta, con los títulos de siempre.
- Permisos que pide Google: ver y editar hojas de cálculo (`spreadsheets`), guardar archivos propios de la aplicación en
  Drive (`drive.file`, para las fotos) y el correo de la cuenta. El token vive en la memoria de la pestaña; en el
  navegador solo queda una marca de «ya entró» para renovar la sesión sin preguntar.
- Las fotos van al Drive de quien las sube, a «Gestionado Archivos/Laboratorio», visibles para quien tenga el enlace, y
  en la hoja queda la misma dirección de miniatura que usaba el sistema anterior (las fotos viejas se siguen viendo).
- La columna `Password` de `Usuarios` (herencia del sistema anterior) **nunca se pide, se muestra ni se escribe**; en
  las filas nuevas queda vacía. Conviene borrar su contenido en la hoja: ya no sirve para nada.

**Quién entra.** La ficha de la institución en `instituciones.json` lleva `"modo": "directo"`, los laboratorios, el
identificador de cada hoja (`hojas`, más `bitacora` y `usuarios`) y `miembros`: las cuentas habilitadas, guardadas como
**huella SHA-256 del correo** (en minúsculas, sin espacios), cada una con su `rol` y sus `laboratorios`. En el
repositorio no hay correos ni nombres. Además vale la pestaña `Usuarios`: si la cuenta tiene una fila ahí, mandan el
rol y los laboratorios de esa fila, y una cuenta que solo está en `Usuarios` también entra. Quien es *Admin* administra
esa lista desde el espacio, en **Usuarios**.

**Agregar una cuenta.** Hay que hacer dos cosas:
1. Habilitarla: desde el espacio (*Usuarios → Agregar persona*, lo hace un Admin) **o** agregando su huella a `miembros`
   en `instituciones.json`. La huella se calcula así:
   ```
   printf '%s' correo@ejemplo.com | sha256sum
   ```
   y la línea queda `"<huella>": { "rol": "Docente", "laboratorios": ["STEM"] }` (roles: `Docente`, `Preparador`, `Admin`).
2. **Compartirle las hojas de cálculo** con permiso para editar (botón «Compartir» de Google en cada hoja; la pantalla
   *Usuarios* tiene los enlaces). El sitio no puede compartirlas. Si falta este paso, al entrar se le avisa a la
   persona qué tiene que pedir.

**Qué se pierde frente al conector.**
- **Los roles los hace cumplir solo la interfaz.** Como cada miembro puede editar las hojas en Google, un docente podría
  abrirlas y cambiar el inventario, o darse otro rol en `Usuarios`. Con el conector los miembros no tienen acceso a la
  hoja y las reglas se revisan en cada pedido. El modo directo es para equipos que se tienen confianza.
- **No hay correos automáticos.** Donde el conector avisa (solicitud nueva, solicitud preparada), acá aparece un botón
  que abre el programa de correo de la persona con el mensaje ya escrito; lo envía ella.
- **Google muestra «app no verificada».** El permiso `spreadsheets` es de los que Google llama sensibles: hasta que la
  aplicación pase la verificación de Google, cada persona ve ese aviso (Configuración avanzada → Ir a…), o hay que
  cargar las cuentas como usuarios de prueba en la pantalla de consentimiento (hasta 100).
- Dos personas guardando a la vez no se pisan filas (la fila se busca por su ID justo antes de escribir), pero no hay
  un candado como en el conector.
- Una huella no es un secreto fuerte: quien conozca o adivine un correo puede comprobar si está en la lista. Sirve
  para no publicar la nómina, no para ocultarla de alguien decidido.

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
npm test    # prueba el conector y el modo directo con un Google simulado (test/fake-google.js)
```

Estructura: `index.html` portada · `app/` panel · `r/` página pública · `assets/` código y estilos ·
`apps-script/Code.gs` conector · `vendor/` Tabler, íconos y generador de QR.

## Licencia

Gestionado es software libre: se distribuye bajo la [GNU General Public License, versión 3 o posterior](LICENSE).
Podés usarlo, estudiarlo, modificarlo y compartirlo; si distribuís una versión modificada, tiene que seguir siendo
libre bajo la misma licencia. Se ofrece sin garantía.

Lo que está en `vendor/` (Tabler, sus íconos y el generador de QR) y las dependencias de `horarios/` conservan sus
propias licencias, que son compatibles con esta.
