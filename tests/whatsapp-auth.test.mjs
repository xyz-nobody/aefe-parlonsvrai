import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {password,seal} from '../worker/security.ts';
import {exportJWK,generateKeyPair,SignJWT} from 'jose';

const origin='https://aefe-parlonsvrai.org';
const school=randomUUID(), admin=randomUUID(), account=randomUUID();
const secret='A'.repeat(64),adminPassword='Test admin password 2026';
const adminCookie='__Host-aefe='+'a'.repeat(64);
const hash=s=>createHash('sha256').update(s).digest('hex');
let mf,db,providerChecks=0,session;
let verifiedPhone=true;
let nonce,username;
const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
const one=(sql,...args)=>db.prepare(sql).bind(...args).first();

async function request(path,body,cookie) {
  const headers={...(body!==undefined?{Origin:origin,'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})};
  const res=await mf.dispatchFetch(origin+'/api'+path,{redirect:'manual',method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
  const json=res.headers.get('Content-Type')?.includes('application/json')?await res.json():null;
  return {status:res.status,headers:res.headers,json};
}
const cookie=(response,name)=>response.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0];
const callback='/auth/whatsapp/callback';
const start=(purpose='parent',returnTo)=>request('/auth/whatsapp/start',{purpose,returnTo});
const finish=(attempt,override={})=>{
  const authorization=new URL(attempt.json.authorizationUrl);
  nonce=override.nonce??authorization.searchParams.get('nonce');
  const state=override.state??authorization.searchParams.get('state');
  const browser=override.cookie??cookie(attempt,'__Host-aefe-whatsapp-oauth');
  return request(callback+'?'+new URLSearchParams({state,code:'mock-code'}),undefined,browser);
};
before(async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const jwk={...await exportJWK(publicKey),kid:'test-key',alg:'RS256'};
  const bundle=await build({entryPoints:['worker/index.ts'],bundle:true,format:'esm',platform:'browser',write:false});
  mf=new Miniflare(convertV4MiniflareOptions({
    modules:[{type:'ESModule',path:'index.mjs',contents:bundle.outputFiles[0].text}],compatibilityDate:'2026-11-27',d1Databases:['DB'],
    bindings:{APP_ENV:'production',PUBLIC_ORIGIN:origin,CONTACT_KEY:' '+secret+'\n',PHONE_INDEX_KEY:'8'.repeat(64),
      AUTHACTION_DOMAIN:'test.eu.authaction.com',AUTHACTION_CLIENT_ID:'spa-client',AUTHACTION_WHATSAPP_ONLY:'true'},
    outboundService:async req=>{
      const u=new URL(req.url);
      assert.equal(u.origin,'https://test.eu.authaction.com');
      if(u.pathname==='/oauth2/token') {
        providerChecks++;
        const form=new URLSearchParams(await req.text());
        assert.equal(form.get('client_id'),'spa-client');
        assert.equal(form.get('grant_type'),'authorization_code');
        assert.equal(form.get('redirect_uri'),origin+'/api'+callback);
        assert.equal(form.get('code'),'mock-code');
        assert.match(form.get('code_verifier'),/^[a-f0-9]{64}$/);
        assert.equal(form.has('client_secret'),false);
        const idToken=await new SignJWT({nonce,username}).setProtectedHeader({alg:'RS256',kid:'test-key'})
          .setIssuer(u.origin+'/').setAudience('spa-client').setSubject('verified-user').setIssuedAt().setExpirationTime('5m').sign(privateKey);
        return Response.json({access_token:'mock-token',id_token:idToken});
      }
      if(u.pathname==='/.well-known/jwks.json') return Response.json({keys:[jwk]});
      if(u.pathname==='/oauth2/user') {
        assert.equal(req.headers.get('Authorization'),'Bearer mock-token');
        return Response.json({sub:'verified-user',phone_number:'+33698765432',phone_number_verified:verifiedPhone});
      }
      return new Response(null,{status:404});
    }
  }));
  db=await mf.getD1Database('DB');
  for(const file of (await readdir('migrations')).sort()) await db.exec((await readFile('migrations/'+file,'utf8')).replaceAll('\n',' '));
  await run("INSERT INTO schools(id,name,country,city,status,source) VALUES(?,'École','Maroc','Rabat','direct','https://example.org')",school);
  await run("INSERT INTO accounts(id,username,password,role,temporary) VALUES(?,'admin','unused','admin',0),(?,'observer','unused','observer',1)",admin,account);
  await run('UPDATE accounts SET password=?,totp=? WHERE id=?',await password(adminPassword),await seal(secret,'A'.repeat(32)),admin);
  await run('INSERT INTO sessions(hash,account_id,expires) VALUES(?,?,?)',hash('a'.repeat(64)),admin,Math.floor(Date.now()/1000)+3600);
});
after(async()=>{await mf?.dispose();});

test('Le retour hébergé refuse un numéro sans confirmation et conserve la destination',async()=>{
  verifiedPhone=false;
  try {
    const dossier=randomUUID();
    const response=await finish(await start('parent','/soutenir?dossier='+dossier));
    assert.equal(response.status,303);
    assert.equal(response.headers.get('Location'),'/soutenir?dossier='+dossier+'&wa_error=phone');
    assert.equal(cookie(response,'__Host-aefe'),undefined);
  } finally {
    verifiedPhone=true;
  }
});

test('Le retour hébergé refuse un jeton signé avec un nonce différent',async()=>{
  const response=await finish(await start(),{nonce:'wrong-nonce'});
  assert.equal(response.headers.get('Location'),'/suivi?wa_error=oidc-nonce');
  assert.equal(cookie(response,'__Host-aefe'),undefined);
});

test('Le dépôt exige WhatsApp sans captcha en production et la session donne accès au suivi',async()=>{
  const body={key:randomUUID(),school,category:'Autre',title:'Doléance',original:'Un fait',desired:'Un changement',applicant:{first:'Camille',last:'Nom du déclarant'},relationship:'Parent d’élève',student:{first:'Prénom privé',last:'Nom privé',className:'Autre'},consent:{public:true,allAssociations:true,associationReview:true,shareOriginal:true}};
  assert.equal((await request('/submit',body)).status,401);
  const attempt=await start();
  assert.equal(attempt.status,200,JSON.stringify(attempt.json));
  const authorization=new URL(attempt.json.authorizationUrl);
  assert.equal(authorization.origin,'https://test.eu.authaction.com');
  assert.equal(authorization.pathname,'/oauth2/authorize');
  assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
  assert.match(authorization.searchParams.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);
  assert.match(attempt.headers.getSetCookie()[0],/HttpOnly; SameSite=Lax/);
  const previousChecks=providerChecks;
  assert.equal((await finish(attempt,{state:'f'.repeat(64)})).headers.get('Location'),'/suivi?wa_error=retry');
  assert.equal(providerChecks,previousChecks);
  verifiedPhone=false;
  username='+33698765432';
  const verified=await finish(attempt);
  verifiedPhone=true;
  username=undefined;
  assert.equal(verified.status,303);
  assert.equal(verified.headers.get('Location'),'/suivi');
  session=cookie(verified,'__Host-aefe');
  assert.ok(session);
  assert.equal((await finish(attempt)).headers.get('Location'),'/suivi?wa_error=retry');
  const me=(await request('/session',undefined,session)).json;
  assert.equal(me.role,'parent');assert.equal(me.whatsapp,true);assert.equal(me.verified,false);
  assert.equal((await request('/submit',{...body,key:randomUUID(),relationship:'Élève'},session)).status,422);
  assert.equal((await request('/submit',{...body,key:randomUUID(),applicant:undefined},session)).status,422);
  assert.equal((await request('/submit',{...body,key:randomUUID(),student:{className:'Classe hors liste'}},session)).status,422);
  assert.equal((await request('/submit',body,session)).status,201);
  const state=(await request('/parent/dashboard',undefined,session)).json;
  assert.equal(state.cases.length,1);
  assert.equal(state.cases[0].publication,'proposed');
  assert.equal(state.cases[0].verification,'pending');
  assert.ok(state.cases[0].consents.some(c=>c.audience==='ape_review'));
  assert.deepEqual(state.cases[0].student,body.student);
  assert.equal(state.cases[0].student_details,undefined);
  assert.doesNotMatch((await one('SELECT student_details FROM requests WHERE id=?',state.cases[0].id)).student_details,/Prénom privé|Nom privé|Autre/);
  assert.equal((await request('/cases')).json.total,0);
  assert.equal((await one('SELECT COUNT(*) FROM whatsapp_parent_identities'))['COUNT(*)'],1);
});

test('Les comptes professionnels utilisent un mot de passe temporaire, sans CAPTCHA',async()=>{
  assert.equal((await start('professional')).status,422);
  const created=await request('/admin/account',{username:'Nouvel-observateur',role:'observer'},adminCookie);
  assert.equal(created.status,200);
  assert.ok(created.json.temporaryPassword);
  const credentials={username:'Nouvel-observateur',password:created.json.temporaryPassword};
  const initial=await request('/login',credentials);
  assert.equal(initial.status,200);
  assert.deepEqual(initial.json,{ok:true,role:'observer',temporary:true});
  const professional=cookie(initial,'__Host-aefe');
  assert.equal((await request('/workspace',undefined,professional)).status,403);
  const next='Nouveau mot de passe solide';
  assert.equal((await request('/password',{current:credentials.password,next},professional)).status,200);
  assert.equal((await request('/workspace',undefined,professional)).status,200);
  assert.equal((await request('/workspace/position',{},professional)).status,403);
  assert.equal((await request('/admin/account-access',{id:created.json.reference,active:false},adminCookie)).status,200);
  assert.equal((await request('/workspace',undefined,professional)).status,403);
  assert.equal((await request('/session',undefined,session)).json.role,'parent');
});

test('La connexion administrateur conserve le TOTP et accepte une requête sans CAPTCHA',async()=>{
  const credentials={username:'admin',password:adminPassword};
  assert.equal((await request('/login',credentials)).status,401);
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const result=createHmac('sha1',Buffer.alloc(20)).update(counter).digest();
  const offset=result.at(-1)&15;
  const code=String((result.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
  const signedIn=await request('/login',{...credentials,code});
  assert.equal(signedIn.status,200);
  assert.deepEqual(signedIn.json,{ok:true,role:'admin',temporary:false});
  assert.equal((await request('/login',{...credentials,code})).status,401);
});

test('Un soutien WhatsApp reste en attente et peut être retiré avant comptabilisation',async()=>{
  const owner=randomUUID(), record=randomUUID();
  await run("INSERT INTO parents(id,phone_index,contact,verified_at) VALUES(?,'another-phone','unused',CURRENT_TIMESTAMP)",owner);
  await run("INSERT INTO requests(id,parent_id,school_id,category,title,original,desired,relationship,verification,publication) VALUES(?,?,?,'Autre','Titre privé','original','demande','Parent','verified','published')",record,owner,school);
  await run("INSERT INTO consents(kind,record_id,audience,granted) VALUES('case',?,'public',1)",record);
  await run("INSERT INTO versions(id,kind,record_id,audience,title,body,author,approved_at,validated_at) VALUES(?,'case',?,'public','Titre public','Texte public',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",randomUUID(),record,admin);
  const vote=()=>request('/support',{key:randomUUID(),school,request:record},session);
  const results=await Promise.all([vote(),vote()]);
  for(const result of results) assert.ok([200,201].includes(result.status),JSON.stringify(result.json));
  assert.equal(results[0].json.reference,results[1].json.reference);
  assert.equal((await request('/cases/'+record)).json.supports,0);
  assert.equal((await request('/parent/dashboard',undefined,session)).json.pendingSupports.length,1);
  assert.equal((await request('/parent/withdraw-support',{request:record},session)).status,200);
  assert.equal((await request('/parent/dashboard',undefined,session)).json.pendingSupports.length,0);
});

test('Le clic puis la confirmation WhatsApp enregistrent un seul soutien sans vérification du lien scolaire',async()=>{
  const owner=randomUUID(), record=randomUUID();
  await run("INSERT INTO parents(id,phone_index,contact) VALUES(?,'support-case-owner','unused')",owner);
  await run("INSERT INTO requests(id,parent_id,school_id,category,title,original,desired,relationship,verification,publication) VALUES(?,?,?,'Autre','Titre privé','original','demande','Parent','verified','published')",record,owner,school);
  await run("INSERT INTO consents(kind,record_id,audience,granted) VALUES('case',?,'public',1)",record);
  await run("INSERT INTO versions(id,kind,record_id,audience,title,body,author,approved_at,validated_at) VALUES(?,'case',?,'public','Doléance soutenue','Texte public',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",randomUUID(),record,admin);
  const endpoint='/cases/'+record+'/support';
  assert.equal((await request(endpoint,{})).status,401);
  assert.equal((await request('/auth/whatsapp/start',{supportRequest:randomUUID()})).status,404);
  const attempt=await request('/auth/whatsapp/start',{supportRequest:record});
  assert.equal(attempt.status,200);
  assert.equal((await request('/cases/'+record)).json.supports,0);
  const completed=await finish(attempt);
  assert.equal(completed.headers.get('Location'),'/soutenir?dossier='+record);
  const browserSession=cookie(completed,'__Host-aefe');
  assert.ok(browserSession);
  assert.deepEqual((await request(endpoint,undefined,browserSession)).json,{supported:true});
  await finish(attempt);
  const repeated=await Promise.all([1,2].map(()=>request(endpoint,{},browserSession)));
  assert.ok(repeated.every(result=>result.status===200));
  const item=(await request('/cases/'+record)).json;
  assert.equal(item.supports,1);
  assert.equal(item.parent_supports,0);
  assert.deepEqual(item.supporters,[]);
  assert.equal((await request('/parent/withdraw-support',{request:record},browserSession)).status,200);
  assert.equal((await request('/cases/'+record)).json.supports,0);
});

test('Une doléance en attente reste accessible dans le suivi avec une colonne ou un détail privé indisponible',async()=>{
  const pending=await one("SELECT id,student_details FROM requests WHERE verification='pending' AND title='Doléance'");
  await run('ALTER TABLE versions DROP COLUMN public_first_name');
  await run("UPDATE requests SET student_details='invalid-ciphertext' WHERE id=?",pending.id);
  try {
    const response=await request('/parent/dashboard',undefined,session);
    assert.equal(response.status,200,JSON.stringify(response.json));
    const item=response.json.cases.find(r=>r.id===pending.id);
    assert.equal(item.title,'Doléance');
    assert.equal(item.verification,'pending');
    assert.equal(item.private_details_unavailable,true);
    assert.equal(item.student_details,undefined);
    const failed=await request('/submit',{key:randomUUID(),school,category:'Autre',title:'Dépôt sans migration',
      original:'Un fait',desired:'Une réponse',relationship:'Parent d’élève',applicant:{first:'Camille',last:'Nom du déclarant'},
      consent:{public:true},confirmPublicSubmission:true},session);
    assert.equal(failed.status,503);
    assert.match(failed.json.error,/D1-SCHEMA/);
    assert.equal(await one("SELECT id FROM requests WHERE title='Dépôt sans migration'"),null);
    assert.match((await request('/cases')).json.error,/D1-SCHEMA/);
  } finally {
    await run('ALTER TABLE versions ADD COLUMN public_first_name TEXT');
    await run('UPDATE requests SET student_details=? WHERE id=?',pending.student_details,pending.id);
  }
});

test('Une migration de connexion absente renvoie une référence de schéma',async()=>{
  await run('ALTER TABLE whatsapp_hosted_signins RENAME TO whatsapp_hosted_signins_test');
  try {
    const response=await start();
    assert.equal(response.status,503);
    assert.match(response.json.error,/WA-D1-SCHEMA/);
    assert.doesNotMatch(response.json.error,/SQLITE|whatsapp_hosted_signins/);
  } finally {
    await run('ALTER TABLE whatsapp_hosted_signins_test RENAME TO whatsapp_hosted_signins');
  }
});
