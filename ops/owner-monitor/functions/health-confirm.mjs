import { getStore } from '@netlify/blobs';
import { scheduled } from '../../../scripts/health/cadence.mjs';

export const config = { schedule: '2-59/5 * * * *' };
export default (request, context) => scheduled('confirm', request, context, getStore);
