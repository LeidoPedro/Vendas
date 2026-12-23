const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './testes',
  outputDir: './resultados/detalhe',
  timeout: 30000,
  retries: 0,              // um teste que só passa à segunda é um defeito, do teste ou da aplicação
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  reporter: [['list'], ['json', { outputFile: 'resultados/resultados.json' }]],
  use: {
    browserName: 'chromium',
    viewport: { width: 390, height: 800 },
    locale: 'pt-PT',
    timezoneId: 'Europe/Lisbon',
    trace: 'off'
  }
});
