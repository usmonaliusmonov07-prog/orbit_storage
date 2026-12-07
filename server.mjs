const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error('Orbit Storage uchun Node.js 22.13+ kerak. Node.js 24 yoki yangiroq versiyani o‘rnating.'); process.exit(1);
}
try { process.loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
let app;
try {
  const { createApplication } = await import('./src/app.mjs');
  app = await createApplication();
  const url = await app.listen();
  console.log(`\n  ORBIT STORAGE  v3.0.0\n  Local: ${url}\n  Storage: ${app.config.directory}\n  To‘xtatish: Ctrl+C\n`);
} catch (error) {
  console.error(error.code === 'EADDRINUSE' ? 'Port band. .env faylida PORT=5050 qilib qayta ishga tushiring.' : error.message);
  if (app) await app.close(); process.exit(1);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { console.log('\nFaol ishlar tugatilmoqda…'); await app.close(); process.exit(0); });
