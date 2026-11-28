import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';

const origin='https://aefe-parlonsvrai.org';
const school=randomUUID(), admin=randomUUID(), account=randomUUID();
const adminCookie='__Host-aefe='+'a'.repeat(64);
const hash=s=>createHash('sha256').update(s).digest('hex');
let mf,db,transactions=0,providerChecks=0,ready=false,session;
let rejectToken=0;
const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
const one=(sql,...args)=>db.prepare(sql).bind(...args).first();

async function request(path,body,cookie) {
  const headers={...(body!==undefined?{Origin:origin,'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})};
  const res=await mf.dispatchFetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:res.status,headers:res.headers,json:await res.json()};
}
const cookie=(response,name)=>response.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0];
const start=(purpose='parent')=>request('/auth/whatsapp/start',{purpose});
const finish=c=>request('/auth/whatsapp/finish',{},c);
before(async()=>{
  const bundle=await build({entryPoints:['worker/index.ts'],bundle:true,format:'esm',platform:'browser',write:false});
  mf=new Miniflare(convertV4MiniflareOptions({
    modules:[{type:'ESModule',path:'index.mjs',contents:bundle.outputFiles[0].text}],compatibilityDate:'2026-11-27',d1Databases:['DB'],
    bindings:{APP_ENV:'production',PUBLIC_ORIGIN:origin,CONTACT_KEY:'9'.repeat(64),PHONE_INDEX_KEY:'8'.repeat(64),
      AUTHACTION_DOMAIN:'test.eu.authaction.com',AUTHACTION_APPLICATION_ID:'app',AUTHACTION_M2M_CLIENT_ID:'worker',AUTHACTION_M2M_CLIENT_SECRET:'mock-only'},
    outboundService:async req=>{
      const u=new URL(req.url);
      assert.equal(u.origin,'https://test.eu.authaction.com');
      if(u.pathname==='/oauth2/m2m/token') {
        assert.equal((await req.json()).client_secret,'mock-only');
        if(rejectToken) return Response.json({detail:'private upstream detail'},{status:rejectToken});
        return Response.json({access_token:'mock-token'});
      }
      if(u.pathname.endsWith('/app/transaction')) {
        assert.equal(req.headers.get('Authorization'),'Bearer mock-token');
        return Response.json({transactionId:`transaction-id-test-${++transactions}`,webUrl:'https://wa.me/33123456789?text=test',
          expiresAt:new Date(Date.now()+300000).toISOString()});
      }
      if(u.pathname.endsWith('/status')) {
        providerChecks++;
        return Response.json(ready?{status:'verified',nonce:'mock-nonce'}:{status:'pending'});
      }
      if(u.pathname.endsWith('/verify')) return Response.json({userId:'verified-user',phoneNumber:'+33698765432',verified:true});
      return new Response(null,{status:404});
    }
  }));
  db=await mf.getD1Database('DB');
  for(const file of (await readdir('migrations')).sort()) await db.exec((await readFile('migrations/'+file,'utf8')).replaceAll('\n',' '));
  await run("INSERT INTO schools(id,name,country,city,status,source) VALUES(?,'École','Maroc','Rabat','direct','https://example.org')",school);
  await run("INSERT INTO accounts(id,username,password,role,temporary) VALUES(?,'admin','unused','admin',0),(?,'observer','unused','observer',1)",admin,account);
  await run('INSERT INTO sessions(hash,account_id,expires) VALUES(?,?,?)',hash('a'.repeat(64)),admin,Math.floor(Date.now()/1000)+3600);
});
after(async()=>{await mf?.dispose();});

test('Un refus M2M fournit une référence sans exposer la réponse du prestataire',async()=>{
  rejectToken=403;
  try {
    const response=await start();
    assert.equal(response.status,502);
    assert.match(response.json.error,/AuthAction Management API.*WA-M2M-403/);
    assert.doesNotMatch(response.json.error,/private upstream detail/);
    assert.equal(transactions,0);
  } finally {
    rejectToken=0;
  }
});

test('Le dépôt exige WhatsApp sans captcha en production et la session donne accès au suivi',async()=>{
  const body={key:randomUUID(),school,category:'Autre',title:'Doléance',original:'Un fait',desired:'Un changement',relationship:'Parent',consent:{public:true}};
  assert.equal((await request('/submit',body)).status,401);
  const attempt=await start();
  assert.equal(attempt.status,200,JSON.stringify(attempt.json));
  assert.deepEqual(Object.keys(attempt.json).sort(),['expiresAt','webUrl']);
  assert.equal((await finish()).status,401);
  assert.equal(providerChecks,0);
  const browser=cookie(attempt,'__Host-aefe-whatsapp');
  assert.equal((await finish(browser)).json.status,'pending');
  ready=true;
  const verified=await finish(browser);
  assert.equal(verified.status,200,JSON.stringify(verified.json));
  session=cookie(verified,'__Host-aefe');
  assert.ok(session);
  assert.equal((await finish(browser)).status,401);
  const me=(await request('/session',undefined,session)).json;
  assert.equal(me.role,'parent');assert.equal(me.whatsapp,true);assert.equal(me.verified,false);
  assert.equal((await request('/submit',body,session)).status,201);
  const state=(await request('/parent/dashboard',undefined,session)).json;
  assert.equal(state.cases.length,1);
  assert.equal(state.cases[0].publication,'proposed');
  assert.equal((await request('/cases')).json.total,0);
  assert.equal((await one('SELECT COUNT(*) FROM whatsapp_parent_identities'))['COUNT(*)'],1);
});

test('Un accès professionnel exige une autorisation et sa révocation ferme les sessions',async()=>{
  const unbound=await start('professional');
  assert.equal((await finish(cookie(unbound,'__Host-aefe-whatsapp'))).status,403);
  assert.equal((await request('/admin/account-whatsapp',{id:account,phone:'+33698765432'},adminCookie)).status,200);
  const allowed=await start('professional');
  const authenticated=await finish(cookie(allowed,'__Host-aefe-whatsapp'));
  assert.equal(authenticated.status,200,JSON.stringify(authenticated.json));
  const professional=cookie(authenticated,'__Host-aefe');
  assert.equal((await request('/workspace',undefined,professional)).status,200);
  assert.equal((await request('/workspace/position',{},professional)).status,403);
  assert.equal((await request('/admin/account-whatsapp',{id:account,phone:''},adminCookie)).status,200);
  assert.equal((await request('/workspace',undefined,professional)).status,403);
  assert.equal((await request('/session',undefined,session)).json.role,'parent');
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
