// Links to call or message a customer from her saved local number (09xxxxxxxx). WhatsApp needs the
// international form (9639xxxxxxxx); a number that is not a Syrian mobile gets no WhatsApp link.
const local = (phone: string) => phone.replace(/[^\d]/g, "").replace(/^00963|^963/, "0");

export function callLink(phone: string) {
  const d = local(phone);
  return d.length >= 7 ? `tel:${d}` : undefined;
}

export function whatsappLink(phone: string, message?: string) {
  const d = local(phone);
  if (!/^09\d{8}$/.test(d)) return undefined;
  return `https://wa.me/963${d.slice(1)}` + (message ? `?text=${encodeURIComponent(message)}` : "");
}

export const orderMessage = (name: string, orderNo?: number) =>
  `مرحباً ${name}، معك مسوّقة NatureCare` + (orderNo ? ` بخصوص طلبك رقم ${orderNo}.` : ".");
