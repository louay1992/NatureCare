export function localPhone(input) {
  const digits = String(input).trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[ ()-]/g,'');
  return digits.replace(/^(?:\+963|00963|963|(?=9\d{8}$))/, '0');
}
