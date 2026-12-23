// Exige já o resultado correto nos defeitos conhecidos: mostra o que falta corrigir. É normal reprovar.
process.env.RIGOROSO = '1';
module.exports = require('./playwright.config.js');
