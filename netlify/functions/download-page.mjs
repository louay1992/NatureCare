import {getDatabase} from '@netlify/database';
import {getStore} from '@netlify/blobs';
import {authRpc, downloadRequest} from '../downloads/service.mjs';
import '../../app-config.js';
import preview from '../../config/shared-preview.public.json' with {type:'json'};

export default async function downloads(req, context) {
  const production = context.deploy.context === 'production';
  const name = production ? 'nc-downloads-published' : 'nc-downloads-review-' + context.deploy.id;
  const rpc = authRpc(production ? globalThis.DELIVERY_CONFIG : preview, req.headers.get('authorization'));
  return downloadRequest(req, {
    rpc, production, db: () => getDatabase().pool,
    storage: () => getStore({name,consistency:'strong'}),
  });
}
export const config = {path:'/api/download-page',rateLimit:{windowSize:60,windowLimit:240,aggregateBy:['ip']}};
