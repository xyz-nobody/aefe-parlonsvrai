import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {seal} from '../worker/security.ts';

const origin='http://localhost:8787', enc='9'.repeat(64), index='8'.repeat(64);
const hash=s=>createHash('sha256').update(s).digest('hex');
const uid=()=>randomUUID();
const [school,other,association,notChosen,admin,representative,otherRep,press,elected,official,parent]=Array.from({length:11},uid);
const session={admin:'a'.repeat(64),association:'b'.repeat(64),other:'c'.repeat(64),press:'d'.repeat(64),elected:'e'.repeat(64),official:'f'.repeat(64),parent:'1'.repeat(64)};
let mf,db,record,publicVersion;
const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
const first=(sql,...args)=>db.prepare(sql).bind(...args).first();
const bulk=async(path,role,body,override={})=>{
  const headers={...(role?{Cookie:'aefe_local='+session[role]}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin}:{}),...override};
  const res=await mf.dispatchFetch(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
  const content=res.headers.get('Content-Type')??'';
  return {status:res.status,body:content.includes('json')?await res.json():await res.text(),headers:res.headers};
};
const verify=(id,kind='case')=>bulk('/api/admin/verify','admin',{id,kind,state:'verified',contact:true,parent:true,admissible:true,method:'Écrit sur WhatsApp'});
before(async()=>{
  const bundle=await build({entryPoints:['worker/index.ts'],bundle:true,format:'esm',platform:'browser',write:false});
  mf=new Miniflare(convertV4MiniflareOptions({
    modules:[{type:'ESModule',path:'index.mjs',contents:bundle.outputFiles[0].text}],
    compatibilityDate:'2026-11-27',d1Databases:['DB'],bindings:{APP_ENV:'local',PUBLIC_ORIGIN:origin,CONTACT_KEY:enc,PHONE_INDEX_KEY:index,META_APP_SECRET:'test-secret',META_VERIFY_TOKEN:'verify'},
    serviceBindings:{ASSETS:()=>new Response('<!doctype html><title>Accueil</title><meta name="robots"><meta name="description"><link rel="canonical">',{headers:{'Content-Type':'text/html'}})}
  }));
  db=await mf.getD1Database('DB');
  for(const file of (await readdir('migrations')).sort()) {
    const sql=await readFile('migrations/'+file,'utf8');
    await db.exec(sql.replaceAll('\n',' '));
  }
  for(const [id,name] of [[school,'École A'],[other,'École B']]) await run("INSERT INTO schools(id,name,country,city,status,source) VALUES(?,?,'France externe','Ville','unknown','https://example.org/school')",id,name);
  for(const [id,name] of [[association,'Association choisie'],[notChosen,'Association non choisie']]) {
    await run('INSERT INTO parent_associations(id,name) VALUES(?,?)',id,name);
    for(const target of [school,other]) await run('INSERT INTO association_schools(association_id,school_id) VALUES(?,?)',id,target);
  }
  for(const [id,name,role,cookie] of [[admin,'admin','admin','admin'],[representative,'representative','association','association'],[otherRep,'other','association','other'],[press,'press','observer','press'],[elected,'elected','observer','elected'],[official,'official','observer','official']]) {
    await run('INSERT INTO accounts(id,username,password,role,temporary) VALUES(?,?,?,?,0)',id,name,'unused',role);
    await run('INSERT INTO sessions(hash,account_id,expires) VALUES(?,?,?)',hash(session[cookie]),id,Math.floor(Date.now()/1000)+3600);
  }
  await run('INSERT INTO mandates(account_id,association_id,school_id) VALUES(?,?,?),(?,?,?)',representative,association,school,otherRep,notChosen,school);
  for(const [account,category] of [[press,'press'],[elected,'elected'],[official,'official']]) {
    await run("INSERT INTO observers(account_id,category,identity,organization,function,method,result,verified_by) VALUES(?,?,'Identité','Média','Mandat','Contrôle','verified',?)",account,category,admin);
    await run("INSERT INTO observer_scopes VALUES(?,'school',?)",account,school);
  }
  await run('INSERT INTO parents(id,phone_index,contact,verified_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',parent,createHmac('sha256',index).update('phone:+33612345678').digest('hex'),await seal(enc,{first:'Prénom secret',last:'Nom secret',phone:'+33612345678'}));
  await run('INSERT INTO sessions(hash,parent_id,expires) VALUES(?,?,?)',hash(session.parent),parent,Math.floor(Date.now()/1000)+3600);
});
after(async()=>{await mf?.dispose();});
const expect=async(p,status=200)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(r.body));return r.body;};

test('Routage et contrôle CSRF, même origine et JSON uniquement',async()=>{
  const r=await bulk('/api/inconnue');
  assert.equal(r.status,404);assert.equal(typeof r.body.error,'string');
  assert.equal((await bulk('/')).status,200);
  for(const page of ['/ape','/ape/','/remerciements']) {
    const result=await bulk(page);
    assert.equal(result.status,200);
    assert.match(result.headers.get('Content-Type'),/text\/html/);
  }
  await expect(bulk('/api/logout','parent',{}, {Origin:'https://autre.example'}),403);
  await expect(bulk('/api/logout','parent',{}, {'Content-Type':'text/plain'}),403);
});
test('Références juridiques publiques par pays',async()=>{
  const rows=await expect(bulk('/api/directory/legal-references'));
  const morocco=rows.find(row=>row.country==='Maroc');
  assert.equal(morocco.source_url,'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000022512313');
  assert.equal(morocco.parliament_url,'https://www.assemblee-nationale.fr/13/projets/pl0300.asp');
  assert.equal(rows.find(row=>row.country==='Vietnam').parliament_url,null);
});
test('Consentements par catégorie, mandats, vérification préalable, retrait et suspension',async()=>{
  const b={key:uid(),school,category:'Autre',title:'Titre du déposant',original:'Récit du déposant',desired:'Demande du déposant',confirmPublicSubmission:true,applicant:{first:'Prénom privé déclaré',last:'Nom privé déclaré'},relationship:'Parent d’élève',student:{first:'Enfant confidentiel',className:'CP'},consent:{shareOriginal:true,associations:[association],press:true,public:true}};
  record=(await expect(bulk('/api/submit','parent',b),201)).reference;
  await expect(bulk('/api/submit','parent',b));
  await expect(bulk('/api/admin/version','admin',{kind:'case',id:record,audience:'shared',title:'Titre partagé',body:'Texte réécrit'}),422);
  const shared=await first("SELECT id FROM versions WHERE record_id=? AND audience='shared'",record);
  await expect(bulk('/api/admin/publish','admin',{id:shared.id}),404);
  assert.equal((await expect(bulk('/api/workspace','press'))).case.length,0);
  await expect(verify(record));
  await expect(bulk('/api/admin/publish','admin',{id:shared.id}));
  assert.equal((await expect(bulk('/api/cases'))).total,0);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{associations:[association],press:true,public:true}));
  assert.equal((await expect(bulk('/api/workspace','association'))).case.length,0);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{shareOriginal:true,associations:[association],press:true,public:true}));
  for(const role of ['association','press']) {
    const entry=(await expect(bulk('/api/workspace',role))).case[0];
    assert.equal(entry.body,b.original);
    assert.doesNotMatch(JSON.stringify(entry),/student|Enfant confidentiel/);
  }
  for(const role of ['other','elected','official']) assert.equal((await expect(bulk('/api/workspace',role))).case.length,0);
  const contact='/api/workspace/case/'+record+'/contact';
  await expect(bulk(contact,'association'),404);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{sharePhone:true,shareOriginal:true,associations:[association],press:true,public:true}));
  for(const role of ['association','press']) {
    assert.deepEqual(await expect(bulk(contact,role)),{phone:'+33612345678'});
    const workspace=await expect(bulk('/api/workspace',role));
    assert.equal(workspace.case[0].can_view_phone,1);
    assert.doesNotMatch(JSON.stringify(workspace),/33612345678/);
  }
  await expect(bulk(contact,'elected'),404);
  await expect(bulk(contact,'other'),404);
  await expect(bulk(contact),403);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{shareOriginal:true,associations:[association],press:true,public:true}));
  await expect(bulk(contact,'press'),404);

  await run('UPDATE mandates SET school_id=? WHERE account_id=?',other,otherRep);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{allAssociations:true,shareOriginal:true,associations:[association],press:true,public:true}));
  assert.equal((await expect(bulk('/api/workspace','other'))).case.length,0);
  const countryMandate={account:otherRep,association:notChosen,country:'France externe'};
  await expect(bulk('/api/admin/country-mandate','admin',{...countryMandate,active:true}));
  const broadlyShared=(await expect(bulk('/api/workspace','other'))).case[0];
  assert.equal(broadlyShared.body,b.original);
  assert.doesNotMatch(JSON.stringify(broadlyShared),/student|Enfant confidentiel|Nom privé déclaré/);
  assert.equal((await expect(bulk('/api/workspace','elected'))).case.length,0);
  assert.equal((await expect(bulk('/api/cases'))).total,0);
  await expect(bulk('/api/admin/country-mandate','admin',{...countryMandate,active:false}));
  assert.equal((await expect(bulk('/api/workspace','other'))).case.length,0);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{shareOriginal:true,associations:[association],press:true,public:true}));
  assert.equal((await expect(bulk('/api/workspace','other'))).case.length,0);
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',school,otherRep);

  for(const role of ['press','elected','official']) {
    await expect(bulk('/api/workspace/position',role,{request:record,association,stance:'supports'}),403);
    await expect(bulk('/api/parent/outreach',role,{}),403);
    await expect(bulk('/api/admin/stats',role,{}),403);
  }
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',other,representative);
  assert.equal((await expect(bulk('/api/workspace','association'))).case.length,0);
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',school,representative);
  await run('UPDATE observers SET expires=1 WHERE account_id=?',press);
  assert.equal((await expect(bulk('/api/workspace','press'))).case.length,0);
  await run('UPDATE observers SET expires=NULL,active=0 WHERE account_id=?',press);
  assert.equal((await expect(bulk('/api/workspace','press'))).case.length,0);
  await run('UPDATE observers SET active=1 WHERE account_id=?',press);
  await run("UPDATE observer_scopes SET value=? WHERE account_id=?",other,press);
  assert.equal((await expect(bulk('/api/workspace','press'))).case.length,0);
  await run("UPDATE observer_scopes SET value=? WHERE account_id=?",school,press);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{public:true}));
  assert.equal((await expect(bulk('/api/workspace','press'))).case.length,0);
  assert.equal((await expect(bulk('/api/workspace','association'))).case.length,0);
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{public:true,press:true}));
  await expect(bulk('/api/admin/account-access','admin',{id:press,active:false}));
  await expect(bulk('/api/workspace','press'),403);
});
test('Publication par version et positions sous mandat, soutiens concurrents et retrait',async()=>{
  const draftVersion=await expect(bulk('/api/admin/version','admin',{kind:'case',id:record,audience:'public',title:'Titre réécrit',body:'Texte réécrit'}));
  await expect(bulk('/api/admin/publish','admin',{id:draftVersion.reference}),409);
  await expect(bulk('/api/parent/case/'+record+'/approve','parent',{version:draftVersion.reference}),403);
  await expect(bulk('/api/parent/case/'+record+'/propose','parent',{title:'Nouveau titre',body:'Autre texte'}),403);
  await expect(bulk('/api/workspace/publish','association',{version:draftVersion.reference,association}),404);
  await run('UPDATE versions SET withdrawn_at=CURRENT_TIMESTAMP WHERE id=?',draftVersion.reference);
  const v={reference:(await first("SELECT id FROM versions WHERE record_id=? AND audience='public' AND approved_at IS NOT NULL",record)).id};
  publicVersion=v.reference;
  const publicFirstName='Prénom privé déclaré';
  await expect(bulk('/api/parent/case/'+record+'/consent','parent',{allAssociations:true,press:true,public:false}));
  assert.equal((await first("SELECT granted FROM consents WHERE kind='case' AND record_id=? AND audience='public'",record)).granted,1);
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',other,otherRep);
  assert.equal((await expect(bulk('/api/workspace','other'))).publicationCandidates.length,0);
  await expect(bulk('/api/workspace/publish','other',{version:v.reference,association:notChosen}),404);
  await expect(bulk('/api/workspace/publish','elected',{version:v.reference,association}),403);
  const candidates=(await expect(bulk('/api/workspace','association'))).publicationCandidates;
  assert.equal(candidates[0].id,v.reference);
  assert.doesNotMatch(JSON.stringify(candidates),/Récit original|Enfant confidentiel|Nom privé déclaré/);
  await expect(bulk('/api/workspace/publish','association',{version:v.reference,association}));
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',school,otherRep);
  const revised=await expect(bulk('/api/admin/version','admin',{kind:'case',id:record,audience:'public',title:'Nouvelle version',body:'Nouveau sens'}));
  await expect(bulk('/api/admin/publish','admin',{id:revised.reference}),409);
  const item=await expect(bulk('/api/cases/'+record));
  assert.equal(item.title,'Titre du déposant');
  assert.equal(item.body,'Récit du déposant');
  assert.equal(item.public_first_name,publicFirstName);
  assert.equal((await expect(bulk('/api/cases'))).items[0].public_first_name,publicFirstName);
  assert.equal(item.publication_association_name,'Association choisie');
  await expect(bulk('/api/admin/action','admin',{request:record,type:'Réponse reçue',organization:'Établissement',date:'2026-01-01',state:'Reçue',body:'Une réponse a été transmise.'}));
  const adminCase=await expect(bulk('/api/admin/case/'+record,'admin'));
  assert.equal(adminCase.actions[0].type,'Réponse reçue');
  await expect(bulk('/api/admin/case/'+record,'association'),403);
  const parentCase=(await expect(bulk('/api/parent/dashboard','parent'))).cases.find(r=>r.id===record);
  assert.equal(parentCase.actions[0].type,'Réponse reçue');
  assert.equal(parentCase.versions,undefined);
  assert.equal((await expect(bulk('/api/cases/'+record))).actions[0].type,'Réponse reçue');
  const reply={request:record,association,organization:'Direction',date:'2026-01-02',body:'Le service a répondu.'};
  await expect(bulk('/api/workspace/response','elected',reply),403);
  await expect(bulk('/api/workspace/response','other',reply),403);
  await expect(bulk('/api/workspace/response','association',{...reply,body:'Contact : parent@example.org'}),422);
  await expect(bulk('/api/workspace/response','association',reply));
  assert.equal((await expect(bulk('/api/cases/'+record))).actions.length,1);
  const draft=await first("SELECT id FROM actions WHERE request_id=? AND type='Réponse de l’administration'",record);
  await expect(bulk('/api/admin/approve-action','admin',{id:draft.id}));
  assert.equal((await expect(bulk('/api/cases/'+record))).actions[0].body,reply.body);


  assert.equal(item.positions.find(p=>p.id===association).stance,'not_contacted');
  assert.equal((await expect(bulk('/api/cases'))).items[0].publication_association_name,'Association choisie');
  await expect(bulk('/api/workspace/support','other',{request:record,association}),403);
  await Promise.all([1,2].map(()=>expect(bulk('/api/workspace/support','other',{request:record,association:notChosen}))));
  assert.equal((await first('SELECT COUNT(*) n FROM position_history WHERE request_id=? AND association_id=?',record,notChosen)).n,1);
  assert.doesNotMatch(JSON.stringify(item),/Titre privé|original jamais diffusé|33612345678|Nom secret|Nom privé déclaré|student|Enfant confidentiel/);
  await expect(bulk('/api/workspace/position','other',{request:record,association,stance:'supports'}),403);
  await expect(bulk('/api/workspace/position','association',{request:record,association,stance:'supports'}));
  const proposal=await first('SELECT id FROM position_proposals');
  await expect(bulk('/api/admin/position','admin',{id:proposal.id,accept:true}));
  await Promise.all([uid(),uid()].map(key=>expect(bulk('/api/support','parent',{key,request:record}),201)));
  const supported=await expect(bulk('/api/cases/'+record));
  assert.equal(supported.supports,1);
  assert.equal(supported.positions.find(p=>p.id===association).stance,'supports');
  assert.equal(supported.positions.find(p=>p.id===notChosen).stance,'supports');
  await expect(bulk('/api/parent/withdraw-support','parent',{request:record}));
  assert.equal((await expect(bulk('/api/cases/'+record))).supports,0);
});
test('Un examen APE nécessite l’accord, le périmètre et une version expurgée contrôlée',async()=>{
  const consent={allAssociations:true,associationReview:true,shareIdentity:true,shareOriginal:true};
  const body={key:uid(),school,category:'Autre',title:'Titre original',original:'Récit confidentiel',desired:'Une réponse',
    applicant:{first:'Prénom privé déclaré',last:'Nom privé déclaré'},relationship:'Parent d’élève',consent};
  const target=(await expect(bulk('/api/submit','parent',body),201)).reference;
  const progress='/api/workspace/case/'+target+'/progress';
  const contact='/api/workspace/case/'+target+'/contact';
  const review={request:target,association:notChosen,method:'Adhérent d’une APE',result:'confirmed'};
  await expect(bulk('/api/workspace/review','other',review),404);
  const version=await first("SELECT id FROM versions WHERE record_id=? AND audience='shared'",target);
  await expect(bulk('/api/admin/publish','admin',{id:version.id}));
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',other,otherRep);
  await expect(bulk('/api/workspace/review','other',review),404);
  const countryMandate={account:otherRep,association:notChosen,country:'France externe'};
  await expect(bulk('/api/admin/country-mandate','admin',{...countryMandate,active:true}));
  const queue=(await expect(bulk('/api/workspace','other'))).reviewCases;
  assert.equal(queue.find(r=>r.id===target).body,body.original);
  assert.doesNotMatch(JSON.stringify(queue),/Nom privé déclaré|33612345678/);
  assert.deepEqual(await expect(bulk(contact,'other')),{first:'Prénom privé déclaré',last:'Nom privé déclaré'});
  await expect(bulk(progress,'other'),404);
  await expect(bulk('/api/workspace/review','elected',review),403);
  await expect(bulk('/api/workspace/review','other',review));
  const newAccount=await expect(bulk('/api/admin/account','admin',{username:'Nouvelle-APE',role:'association',association:notChosen,country:'France externe'}));
  assert.ok(newAccount.temporaryPassword);
  assert.equal((await first('SELECT country FROM association_country_mandates WHERE account_id=?',newAccount.reference)).country,'France externe');

  const dossier=await expect(bulk('/api/admin/case/'+target,'admin'));
  assert.equal(dossier.reviews[0].method,'Adhérent d’une APE');
  assert.equal(dossier.contact.phone,'+33612345678');
  await expect(verify(target));
  await expect(bulk(progress,'other'));
  await expect(bulk('/api/cases/'+target),404);
  await expect(bulk('/api/parent/case/'+target+'/consent','parent',{}));
  await expect(bulk(progress,'other'),404);
  await expect(bulk(contact,'other'),404);
  await expect(bulk('/api/admin/country-mandate','admin',{...countryMandate,active:false}));
  await run('UPDATE mandates SET school_id=? WHERE account_id=?',school,otherRep);
});

test('L’effacement d’une seule doléance retire la publication et conserve les démarches liées',async()=>{
  const body={key:uid(),school,category:'Autre',title:'Doléance à effacer',original:'Faits signalés',desired:'Une réponse',confirmPublicSubmission:true,
    applicant:{first:'Prénom privé déclaré',last:'Nom privé déclaré'},relationship:'Parent d’élève',consent:{public:true,shareOriginal:true,allAssociations:true}};
  const target=(await expect(bulk('/api/submit','parent',body),201)).reference;
  const endpoint='/api/parent/case/'+target+'/delete';
  await expect(bulk(endpoint,'parent',{confirmation:'non'}),422);
  await expect(bulk('/api/admin/delete-case','association',{id:target,confirmation:'EFFACER'}),403);
  await expect(verify(target));
  const version=await first("SELECT id FROM versions WHERE record_id=? AND audience='public'",target);
  await expect(bulk('/api/admin/publish','admin',{id:version.id}));
  const outreach=uid();
  await run("INSERT INTO outreach(id,parent_id,school_id,request_id,nature,channel,subject,summary,parties,sent) VALUES(?,?,?,?, 'request','email','Démarche liée','Résumé',?,'2026-01-01')",outreach,parent,school,target,await seal(enc,{}));
  await expect(bulk('/api/parent/case/'+target+'/complement','parent',{body:'Complément à effacer'}));
  await expect(bulk('/api/support','parent',{key:uid(),request:target}),201);
  await expect(bulk('/api/cases/'+target));
  await expect(bulk(endpoint,'parent',{confirmation:'EFFACER'}));
  await expect(bulk('/api/cases/'+target),404);
  assert.equal(await first('SELECT id FROM requests WHERE id=?',target),null);
  assert.equal((await first("SELECT COUNT(*) n FROM audit WHERE action='case_deleted' AND target=?",target)).n,1);
  assert.equal(await first('SELECT id FROM versions WHERE record_id=?',target),null);
  assert.equal(await first('SELECT request_id FROM supports WHERE request_id=?',target),null);
  assert.equal((await first('SELECT request_id FROM outreach WHERE id=?',outreach)).request_id,null);
  const second=(await expect(bulk('/api/submit','parent',{...body,key:uid()}),201)).reference;
  await expect(bulk('/api/admin/delete-case','admin',{id:second,confirmation:'EFFACER'}));
  await expect(bulk('/api/admin/case/'+second,'admin'),404);
});

test('Un dépôt avec un numéro connu ne crée pas de session. Le lien doit être confirmé et est à usage unique',async()=>{
  const r=await bulk('/api/submit',null,{key:uid(),school,category:'Autre',title:'Dépôt distinct',original:'Récit',desired:'Demande',consent:{},contact:{first:'Samira',last:'Bernard',phone:'+33612345678',relationship:'Parent d’élève',contact:true}});
  assert.equal(r.status,201,JSON.stringify(r.body));assert.equal(r.headers.get('set-cookie'),null);
  await expect(bulk('/api/parent/dashboard'),403);
  await expect(verify(r.body.reference),409);
  const link=await expect(bulk('/api/admin/parent-access','admin',{id:parent,action:'issue'}));
  assert.equal((await bulk(new URL(link.link).pathname)).status,200);
  const token=new URL(link.link).hash.slice(1);
  assert.equal((await first('SELECT consumed_by FROM parent_links WHERE hash=?',hash(token))).consumed_by,null);
  const exchanges=await Promise.all([bulk('/api/parent/exchange',null,{token}),bulk('/api/parent/exchange',null,{token})]);
  assert.deepEqual(exchanges.map(x=>x.status).sort(),[200,401]);
  const fresh=await expect(bulk('/api/admin/parent-access','admin',{id:parent,action:'issue'}));
  const expired=new URL(fresh.link).hash.slice(1);
  await run('UPDATE parent_links SET expires=1 WHERE hash=?',hash(expired));
  await expect(bulk('/api/parent/exchange',null,{token:expired}),401);
  const last=await expect(bulk('/api/admin/parent-access','admin',{id:parent,action:'issue'}));
  await run('UPDATE parent_links SET revoked=1 WHERE hash=?',hash(new URL(last.link).hash.slice(1)));
  await expect(bulk('/api/parent/exchange',null,{token:new URL(last.link).hash.slice(1)}),401);
});
test('KPI D1, date et révision, appréciation parent, expurgation et retrait',async()=>{
  const now=new Date(), day=n=>new Date(now.getTime()-86400000*n).toISOString().slice(0,10);
  const parties={from:{name:'Parent',email:'from@example.org'},to:[{name:'Destinataire',email:'to@example.org'}],cc:[{name:'Copie',email:'cc@example.org'}]};
  const records=[];
  for(let i=0;i<5;i++) {
    const d=await expect(bulk('/api/parent/outreach','parent',{school,nature:'meeting',channel:'email',subject:'Objet privé',summary:'Texte privé',sent:day(10),...parties,consent:{stats:true,public:i===0}}),201);
    records.push(d.reference);
    await expect(verify(d.reference,'outreach'));
  }
  const [r]=records;
  const base='/api/parent/outreach/'+r+'/';
  await expect(bulk(base+'event','parent',{type:'automatic',date:day(9)}));
  await expect(bulk(base+'event','parent',{type:'reminder',date:day(8)}));
  await expect(bulk(base+'event','parent',{type:'substantive',date:day(7),service:'Direction'}));
  const response=await first("SELECT id FROM events WHERE type='substantive'");
  await expect(bulk(base+'rating','admin',{event:response.id,rating:'good'}),403);
  await expect(bulk(base+'rating','parent',{event:response.id,rating:'bad'}));
  await expect(bulk(base+'meeting','parent',{state:'refused'}));
  await expect(bulk(base+'event','parent',{type:'substantive',date:day(11),replace:response.id}),422);
  await expect(bulk(base+'event','parent',{type:'substantive',date:day(7),service:'Direction de l’établissement',replace:response.id}));
  assert.equal((await first('SELECT service FROM event_revisions WHERE event_id=?',response.id)).service,'Direction');
  await expect(bulk('/api/admin/stats','admin',{kind:'outreach',id:r,active:true,revision:1}),409);
  for(const id of records) {
    const row=await first('SELECT revision FROM outreach WHERE id=?',id);
    await expect(bulk('/api/admin/stats','admin',{kind:'outreach',id,active:true,revision:row.revision}));
  }
  const stats=(await expect(bulk('/api/kpis'))).metrics;
  assert.deepEqual([stats.total,stats.email,stats.meetings,stats.answered,stats.waiting,stats.medianResponse,stats.reminders,stats.satisfaction,stats.refused,stats.held],[5,5,5,1,4,3,1,0,1,0]);
  await expect(bulk(base+'propose','parent',{title:'Objet public',body:'Résumé public',recipient:'Direction'}));
  const {id:version}=await first("SELECT id FROM versions WHERE kind='outreach' AND record_id=?",r);
  await expect(bulk('/api/admin/publish','admin',{id:version}));
  const publicRows=await expect(bulk('/api/outreach'));
  assert.equal(publicRows.length,1);
  assert.doesNotMatch(JSON.stringify(publicRows),/from@example|to@example|cc@example|Objet privé|Texte privé/);
  await expect(bulk(base+'event','parent',{type:'substantive',date:day(6)}));
  assert.equal((await expect(bulk('/api/kpis'))).masked,true);
  const current=await first('SELECT revision FROM outreach WHERE id=?',r);
  await expect(bulk('/api/admin/stats','admin',{kind:'outreach',id:r,active:true,revision:current.revision}));
  const updated=(await expect(bulk('/api/kpis'))).metrics;
  assert.deepEqual([updated.unevaluated,updated.satisfaction,updated.medianResponse],[1,null,3]);
  await expect(bulk(base+'consent','parent',{}));
  assert.equal((await expect(bulk('/api/kpis'))).masked,true);
  assert.equal((await expect(bulk('/api/outreach'))).length,0);
});
test('Webhook signé, événements rejoués et aucune action métier créée',async()=>{
  const content={object:'whatsapp_business_account',entry:[{changes:[{value:{statuses:[{id:'message',status:'delivered',timestamp:'1780000000'}]}}]}]};
  await expect(bulk('/api/whatsapp/webhook',null,content),403);
  const sig='sha256='+createHmac('sha256','test-secret').update(JSON.stringify(content)).digest('hex');
  await Promise.all([0,1].map(()=>expect(bulk('/api/whatsapp/webhook',null,content,{'x-hub-signature-256':sig}))));
  const row=await first('SELECT COUNT(*) total FROM whatsapp_events');
  assert.equal(row.total,1);
});
test('Import CSV administrateur, prévisualisation, idempotence et correction conservée',async()=>{
  const rows=[{source_key:'test:published-directory',name:'Établissement ajouté',city:'Autre ville',country:'Autre pays',status:'unknown',source:'https://example.org/source'}];
  const endpoint='/api/admin/import-';
  const firstPreview=await expect(bulk(endpoint+'preview','admin',{rows}));
  assert.equal(firstPreview.preview[0].change,'new');
  await expect(bulk(endpoint+'apply','admin',{rows,confirmation:firstPreview.confirmation}));
  const fixed=await first('SELECT id FROM schools WHERE source_key=?',rows[0].source_key);
  const repeated=await expect(bulk(endpoint+'preview','admin',{rows}));
  assert.equal(repeated.preview[0].change,'same');
  await expect(bulk(endpoint+'apply','admin',{rows,confirmation:repeated.confirmation}));
  await expect(bulk('/api/admin/school','admin',{...rows[0],id:fixed.id,name:'Correction locale'}));
  const locked=await expect(bulk(endpoint+'preview','admin',{rows}));
  assert.equal(locked.preview[0].change,'locked');
  await expect(bulk(endpoint+'apply','admin',{rows,confirmation:locked.confirmation}));
  assert.equal((await first('SELECT name FROM schools WHERE id=?',fixed.id)).name,'Correction locale');
});
test('Version partagée sans coordonnées observateur et retrait de publication',async()=>{
  const steps=await first("SELECT id FROM outreach WHERE publication='withdrawn' LIMIT 1");
  assert.ok(steps);
  const readOnly=uid(), cookie='2'.repeat(64);
  session.press2=cookie;
  await run("INSERT INTO accounts(id,username,password,role,temporary) VALUES(?,'press2','unused','observer',0)",readOnly);
  await run('INSERT INTO sessions(hash,account_id,expires) VALUES(?,?,?)',hash(cookie),readOnly,Math.floor(Date.now()/1000)+3600);
  await run("INSERT INTO observers(account_id,category,identity,organization,function,method,result,verified_by) VALUES(?,'press','Identité','Média','Journaliste','Contrôle','verified',?)",readOnly,admin);
  await run("INSERT INTO observer_scopes VALUES(?,'outreach',?)",readOnly,steps.id);
  await expect(bulk('/api/parent/outreach/'+steps.id+'/consent','parent',{press:true}));
  const shared=await expect(bulk('/api/admin/version','admin',{kind:'outreach',id:steps.id,audience:'shared',title:'Démarche autorisée',body:'Éléments expurgés'}));
  await expect(bulk('/api/admin/publish','admin',{id:shared.reference}));
  const workspace=await expect(bulk('/api/workspace','press2'));
  assert.equal(workspace.outreach.length,1);
  assert.doesNotMatch(JSON.stringify(workspace),/from@example|to@example|cc@example|Objet privé|Texte privé|parties/);
  await expect(bulk('/api/admin/erase-parent','admin',{id:parent,confirmation:'EFFACER'}));
  await expect(bulk('/api/parent/dashboard','parent'),403);
  await expect(bulk('/api/cases/'+record,null),404);
  assert.equal((await expect(bulk('/api/workspace','press2'))).outreach.length,0);
});
