import { setTimeout as sleep } from 'node:timers/promises';

// Probe the first Edge worker on the isolated stack before creating any staff.
// Only cold-start failures on this read-only preflight qualify for another attempt.
export async function waitForStaff(http, origin, pause = sleep) {
  for (let attempt = 0; ; attempt++) {
    const {status, data} = await http('/functions/v1/staff-create', {method: 'OPTIONS', headers: {origin}});
    if (status === 200 || status === 204) return;
    if (attempt >= 4 || status < 500 || data?.code !== 'BOOT_ERROR') {
      throw Error('staff-create preflight: ' + status + ' ' + (data?.code || 'unexpected response'));
    }
    const delay = 2000 * (attempt + 1);
    console.warn('staff-create: isolated worker BOOT_ERROR, checking readiness again in ' + delay + 'ms');
    await pause(delay);
  }
}
