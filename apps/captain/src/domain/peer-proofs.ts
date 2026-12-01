export type PeerProofRecord = { id: string; name: string; mime_type: string; size_bytes: number; bucket: string; path: string; created_at: string };
export type PeerProofIntent = { id: string; bucket: string; path: string; confirmed: boolean };
export const peerProofMaxBytes = 10 * 1024 * 1024;
export const peerProofTypes = ["image/jpeg", "image/png", "application/pdf"];
export function validatePeerProof(file: { name: string; mimeType?: string | null; size?: number }) {
  if (!file.name.trim() || file.name.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(file.name)) throw Error("اسم المرفق غير صالح؛ اختر اسماً حتى120حرفاً.");
  if (!file.mimeType || !peerProofTypes.includes(file.mimeType)) throw Error("اختر صورة JPEG أو PNG أو مستند PDF.");
  if (!Number.isInteger(file.size) || !file.size || file.size < 1 || file.size > peerProofMaxBytes) throw Error("حجم المرفق يجب أن يكون من بايت واحد حتى10MB.");
  return { name: file.name.trim(), mimeType: file.mimeType, size: file.size };
}
