const cfg = require('../config');
module.exports = cfg.googleMode ? require('./google') : require('./local');
