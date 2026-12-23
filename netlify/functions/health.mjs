import '../../app-config.js';
import preview from '../../config/shared-preview.public.json' with {type:'json'};
import {checkHealth, healthResponse} from '../health.mjs';

export default async function health(req, context) {
  const config = context.deploy.context === 'production' ? globalThis.DELIVERY_CONFIG : preview;
  return healthResponse(await checkHealth({config}));
}
export const config = {path:'/api/health',method:['GET','HEAD'],rateLimit:{windowSize:60,windowLimit:60,aggregateBy:['ip']}};
