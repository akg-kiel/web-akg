import { Buffer } from 'node:buffer';
import { readBytes, type Options } from './churchtools.ts';

// ChurchTools supplies small, already cropped thumbnails. Request these without
// a login token and inline them so no identifier or upstream URL reaches the browser.
const image = /^https:\/\/akg-kiel\.church\.tools\/images\/[1-9]\d*\/[a-f0-9]{64}$/;
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const jpeg = Buffer.from('ffd8ff', 'hex');

export async function thumbnail(url: unknown, options: Options, signal: AbortSignal) {
  if (typeof url !== 'string' || !image.test(url)) return null;
  try {
    const response = await (options.fetch ?? fetch)(url, {
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      signal
    });
    const type = response.headers.get('content-type');
    if (
      response.status !== 200 ||
      response.redirected ||
      (type !== 'image/jpeg' && type !== 'image/png')
    ) {
      await response.body?.cancel();
      return null;
    }
    const bytes = await readBytes(response, 96 * 1024);
    const signature = type === 'image/png' ? png : jpeg;
    if (!bytes.subarray(0, signature.length).equals(signature)) return null;
    // Do not forward originals carrying EXIF, comments, IPTC or embedded text.
    if (
      type === 'image/png'
        ? /eXIf|[iz]TXt|tEXt/.test(bytes.toString('latin1'))
        : /\xff[\xe1\xed\xfe]/.test(bytes.toString('latin1'))
    )
      return null;
    return 'data:' + type + ';base64,' + bytes.toString('base64');
  } catch {
    // One missing picture should not hide the rest of the team.
    return null;
  }
}
