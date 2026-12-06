/**
 * Public (no sign-in) endpoints used by the homepage: site configuration and
 * the QR code that lets people open the website on their phone.
 */
const QRCode = require('qrcode');
const AppError = require('../utils/AppError');
const settingsService = require('../services/settingsService');
const i18n = require('../i18n');

/**
 * The configured public address, or (once deployed) the address the site was
 * reached at. A local address such as localhost is never used.
 */
async function resolveSiteUrl(req) {
  const configured = await settingsService.siteUrl();
  if (configured) return configured;
  const host = req.get('host');
  if (!host) return '';
  const inferred = `${req.protocol}://${host}`;
  return settingsService.publicUrlProblem(inferred) ? '' : inferred;
}

async function config(req, res) {
  const settings = await settingsService.get();
  const siteUrl = await resolveSiteUrl(req);
  res.json({
    success: true,
    data: {
      siteUrl: siteUrl || null,
      selfRegistration: settings.selfRegistration,
      languages: i18n.SUPPORTED.map((code) => ({ code, name: i18n.LOCALES[code].name })),
    },
  });
}

/**
 * GET /api/public/qr.(png|svg)  ?download=1 to save as a file.
 * Always encodes the configured public address (never localhost).
 */
async function qr(req, res) {
  const url = await resolveSiteUrl(req);
  if (!url) throw AppError.notFound('The public website address has not been configured yet.');
  const format = req.params.format;
  const options = { errorCorrectionLevel: 'M', margin: 2, color: { dark: '#0f172a', light: '#ffffff' } };
  res.set('Cache-Control', 'private, max-age=300');
  if (req.query.download === '1') res.attachment(`goodlife-clinics-qr.${format}`);
  if (format === 'svg') {
    res.type('image/svg+xml').send(await QRCode.toString(url, { ...options, type: 'svg' }));
  } else {
    res.type('image/png').send(await QRCode.toBuffer(url, { ...options, width: 600 }));
  }
}

module.exports = { config, qr };
