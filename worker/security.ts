import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
const encoder = new TextEncoder();
export const bytes = (s: string) => encoder.encode(s);
export const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(n => n.toString(16).padStart(2,'0')).join('');
export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256',bytes(s)));
export const now = () => Math.floor(Date.now()/1000);
export const equal = (a: string,b: string) => {
  let diff = a.length ^ b.length;
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i)||0);
  return diff === 0;
};
export async function mac(key: string, value: string, algorithm = 'SHA-256') {
  const k = await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:algorithm},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',k,bytes(value)));
}
export function phone(input: string) {
  const p = parsePhoneNumberFromString(input,{extract:false});
  if (!p?.isValid() || p.ext) throw new Error('Numéro WhatsApp international invalide.');
  return p.number;
}
export function normalizeContactKey(key: string | undefined) {
  const normalized=key?.trim().toLowerCase();
  return normalized && /^[a-f0-9]{64}$/.test(normalized) ? normalized : null;
}
async function contactCipher(key:string,usage:'encrypt'|'decrypt') {
  const normalized=normalizeContactKey(key);
  if(!normalized) throw new Error('Chiffrement indisponible.');
  return crypto.subtle.importKey('raw',decode(normalized),'AES-GCM',false,[usage]);
}
export async function seal(key: string, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await contactCipher(key,'encrypt');
  return hex(iv)+'.'+hex(await crypto.subtle.encrypt({ name:'AES-GCM',iv },k,bytes(JSON.stringify(value))));
}
const decode = (value:string) => Uint8Array.from(value.match(/../g) ?? [],part => parseInt(part,16));
export async function unseal(key: string,value: string) {
  const [iv,data] = value.split('.');
  const k = await contactCipher(key,'decrypt');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},k,decode(data))));
}
export async function password(value: string, salt = token()) {
  const iterations=600000;
  const key=await crypto.subtle.importKey('raw',bytes(value),'PBKDF2',false,['deriveBits']);
  try {
    const derived=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations},key,256);
    return salt+'.'+hex(derived);
  } catch(error) {
    // Some Workers runtimes cap the native iteration count independently of the CPU budget.
    if(!(error instanceof Error) || (error.name!=='NotSupportedError'&&!/iteration counts above/i.test(error.message))) throw error;
    const derived=await pbkdf2Async(sha256,bytes(value),bytes(salt),{c:iterations,dkLen:32});
    return salt+'.'+hex(derived);
  }
}
export async function totp(secret: string, code: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map(c => alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const raw = Uint8Array.from(bits.match(/.{8}/g) ?? [],part => parseInt(part,2));
  const key = await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-1'},false,['sign']);
  for (const offset of [-1,0,1]) {
    const counter = new DataView(new ArrayBuffer(8));
    counter.setBigUint64(0,BigInt(Math.floor(now()/30)+offset));
    const data = new Uint8Array(await crypto.subtle.sign('HMAC',key,counter));
    const position = data[19]&15;
    const value = (new DataView(data.buffer).getUint32(position)&0x7fffffff)%1000000;
    if (equal(String(value).padStart(6,'0'),code)) return true;
  }
  return false;
}
