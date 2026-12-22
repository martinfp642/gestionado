// Configuración pública de Gestionado.
// El ID de cliente de OAuth es PÚBLICO por diseño: puede quedar en el repositorio.
// NUNCA pongas acá un "client secret" (el flujo de navegador no lo usa). La seguridad la da
// la lista de «Orígenes autorizados de JavaScript» del cliente en Google Cloud.
window.GESTIONADO = {
  // Pegá acá el «ID de cliente» (termina en .apps.googleusercontent.com):
  GOOGLE_CLIENT_ID: '18740301115-uk8ads2rrp5r5vqmijbk03ijjng5mk5b.apps.googleusercontent.com',
  ROOT_FOLDER: 'Gestionado Archivos',
  // Alojamiento de imágenes para «Firmas de correo» (Cloudinary, plan gratuito, «unsigned upload»).
  // Los dos valores son PÚBLICOS por diseño. NUNCA pongas acá el «API secret» de Cloudinary.
  // Vacíos: las firmas ofrecen Google Drive o GitHub.
  IMG_CLOUD: '',   // «Cloud name»
  IMG_PRESET: '',  // nombre del «upload preset» sin firma
};
