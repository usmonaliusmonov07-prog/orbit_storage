import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Payme and CLICK links are official handoffs, not an automatic payment checkout', async () => {
  const ui = await readFile(new URL('../public/billing-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /https:\/\/m\.paycom\.uz\//);
  assert.match(ui, /https:\/\/my\.click\.uz\//);
  assert.match(ui, /target="_blank" rel="noopener noreferrer"/);
  assert.match(ui, /\$\{paymentSites\}/); // available on billing page and receipt form
  assert.match(ui, /karta va summa avtomatik yuborilmaydi/i);
});
