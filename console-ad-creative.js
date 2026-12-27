const bucket = 'ads-creatives';
const pathPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|mov)$/;

export async function signAdsCreative(backend, reference) {
  const prefix = bucket + '/';
  if (typeof reference !== 'string' || !reference.startsWith(prefix) || !pathPattern.test(reference.slice(prefix.length))) {
    throw new Error('مرجع مادة الإعلان غير صالح.');
  }
  const { data, error } = await backend.client.storage.from(bucket).createSignedUrl(reference.slice(prefix.length), 120);
  if (error || !data?.signedUrl) throw new Error('تعذّر فتح مادة الإعلان. يلزم التأكد من صلاحية الوصول ثم إعادة المحاولة.');
  return data.signedUrl;
}
