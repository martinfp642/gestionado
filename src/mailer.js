// Envío de correos: desde el Gmail del organizador (modo Google) o a una bandeja de prueba (modo local).
const cfg = require('./config');
const db = require('./db');
const { api, SCOPES } = require('./google');

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const header = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

function canSend(user) {
  return !cfg.googleMode || (user.scopes || '').split(' ').includes(SCOPES.gmail);
}
async function send(owner, to, subject, body) {
  if (!cfg.googleMode) {
    db.run('INSERT INTO outbox (to_addr, subject, body) VALUES (?, ?, ?)', to, subject, body);
    return;
  }
  const mime = [
    `To: ${to}`, `Subject: ${header(subject)}`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    b64(body).replace(/(.{76})/g, '$1\r\n'),
  ].join('\r\n');
  await api(owner.id, 'POST', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    { raw: Buffer.from(mime, 'utf8').toString('base64url') });
}
module.exports = { send, canSend };
