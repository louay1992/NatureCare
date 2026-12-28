import '../../app-config.js';
import preview from '../../config/shared-preview.public.json' with { type: 'json' };
import { ownerHealth } from '../owner-health.mjs';

export default function health(request, context) {
  const production = context.deploy.context === 'production';
  return ownerHealth(request, {
    project: production ? globalThis.DELIVERY_CONFIG : preview,
    env: production ? process.env : {},
  });
}

export const config = {
  path: '/api/owner-health', method: ['GET'],
  rateLimit: { windowSize: 60, windowLimit: 30, aggregateBy: ['ip'] },
};
