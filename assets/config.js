// Configuración pública de Gestionado.
// El ID de cliente de OAuth es PÚBLICO por diseño: puede quedar en el repositorio.
// NUNCA pongas acá un "client secret" (el flujo de navegador no lo usa). La seguridad la da
// la lista de «Orígenes autorizados de JavaScript» del cliente en Google Cloud.
window.GESTIONADO = {
  // Pegá acá el «ID de cliente» (termina en .apps.googleusercontent.com):
  GOOGLE_CLIENT_ID: '18740301115-uk8ads2rrp5r5vqmijbk03ijjng5mk5b.apps.googleusercontent.com',
  ROOT_FOLDER: 'Gestionado Archivos',
  // Conector central (Google Apps Script). Se instala UNA sola vez, en una cuenta de Google
  // dedicada a Gestionado; los organizadores no instalan nada. Ver README.
  // URL de la aplicación web (termina en /exec):
  CONNECTOR_URL: '',
  // Correo de la cuenta donde está instalado (el panel le comparte cada hoja que crea):
  CONNECTOR_EMAIL: '',
};
