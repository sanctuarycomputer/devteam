// kit-1009: the Overview's one call into another hub view, through ported() (kit-1008 ruling 3): paintOverview's
// tlDraw() (hub.html 1968). Until kit-1011 the hub-threads stub's throw gives nothing and one warning,
// "hub-shell: tlDraw: not ported: hub-threads". kit-1012 deletes this file and calls tlDraw from its view.
import { ported } from '../../lib/hub-shell-guard';
import { tlDraw } from '../hub-threads';

export const _tlDraw = (...a: Parameters<typeof tlDraw>) => ported('tlDraw', () => tlDraw(...a));
