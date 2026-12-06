/** Language handling and public website address rules (no database needed). */
const test = require('node:test');
const assert = require('node:assert/strict');
const i18n = require('../../i18n');
const { publicUrlProblem } = require('../../services/settingsService');

test('unsupported languages fall back to English', () => {
  assert.equal(i18n.normalize('de'), 'en');
  assert.equal(i18n.normalize('FR'), 'fr');
  assert.equal(i18n.normalize(undefined), 'en');
});

test('every locale defines the same message templates as English', () => {
  const keys = (o) => Object.keys(o).sort();
  for (const lang of ['fr', 'rw', 'sw']) {
    assert.deepEqual(keys(i18n.LOCALES[lang].templates), keys(i18n.LOCALES.en.templates), `templates differ for ${lang}`);
  }
});

test('API messages are translated, unknown ones are kept as-is', () => {
  const fr = i18n.translate('fr', 'Preferences saved.');
  assert.ok(fr && fr !== 'Preferences saved.');
  assert.equal(i18n.translate('fr', 'Some unknown sentence'), 'Some unknown sentence');
  assert.equal(i18n.translate('en', 'Preferences saved.'), 'Preferences saved.');
});

test('QR / public URL never accepts local or private addresses', () => {
  for (const bad of ['http://localhost:5000', 'http://127.0.0.1', 'http://192.168.1.5', 'http://10.0.0.2',
    'http://172.20.0.1', 'ftp://example.org', 'https://user:pass@example.org', 'not a url']) {
    assert.ok(publicUrlProblem(bad), `${bad} should be rejected`);
  }
  assert.equal(publicUrlProblem('https://goodlife-clinics.onrender.com'), null);
});
