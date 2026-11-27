import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32=buf=>buf.reduce((s,b)=>s+b.toString(2).padStart(8,'0'),'').match(/.{1,5}/g).map(b=>alphabet[parseInt(b.padEnd(5,'0'),2)]).join('');
const rl=createInterface({input:process.stdin,output:process.stdout});
const origin=process.argv[2]??'http://localhost:8787';
if(!/^https:\/\/(preprod\.)?aefe-parlonsvrai\.org$|^http:\/\/localhost:8787$/.test(origin)) throw new Error('Origine inattendue.');
try {
  const key=process.env.BOOTSTRAP_TOKEN;
  if(!key || key.length<32) throw new Error('Chargez BOOTSTRAP_TOKEN dans l’environnement du processus.');
  const username=await rl.question('Identifiant du premier administrateur > ');
  const totp=base32(randomBytes(20)), password=randomBytes(24).toString('base64url');
  console.log('Enregistrez cette clé TOTP en lieu sûr dans votre application, en mode temporel SHA1, 6 chiffres, 30 secondes.');
  console.log(totp);
  const code=await rl.question('Code actuel > ');
  const res=await fetch(origin+'/api/bootstrap',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({key,username,password,totp,code})});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error);
  console.log('Compte créé. Mot de passe à enregistrer dans le gestionnaire sécurisé.');
  console.log(password);
} finally {
  rl.close();
}
