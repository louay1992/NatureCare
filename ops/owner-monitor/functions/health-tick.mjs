import { getStore } from '@netlify/blobs';
import { scheduled } from '../../../scripts/health/cadence.mjs';

export const config = { schedule: '*/5 * * * *' };
export default (request, context) => scheduled('tick', request, context, getStore);
