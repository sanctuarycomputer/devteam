// kit-1010 ruling 1 (kit-1008 ruling 3's pattern): Settings' every call into another hub view, through ported().
// Until that view's port, a stub's throw gives the fallback: an exact copy (lib/hub-settings-copies.ts), or null
// for boxLine (Settings then draws a laptop's This machine). A later ticket imports the ported views instead.
import { ported } from '../../lib/hub-shell-guard';
import { agoTextCopy, elCopy, pluralCopy, tLineCopy } from '../../lib/hub-settings-copies';
import { agoText, boxLine, el, plural } from '../hub-overview';
import { tLine } from '../hub-threads';

export const _el = (...a: Parameters<typeof el>) => ported('el', () => el(...a), () => elCopy(...(a as Parameters<typeof elCopy>)));
export const _agoText = (...a: Parameters<typeof agoText>) => ported('agoText', () => agoText(...a), () => agoTextCopy(...(a as Parameters<typeof agoTextCopy>)));
export const _plural = (...a: Parameters<typeof plural>) => ported('plural', () => plural(...a), () => pluralCopy(...(a as Parameters<typeof pluralCopy>)));
export const _boxLine = (...a: Parameters<typeof boxLine>) => ported('boxLine', () => boxLine(...a), () => null);
export const _tLine = (...a: Parameters<typeof tLine>) => ported('tLine', () => tLine(...a), () => tLineCopy(...(a as Parameters<typeof tLineCopy>)));
