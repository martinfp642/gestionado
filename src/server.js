const path = require('path');
const express = require('express');
const cfg = require('./config');
const { session, csrf } = require('./session');
const L = require('./lib');

const app = express();
const nm = (p) => path.join(__dirname, '..', 'node_modules', p);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use('/vendor/tabler', express.static(nm('@tabler/core/dist'), { maxAge: '7d' }));
app.use('/vendor/icons', express.static(nm('@tabler/icons-webfont/dist'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use((req, res, next) => {
  res.set({ 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://*.googleusercontent.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'" });
  next();
});
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(session);
app.use((req, res, next) => {
  Object.assign(res.locals, { cfg, L, user: null, path: req.path, flash: req.session.flash || null });
  delete req.session.flash;
  next();
});

app.get('/', (req, res) => (req.session.uid ? res.redirect('/app') : res.render('landing', { error: req.query.error })));
app.use(require('./routes/auth'));
app.use('/app', csrf, require('./routes/app'));
app.use(require('./routes/public'));

app.use((req, res) => res.status(404).render('public/message', { title: 'No encontramos esa página', icon: 'map-search', tone: 'secondary', text: 'Revisá que el enlace esté completo.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.reauth && req.path.startsWith('/app')) return res.redirect('/auth/google');
  console.error(err);
  res.status(500).render('public/message', { title: 'Algo salió mal', icon: 'alert-triangle', tone: 'danger', text: 'No pudimos completar la operación. Probá de nuevo en unos minutos.' });
});

if (require.main === module) {
  app.listen(cfg.port, () => console.log(`Gestionado en ${cfg.baseUrl} (${cfg.googleMode ? 'Google' : 'MODO LOCAL de prueba'})`));
}
module.exports = app;
