import { personalUrl } from '../src/personalUrl.js';

export function getAccessInfo(req, { publicUrl = process.env.PUBLIC_URL || process.env.PASSKEY_ORIGIN || '' } = {}) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  const protocol = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' ? 'https' : 'http';
  const configured = personalUrl(publicUrl);
  const requestUrl = personalUrl(`${protocol}://${host}/`);
  const urls = [...new Set([configured, requestUrl].filter(Boolean))];
  return { primary: urls[0] || '', urls, requiresHttps: !urls.length };
}
