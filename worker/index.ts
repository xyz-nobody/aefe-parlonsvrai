import { parentRelationship,schoolRelationships,studentClasses,verificationMethods } from '../relationships';
import { z } from 'zod';
import { authAction,AuthActionError,hostedCallback,type AuthActionConfig } from './authaction';
import { bytes,digest,equal,mac,normalizeContactKey,now,password,phone,seal,token,totp,unseal } from './security';
import { caseAssociationWhere,granted,publicVersion,publicWhere,sharedWhere,tableFor } from './policy';
import { calculate,type CohortRow } from './kpi';

interface Env extends AuthActionConfig {
  DB:D1Database; ASSETS:Fetcher; APP_ENV:string; PUBLIC_ORIGIN:string;
  CONTACT_KEY:string; PHONE_INDEX_KEY:string; BOOTSTRAP_TOKEN?:string;
  TURNSTILE_SITE_KEY?:string; TURNSTILE_SECRET?:string;
  META_APP_SECRET?:string; META_VERIFY_TOKEN?:string; META_ACCESS_TOKEN?:string; META_PHONE_ID?:string; META_GRAPH_VERSION?:string; META_TEMPLATE?:string; META_TEMPLATE_LANGUAGE?:string;
}
type Row = Record<string,any>;
type Actor = { id:string; role:string; temporary:number; whatsapp?:boolean; verified?:boolean } | null;
const id = () => crypto.randomUUID();
const clean = (max=200) => z.string().trim().min(1).max(max);
const text = clean(12000);
const optional = (max=200) => z.string().trim().max(max).optional().default('');
const date = z.iso.date();
const roles = ['association','observer','admin'] as const;
const categories = ['press','elected','official'] as const;
const kinds = ['case','outreach'] as const;
const states = ['open','sent','answered','ongoing','resolved','closed'] as const;
const statuses = ['direct','convention','partner','unknown'] as const;
const review = ['pending','incomplete','verified','refused'] as const;
const caseCategories = ['Frais de scolarité','Gouvernance','Pédagogie','Inclusion','Conditions d’accueil','Sécurité','Dialogue avec les familles','Autre'] as const;
const channel = ['email','whatsapp','phone','mail','other'] as const;
const outreachNatures=z.record(z.string().regex(/^[a-z][a-z0-9_]{1,38}$/),clean(90));
function configuredNatures(raw?:string):Record<string,string> {
  if(!raw) return {};
  try { return outreachNatures.parse(JSON.parse(raw)); } catch { return {}; }
}
const rating = z.enum(['good','bad','pending']);
const uuid = z.uuid();
const url = z.url({protocol:/^https$/});
const put = (db:D1Database,q:string,...args:unknown[]) => db.prepare(q).bind(...args);
const one = (db:D1Database,q:string,...args:unknown[]) => put(db,q,...args).first<Row>();
const all = async (db:D1Database,q:string,...args:unknown[]) => (await put(db,q,...args).all<Row>()).results;
const run = (db:D1Database,q:string,...args:unknown[]) => put(db,q,...args).run();
class Failure extends Error {
  constructor(public status:number,message:string,readonly headers?:HeadersInit) { super(message); }
}
function must(condition:unknown,message='Accès indisponible.',status=403): asserts condition {
  if (!condition) throw new Failure(status,message);
}
const json = (body:unknown,status=200,headers:HeadersInit={}) => Response.json(body,{status,headers});
const lookup = (row:Row|null) => { must(row,'Élément introuvable.',404); return row; };
const settings = async (db:D1Database) => Object.fromEntries((await all(db,'SELECT key,value FROM settings')).map(r=>[r.key,r.value])) as Record<string,string>;
const int = (value:string|undefined,fallback:number,min:number,max:number) => Math.max(min,Math.min(max,Math.floor(Number(value)||fallback)));
const audit = (db:D1Database,actor:string,action:string,target:string) => put(db,'INSERT INTO audit(actor,action,target) VALUES(?,?,?)',actor,action,target);
const cookieName = (e:Env) => e.APP_ENV==='local' ? 'aefe_local' : '__Host-aefe';
const cookie = (e:Env,value:string,age:number,name=cookieName(e)) => `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${e.APP_ENV==='local'?'':'; Secure'}`;
const owner = (a:Actor) => { must(a?.role==='parent'); return a.id; };
const professional = (a:Actor,...allowed:string[]) => { must(a && allowed.includes(a.role) && !a.temporary); return a.id; };
function today() { return new Date().toISOString().slice(0,10); }
function validDates(sent:string,...dates:(string|null|undefined)[]) {
  must(dates.every(d=>!d || (d>=sent && d<=today())),'Vérifiez les dates des événements.',422);
}
const selection = z.object({associations:z.array(uuid).max(20).default([]),allAssociations:z.boolean().default(false),sharePhone:z.boolean().default(false),shareIdentity:z.boolean().default(false),associationReview:z.boolean().default(false),shareOriginal:z.boolean().default(false),press:z.boolean().default(false),elected:z.boolean().default(false),official:z.boolean().default(false),public:z.boolean().default(false),stats:z.boolean().default(false)});
async function verifySchool(db:D1Database,school:string) {
  lookup(await one(db,'SELECT id FROM schools WHERE id=? AND active=1',school));
}
async function consentWrites(db:D1Database,kind:string,record:string,parent:string,school:string,s:z.output<typeof selection>) {
  const linked = await all(db,'SELECT a.association_id id FROM association_schools a JOIN parent_associations p ON p.id=a.association_id WHERE a.school_id=? AND a.active=1 AND p.active=1',school);
  const previous = await all(db,'SELECT audience FROM consents WHERE kind=? AND record_id=? AND granted=1',kind,record);
  const active = new Set(linked.map(x=>x.id));
  must(s.associations.every(x=>active.has(x)||previous.some(p=>p.audience==='association:'+x)),'Association indisponible dans cet établissement.',422);
  const original=kind==='case'&&s.shareOriginal;
  const selected = new Set([...s.associations.filter(x=>active.has(x)).map(x=>'association:'+x),...(kind==='case'&&s.allAssociations?['associations_all']:[]),...(kind==='case'&&s.sharePhone?['contact_phone']:[]),...(kind==='case'&&s.shareIdentity?['contact_identity']:[]),...(kind==='case'&&s.associationReview?['ape_review']:[]),...(original?['share_original']:[]),...categories.filter(c=>s[c]),...(s.public?['public']:[]),...(kind==='outreach'&&s.stats?['stats']:[])]);
  const keys = new Set([...selected].filter(x=>x.startsWith('association:')));
  for(const key of [...categories,'public',...(kind==='case'?['associations_all','contact_phone','contact_identity','ape_review','share_original']:[]),...(kind==='outreach'?['stats']:[]),...previous.map(x=>x.audience)]) keys.add(key);
  const writes=[...keys].flatMap(key=>{
    const allowed=+selected.has(key);
    return [
      put(db,`INSERT INTO consent_history(kind,record_id,audience,granted,parent_id)
        SELECT ?,?,?,?,? WHERE COALESCE((SELECT granted FROM consents WHERE kind=? AND record_id=? AND audience=?),0)<>?`,
        kind,record,key,allowed,parent,kind,record,key,allowed),
      ...(!allowed&&key==='public' ? [
        put(db,`UPDATE ${tableFor(kind)} SET publication='withdrawn' WHERE id=? AND ${granted(kind,'?',"'public'")}`,record,record),
        put(db,"UPDATE versions SET withdrawn_at=CURRENT_TIMESTAMP WHERE kind=? AND record_id=? AND audience='public' AND withdrawn_at IS NULL",kind,record)
      ] : []),
      ...(!allowed&&key==='stats' ? [put(db,'UPDATE outreach SET stats_revision=NULL WHERE id=?',record)] : []),
      put(db,`INSERT INTO consents(kind,record_id,audience,granted) VALUES(?,?,?,?) ON CONFLICT(kind,record_id,audience)
        DO UPDATE SET granted=excluded.granted,changed_at=CURRENT_TIMESTAMP WHERE consents.granted<>excluded.granted`,kind,record,key,allowed)
    ];
  });
  if(original) writes.push(put(db,`INSERT INTO versions(id,kind,record_id,audience,title,body,details,author,approved_at)
    SELECT ?,'case',r.id,'shared',r.title,r.original,r.desired,r.parent_id,CURRENT_TIMESTAMP FROM requests r
    WHERE r.id=? AND r.parent_id=? AND NOT EXISTS(SELECT 1 FROM versions v WHERE v.kind='case'
      AND v.record_id=r.id AND v.audience='shared' AND v.withdrawn_at IS NULL AND ${originalShare('v')})`,id(),record,parent));
  return writes;
}
function originalShare(version:string) {
  return `${version}.approved_at IS NOT NULL AND ${version}.title=r.title
    AND ${version}.body=r.original AND ${version}.details=r.desired AND ${granted('case','r.id',"'share_original'")}`;
}
async function deleteComplaint(db:D1Database,record:string,actor:string,owned:boolean) {
  const [removed]=await db.batch([
    put(db,'DELETE FROM requests WHERE id=?'+(owned?' AND parent_id=?':'')+' RETURNING id',record,...(owned?[actor]:[])),
    put(db,"INSERT INTO audit(actor,action,target) SELECT ?,'case_deleted',? WHERE changes()=1",actor,record)
  ]);
  must(removed.results.length===1,'Doléance introuvable.',404);
  return json({ok:true});
}
async function throttle(db:D1Database,env:Env,req:Request,route:string,max:number,window=600) {
  must(env.PHONE_INDEX_KEY?.length>=32,'Service temporairement indisponible.',503);
  const time=now(), epoch=Math.floor(time/window), expires=(epoch+1)*window;
  const bucket=await mac(env.PHONE_INDEX_KEY,`rate:${route}:${epoch}:${req.headers.get('CF-Connecting-IP')??'local'}`);
  const state=await one(db,'INSERT INTO rate_limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',bucket,expires);
  if(!state || state.count>max) {
    const wait=expires-time;
    throw new Failure(429,`Trop de tentatives. Réessayez dans ${wait} s.`,{'Retry-After':String(wait)});
  }
}
async function turnstile(env:Env,proof:string) {
  if (env.APP_ENV==='local'&&!env.TURNSTILE_SECRET) return;
  must(env.TURNSTILE_SECRET,'Vérification anti-robot indisponible.',503);
  must(proof,'Confirmez le contrôle anti-robot.',422);
  const result=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:proof})
  });
  const check=await result.json<{success:boolean;hostname:string}>();
  must(check.success && check.hostname===new URL(env.PUBLIC_ORIGIN).hostname,'Contrôle anti-robot expiré ou invalide.',422);
}
async function startAccountSession(env:Env,account:{id:string;role:string;temporary:number},age:number) {
  const secret=token();
  await run(env.DB,'INSERT INTO sessions(hash,account_id,expires) VALUES(?,?,?)',await digest(secret),account.id,now()+age);
  return json({ok:true,role:account.role,temporary:!!account.temporary},200,{'Set-Cookie':cookie(env,secret,age)});
}
function caseQuery() {
  return `SELECT r.id,v.title,v.body,v.details,r.category,r.followup,MAX(v.validated_at,COALESCE((SELECT MAX(a.validated_at) FROM actions a WHERE a.request_id=r.id),v.validated_at),COALESCE(r.followup_at,v.validated_at)) updated_at,v.validated_at published_at,v.publication_association_name,v.public_first_name,
    e.name school,e.id school_id,e.country,e.city,e.campus,e.status,e.source,e.status_source,
    (SELECT COUNT(DISTINCT p.phone_index) FROM supports s JOIN parents p ON p.id=s.parent_id WHERE s.request_id=r.id
      AND s.active=1 AND p.active=1 AND (p.verified_at IS NOT NULL OR s.whatsapp_verified=1)) supports,
    (SELECT COUNT(DISTINCT p.phone_index) FROM supports s JOIN parents p ON p.id=s.parent_id WHERE s.request_id=r.id
      AND s.active=1 AND p.active=1 AND p.verified_at IS NOT NULL) parent_supports,
    (SELECT COUNT(*) FROM positions p JOIN association_schools a ON a.association_id=p.association_id AND a.school_id=r.school_id JOIN parent_associations pa ON pa.id=p.association_id WHERE p.request_id=r.id AND p.stance='supports' AND a.active=1 AND pa.active=1) association_supports
    FROM requests r JOIN schools e ON e.id=r.school_id JOIN versions v ON ${publicVersion('case')} WHERE ${publicWhere('case')}`;
}
function cohortFilters(q:URLSearchParams) {
  const filters:Record<string,string> = {};
  const rules:Record<string,string> = {country:'e.country',city:'e.city',school:'e.id',status:'e.status',nature:'r.nature',channel:'r.channel',from:'r.sent >=',to:'r.sent <='};
  const sql:string[] = [], args:string[] = [];
  for (const [key,col] of Object.entries(rules)) {
    const value=q.get(key);
    if (!value) continue;
    if (key==='from'||key==='to') date.parse(value);
    filters[key]=value;
    sql.push(col+(key==='from'||key==='to'?' ?':' = ?')); args.push(value);
  }
  return {filters,sql:sql.length?' AND '+sql.join(' AND '):'',args};
}
async function publicationSnapshot(db:D1Database,r:Row,recipient:string) {
  const first=await one(db,"SELECT date FROM events WHERE outreach_id=? AND type='substantive' ORDER BY date,rowid LIMIT 1",r.id);
  const latest=await one(db,`SELECT t.rating FROM ratings t WHERE t.event_id=(SELECT id FROM events WHERE outreach_id=? AND type='substantive' ORDER BY date DESC,rowid DESC LIMIT 1) ORDER BY t.rowid DESC LIMIT 1`,r.id);
  return JSON.stringify({recipient,sent:r.sent,first:first?.date??null,rating:latest?.rating??null,meeting:r.nature==='meeting'?r.meeting_state:null,held:r.held});
}
async function kpis(env:Env,q:URLSearchParams,a:Actor=null) {
  const db=env.DB;
  const {filters,sql,args}=cohortFilters(q);
  const date=today(), config=await settings(db);
  const threshold=int(config.wait_days,30,1,365);
  const minimum=int(config.minimum_cohort,5,3,100);
  const visibility=a ? sharedWhere('outreach',a.role)+" AND EXISTS(SELECT 1 FROM versions x WHERE x.kind='outreach' AND x.record_id=r.id AND x.audience='shared' AND x.revision=r.revision AND x.validated_at IS NOT NULL AND x.withdrawn_at IS NULL)" : `r.verification='verified' AND r.stats_revision=r.revision AND ${granted('outreach','r.id',"'stats'")}`;
  const result=await all(db,`WITH cohort AS (
    SELECT r.* FROM outreach r JOIN schools e ON e.id=r.school_id WHERE ${visibility} AND r.sent<=? ${sql}
    ) SELECT r.nature,r.channel,r.sent,r.updated_at,r.accepted,r.refused,r.held,r.meeting_rating,
    (SELECT MIN(x.date) FROM events x WHERE x.outreach_id=r.id AND x.type='substantive' AND x.date<=?) first,
    (SELECT COUNT(*) FROM events x WHERE x.outreach_id=r.id AND x.type='reminder' AND x.date<=?) relances,
    (SELECT t.rating FROM ratings t WHERE t.event_id=(SELECT x.id FROM events x WHERE x.outreach_id=r.id AND x.type='substantive' AND x.date<=? ORDER BY x.date DESC,x.rowid DESC LIMIT 1) ORDER BY t.rowid DESC LIMIT 1) rating
    FROM cohort r`,...(a?[a.id,now()]:[]),date,...args,date,date,date);
  const metrics=calculate(result as CohortRow[],date,threshold);
  return {date,threshold,minimum,filters,masked:result.length>0&&result.length<minimum,metrics:result.length>0&&result.length<minimum?null:metrics};
}

async function actorForSession(db:D1Database,sessionHash:string|null):Promise<Actor> {
  if(!sessionHash) return null;
  const s=await one(db,`SELECT p.id parent,p.verified_at,s.auth_method,a.id account,a.role,a.temporary
      FROM sessions s LEFT JOIN parents p ON p.id=s.parent_id AND p.active=1 AND (p.verified_at IS NOT NULL OR s.auth_method='whatsapp')
      LEFT JOIN accounts a ON a.id=s.account_id AND a.active=1 WHERE s.hash=? AND s.expires>?`,sessionHash,now());
  return s?.parent ? {id:s.parent,role:'parent',temporary:0,whatsapp:s.auth_method==='whatsapp',verified:!!s.verified_at} : s?.account ? {id:s.account,role:s.role,temporary:s.temporary,whatsapp:s.auth_method==='whatsapp'} : null;
}
async function api(req:Request,env:Env,path:string,urlObject:URL):Promise<Response> {
  const db=env.DB, q=urlObject.searchParams;
  const method=req.method;
  if (path==='/api/whatsapp/webhook') return whatsapp(req,env,urlObject);
  if (method!=='GET'&&method!=='HEAD') {
    const origin=req.headers.get('Origin');
    must(origin===env.PUBLIC_ORIGIN && origin===urlObject.origin && req.headers.get('Content-Type')?.split(';')[0]==='application/json','Origine ou format de requête invalide.');
  }
  const input=async <T extends z.ZodType>(schema:T):Promise<z.output<T>> => {
    must(Number(req.headers.get('Content-Length')??0)<=160000,'Requête trop volumineuse.',413);
    const raw=await req.text();
    must(bytes(raw).length<=160000,'Requête trop volumineuse.',413);
    try { return schema.parse(JSON.parse(raw)); }
    catch(e) { if(e instanceof z.ZodError) throw e; throw new Failure(400,'JSON invalide.'); }
  };
  const sessionSecret=req.headers.get('Cookie')?.split(/; */).find(x=>x.startsWith(cookieName(env)+'='))?.split('=')[1];
  const sessionHash=sessionSecret && /^[0-9a-f]{64}$/.test(sessionSecret)?await digest(sessionSecret):null;
  const getActor=()=>actorForSession(db,sessionHash);
  if(method==='GET'&&path==='/api/config') {
    const s=await settings(db);
    const summary=await one(db,`SELECT COUNT(*) schools,COUNT(DISTINCT country) countries,MAX(imported_at) imported_at,SUM(status<>'unknown') statuses FROM schools WHERE active=1`);
    return json({publisher:s.publisher??'',associationLabel:s.association_label??'Associations de parents d’élèves',turnstile:env.TURNSTILE_SITE_KEY??'',summary,natures:configuredNatures(s.outreach_natures),retention:int(s.retention_days,365,30,3650),whatsappAuth:!!authAction(env),requireWhatsapp:requiresWhatsApp(env),local:env.APP_ENV==='local'});
  }
  if(method==='GET'&&path==='/api/directory/legal-references') {
    return json(await all(db,`SELECT id,country,title,scope,source_url,source_label,parliament_url,verified_on
      FROM directory_legal_references ORDER BY country,verified_on DESC,title`));
  }
  if(method==='GET'&&path==='/api/schools') {
    return json(await all(db,`SELECT id,name,country,city,campus,status,accreditation,levels,website,school_year,source,status_source,verified_at FROM schools WHERE active=1 ORDER BY country,city,name,campus`));
  }
  const schoolPath=path.match(/^\/api\/schools\/([^/]+)$/);
  if(method==='GET'&&schoolPath) {
    const school=lookup(await one(db,'SELECT id,name,country,city,campus,status,uai,accreditation,levels,accreditation_note,website,school_year,source,status_source,verified_at FROM schools WHERE active=1 AND id=?',schoolPath[1]));
    const associations=await all(db,'SELECT p.id,p.name FROM parent_associations p JOIN association_schools a ON a.association_id=p.id WHERE p.active=1 AND a.active=1 AND a.school_id=? ORDER BY p.name',school.id);
    return json({...school,associations});
  }
  if(method==='GET'&&path==='/api/actions') {
    return json(await all(db,`SELECT a.id,a.type,a.organization,a.date,a.state,r.id request,v.title FROM actions a
      JOIN requests r ON r.id=a.request_id JOIN versions v ON ${publicVersion('case')}
      WHERE a.validated_at IS NOT NULL AND ${publicWhere('case')} ORDER BY a.date DESC,a.rowid DESC LIMIT 3`));
  }
  if(method==='GET'&&path==='/api/finance') return json(await all(db,'SELECT * FROM finance WHERE published=1 ORDER BY section,year DESC,label'));
  if(method==='GET'&&path==='/api/kpis') return json(await kpis(env,q));
  if(method==='GET'&&path==='/api/outreach') {
    const {sql,args}=cohortFilters(q);
    return json(await all(db,`SELECT r.id,v.title,v.body,v.details,v.snapshot,r.nature,r.channel,e.name school,e.city,e.country,e.campus,e.status,v.validated_at updated_at
      FROM outreach r JOIN schools e ON e.id=r.school_id JOIN versions v ON ${publicVersion('outreach')}
      WHERE ${publicWhere('outreach')} ${sql} ORDER BY v.validated_at DESC LIMIT 100`,...args));
  }
  if(method==='GET'&&path==='/api/cases') {
    const {sql,args}=cohortFilters(new URLSearchParams([...q].filter(([k])=>['country','city','school','status'].includes(k))));
    const search=q.get('q')?.trim().slice(0,120);
    const category=q.get('category'), followup=q.get('followup');
    const filters=sql+(search?' AND (instr(lower(v.title),lower(?))>0 OR instr(lower(v.body),lower(?))>0)':'')+(category?' AND r.category=?':'')+(followup?' AND r.followup=?':'');
    const params=[...args,...(search?[search,search]:[]),...(category?[category]:[]),...(followup?[followup]:[])];
    const page=int(q.get('page')??undefined,1,1,100000), sort=q.get('sort')==='supports'?'supports DESC,':'';
    const total=await one(db,`SELECT COUNT(*) total FROM (${caseQuery()} ${filters})`,...params);
    const items=await all(db,`${caseQuery()} ${filters} ORDER BY ${sort} updated_at DESC,r.id LIMIT 12 OFFSET ?`,...params,(page-1)*12);
    for (const item of items) item.positions=await casePositions(db,item.id,item.school_id);
    return json({items,total:total?.total??0,page});
  }
  const quickSupport=path.match(/^\/api\/cases\/([a-f0-9-]{36})\/support$/);
  if(quickSupport&&(method==='GET'||method==='POST')) {
    const actor=await getActor();
    const record=quickSupport[1];
    if(method==='GET') {
      const saved=actor?.role==='parent'&&await one(db,'SELECT active FROM supports WHERE request_id=? AND parent_id=?',record,actor.id);
      return json({supported:!!(saved&&saved.active)});
    }
    must(actor?.role==='parent'&&actor.whatsapp,'Connectez-vous avec WhatsApp pour soutenir cette doléance.',401);
    await input(z.object({}));
    await throttle(db,env,req,path,20);
    const [saved]=await db.batch(whatsappSupportWrites(db,record,actor.id));
    must(saved.meta.changes===1,'Cette doléance n’est plus ouverte au soutien.',404);
    return json({supported:true});
  }
  const casePath=path.match(/^\/api\/cases\/([^/]+)$/);
  if(method==='GET'&&casePath) {
    const item=lookup(await one(db,caseQuery()+' AND r.id=?',casePath[1]));
    const [positions,actions,supporters,schoolSupports]=await Promise.all([
      casePositions(db,item.id,item.school_id),
      all(db,'SELECT type,organization,date,deadline,state,source,body FROM actions WHERE request_id=? AND validated_at IS NOT NULL ORDER BY date DESC',item.id),
      all(db,`SELECT s.abbreviated FROM supports s JOIN parents p ON p.id=s.parent_id WHERE s.request_id=? AND s.active=1 AND p.active=1 AND p.verified_at IS NOT NULL AND s.abbreviated IS NOT NULL LIMIT 100`,item.id),
      one(db,`SELECT COUNT(DISTINCT p.phone_index) total FROM supports s JOIN parents p ON p.id=s.parent_id JOIN parent_schools ps ON ps.parent_id=p.id AND ps.school_id=? WHERE s.request_id=? AND s.active=1 AND p.active=1 AND p.verified_at IS NOT NULL`,item.school_id,item.id)
    ]);
    return json({...item,positions,actions,supporters,schoolSupports:schoolSupports?.total??0});
  }
  if(method==='GET'&&path==='/api/session') return json(await getActor());
  if(method==='POST'&&path==='/api/logout') {
    if(sessionHash) await run(db,'DELETE FROM sessions WHERE hash=?',sessionHash);
    return json({ok:true},200,{'Set-Cookie':cookie(env,'',0)});
  }
  if(method==='POST'&&path==='/api/bootstrap') {
    await throttle(db,env,req,path,5);
    const b=await input(z.object({key:clean(300),username:clean(80),password:z.string().min(15).max(200),totp:z.string().regex(/^[A-Z2-7]{32,80}$/),code:z.string().regex(/^\d{6}$/)}));
    must(env.BOOTSTRAP_TOKEN && env.BOOTSTRAP_TOKEN.length>=32 && equal(env.BOOTSTRAP_TOKEN,b.key));
    must(await totp(b.totp,b.code),'Code de vérification invalide.',422);
    const a=id();
    const result=await run(db,`INSERT INTO accounts(id,username,password,role,temporary,totp) SELECT ?,?,?,'admin',0,? WHERE NOT EXISTS(SELECT 1 FROM accounts WHERE role='admin')`,a,b.username.toLowerCase(),await password(b.password),await seal(env.CONTACT_KEY,b.totp));
    must(result.meta.changes===1,'Administration déjà initialisée.',409);
    return json({ok:true},201);
  }
  if(method==='POST'&&path==='/api/login') {
    await throttle(db,env,req,path,8);
    const b=await input(z.object({username:clean(80),password:clean(200),code:optional(6)}));
    const a=await one(db,'SELECT * FROM accounts WHERE username=? AND active=1',b.username.toLowerCase());
    const calculated=await password(b.password,a?.password.split('.')[0]??'0'.repeat(64));
    must(a && equal(a.password,calculated),'Identifiants ou code invalides.',401);
    if(a.role==='admin') {
      const secret=await unseal(env.CONTACT_KEY,a.totp);
      must(await totp(secret,b.code),'Identifiants ou code invalides.',401);
      const replay=await mac(env.PHONE_INDEX_KEY,`totp:${a.id}:${b.code}`);
      const result=await run(db,'INSERT INTO rate_limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET expires=excluded.expires WHERE rate_limits.expires<?',replay,now()+95,now());
      must(result.meta.changes===1,'Attendez le prochain code à usage unique.',401);
    }
    return startAccountSession(env,{id:a.id,role:a.role,temporary:a.temporary},8*3600);
  }
  if(method==='POST'&&path==='/api/parent/exchange') {
    await throttle(db,env,req,path,20);
    const b=await input(z.object({token:z.string().regex(/^[0-9a-f]{64}$/)}));
    const hash=await digest(b.token), secret=token(), session=await digest(secret), time=now();
    const cfg=await settings(db), age=int(cfg.parent_session_hours,168,1,168)*3600;
    const [claim,insert]=await db.batch([
      put(db,`UPDATE parent_links SET consumed_by=? WHERE hash=? AND expires>? AND revoked=0 AND consumed_by IS NULL AND EXISTS(SELECT 1 FROM parents p WHERE p.id=parent_links.parent_id AND p.active=1 AND p.verified_at IS NOT NULL)`,session,hash,time),
      put(db,'INSERT INTO sessions(hash,parent_id,expires) SELECT ?,parent_id,? FROM parent_links WHERE hash=? AND consumed_by=?',session,time+age,hash,session)
    ]);
    must(claim.meta.changes===1 && insert.meta.changes===1,'Lien expiré, utilisé ou révoqué. Contactez l’équipe.',401);
    return json({ok:true},200,{'Set-Cookie':cookie(env,secret,age)});
  }
  const actor=await getActor();
  if(method==='POST'&&path==='/api/auth/whatsapp/start') {
    return startHostedSignIn(env,req,input,actor,sessionHash);
  }
  if(method==='GET'&&path===hostedCallback) return finishHostedSignIn(env,req,urlObject,sessionHash);
  if(method==='POST'&&path==='/api/password') {
    must(actor && actor.role!=='parent');
    const b=await input(z.object({current:clean(200),next:z.string().min(15).max(200)}));
    const a=lookup(await one(db,'SELECT password FROM accounts WHERE id=?',actor.id));
    must(equal(a.password,await password(b.current,a.password.split('.')[0])),'Mot de passe actuel invalide.',422);
    await db.batch([
      put(db,'UPDATE accounts SET password=?,temporary=0 WHERE id=?',await password(b.next),actor.id),
      put(db,'DELETE FROM sessions WHERE account_id=? AND hash<>?',actor.id,sessionHash),
      audit(db,actor.id,'password_changed',actor.id)
    ]);
    return json({ok:true});
  }
  if(method==='POST'&&(path==='/api/submit'||path==='/api/support')) return submit(req,env,path,input,actor);
  if(path.startsWith('/api/parent/')) {
    must(!requiresWhatsApp(env)||actor?.whatsapp,'Connectez-vous avec WhatsApp pour ouvrir votre suivi.',401);
    return parentRoutes(env,req,path,input,owner(actor));
  }
  if(path.startsWith('/api/workspace')) {
    const professionalId=professional(actor,'association','observer');
    must(!actor?.whatsapp,'Reconnectez-vous avec votre identifiant et votre mot de passe.',401);
    return workspace(env,req,path,q,input,actor!,professionalId);
  }
  if(path.startsWith('/api/admin/')) return admin(env,req,path,input,professional(actor,'admin'));
  throw new Failure(404,'Route API inconnue.');
}
type Input = <T extends z.ZodType>(schema:T)=>Promise<z.output<T>>;
async function casePositions(db:D1Database,record:string,school:string) {
  return all(db,`SELECT p.id,p.name,COALESCE(s.stance,'not_contacted') stance,
    CASE WHEN s.stance IN ('supports','neutral') THEN s.comment END comment,s.changed_at FROM parent_associations p
    JOIN association_schools a ON a.association_id=p.id LEFT JOIN positions s ON s.association_id=p.id AND s.request_id=?
    WHERE a.school_id=? AND p.active=1 AND a.active=1 ORDER BY p.name`,record,school);
}
const requiresWhatsApp=(env:Env)=>env.APP_ENV!=='local'||!!authAction(env);
const hostedCookieName=(env:Env)=>env.APP_ENV==='local'?'aefe_whatsapp_oauth':'__Host-aefe-whatsapp-oauth';
const hostedCookie=(env:Env,value:string,age:number)=>cookie(env,value,age,hostedCookieName(env)).replace('SameSite=Strict','SameSite=Lax');
async function startHostedSignIn(env:Env,req:Request,input:Input,actor:Actor,sessionHash:string|null) {
  const provider=authAction(env);
  must(provider,'La connexion WhatsApp n’est pas encore configurée.',503);
  must(actor?.role!=='admin','Déconnectez-vous de l’administration pour continuer.',403);
  const {purpose,returnTo,supportRequest}=await input(z.object({
    purpose:z.literal('parent').default('parent'),
    returnTo:z.string().max(300).optional(),supportRequest:uuid.optional()
  }));
  await throttle(env.DB,env,req,'whatsapp-hosted-start',8,60);
  const browser=token(), state=token(), verifier=token(), age=600;
  if(supportRequest) lookup(await one(env.DB,caseQuery()+' AND r.id=?',supportRequest));
  const target=supportRequest?'/soutenir?dossier='+supportRequest:returnTo && /^\/(?:deposer|soutenir)(?:\?dossier=[a-f0-9-]{36})?$/.test(returnTo)?returnTo:'/suivi';
  try {
    await run(env.DB,`INSERT INTO whatsapp_hosted_signins(browser_hash,state_hash,verifier,expires,purpose,return_to,session_hash,support_request_id)
      VALUES(?,?,?,?,?,?,?,?)`,await digest(browser),await digest(state),verifier,now()+age,purpose,target,sessionHash,supportRequest??null);
  } catch(error) {
    const cause=error instanceof Error && error.cause instanceof Error ? error.cause.message : '';
    const detail=error instanceof Error ? error.message+' '+cause : '';
    if(/no such table|no such column|has no column named/i.test(detail)) {
      throw new Failure(503,'La base du Worker ne dispose pas du schéma WhatsApp attendu. Référence : WA-D1-SCHEMA.');
    }
    if(/constraint failed|SQLITE_CONSTRAINT/i.test(detail)) {
      throw new Failure(503,'La base a refusé l’enregistrement de la tentative. Référence : WA-D1-CONSTRAINT.');
    }
    throw new Failure(503,'La base n’a pas enregistré la tentative WhatsApp. Référence : WA-D1-WRITE.');
  }
  const authorizationUrl=await provider.authorize(env.PUBLIC_ORIGIN+hostedCallback,state,verifier);
  return json({authorizationUrl},200,{'Set-Cookie':hostedCookie(env,browser,age)});
}
async function finishHostedSignIn(env:Env,req:Request,url:URL,currentSession:string|null) {
  const provider=authAction(env);
  must(provider,'La connexion WhatsApp n’est pas encore configurée.',503);
  const browser=req.headers.get('Cookie')?.split(/; */).find(value=>value.startsWith(hostedCookieName(env)+'='))?.split('=')[1]??'';
  const state=url.searchParams.get('state')??'';
  must(url.origin===env.PUBLIC_ORIGIN&&/^[a-f0-9]{64}$/.test(browser)&&/^[a-f0-9]{64}$/.test(state),
    'La connexion a expiré ou a été ouverte dans un autre navigateur.',401);
  const db=env.DB;
  const attempt=await one(db,`DELETE FROM whatsapp_hosted_signins WHERE browser_hash=? AND state_hash=? AND expires>?
    RETURNING verifier,purpose,return_to,session_hash,support_request_id`,await digest(browser),await digest(state),now());
  must(attempt,'La connexion a expiré ou a déjà été utilisée.',401);
  try {
    must(!currentSession||currentSession===attempt.session_hash,'La session a changé. Relancez la connexion.',409);
    return await openHostedSession(env,url,provider,attempt);
  } catch(e) {
    return hostedFailure(env,attempt.return_to,e);
  }
}
function hostedFailure(env:Env,target:string,error:unknown) {
  const reason=error instanceof AuthActionError
    ? (error.reason==='phone'?'phone':`${error.operation}-${error.reason}`)
    : error instanceof Failure
      ? (error.status===503?'config':[403,409].includes(error.status)?'access':'retry')
      : 'session';
  return hostedError(env,target,reason);
}
function hostedError(env:Env,target:string,reason:string) {
  const url=new URL(target,env.PUBLIC_ORIGIN);
  url.searchParams.set('wa_error',reason);
  return new Response(null,{status:303,headers:{Location:url.pathname+url.search,'Set-Cookie':hostedCookie(env,'',0)}});
}
async function openHostedSession(env:Env,url:URL,provider:NonNullable<ReturnType<typeof authAction>>,attempt:Row) {
  const db=env.DB;
  const sessionHash=attempt.session_hash as string|null;
  const actor=await actorForSession(db,sessionHash);
  must(!sessionHash||actor,'La session précédente a expiré. Relancez la connexion.',401);
  const code=url.searchParams.get('code');
  must(!url.searchParams.has('error')&&code&&code.length<=4096,'AuthAction a annulé ou refusé la connexion.',401);
  must(attempt.purpose==='parent','Utilisez votre identifiant et votre mot de passe pour l’espace professionnel.',403);
  const identity=await provider.identity(env.PUBLIC_ORIGIN+hostedCallback,code,attempt.verifier,url.searchParams.get('state')!);
  const phoneIndex=await mac(env.PHONE_INDEX_KEY,'phone:'+identity.phoneNumber);
  must(!actor||actor.role==='parent','Déconnectez-vous de votre espace professionnel.',403);
  const providerId=await digest(provider.domain+':'+identity.userId);
  const linked=await one(db,`SELECT p.id,p.active,p.phone_index FROM whatsapp_parent_identities w
    JOIN parents p ON p.id=w.parent_id WHERE w.provider_identity=?`,providerId);
  let parent=linked?.id;
  if(linked) {
    must(linked.active&&equal(linked.phone_index,phoneIndex),'Contactez l’équipe pour rétablir cet accès.',403);
    must(!actor||actor.id===linked.id,'Le numéro ne correspond pas à votre session actuelle.',409);
  } else {
    const previous=await one(db,'SELECT id,active FROM parents WHERE phone_index=? AND verified_at IS NOT NULL',phoneIndex);
    if(previous) must(previous.active&&actor?.id===previous.id&&actor?.verified,
      'Ce numéro est associé à un dossier existant. Ouvrez d’abord votre lien personnel ou demandez à l’équipe de vous en transmettre un.',409);
    must(!actor||actor.id===previous?.id,'Le numéro ne correspond pas à votre session actuelle.',409);
    parent=previous?.id??id();
    const contactKey=normalizeContactKey(env.CONTACT_KEY);
    if(!previous&&!contactKey) {
      return hostedError(env,attempt.return_to,env.CONTACT_KEY?.trim()?'contact-key-format':'contact-key-missing');
    }
    const contact=contactKey&&!previous?await seal(contactKey,{first:identity.name??'',last:'',phone:identity.phoneNumber}):null;
    try {
      await db.batch([
        ...(!previous?[put(db,'INSERT INTO parents(id,phone_index,contact) VALUES(?,?,?)',parent,phoneIndex,contact)]:[]),
        put(db,'INSERT INTO whatsapp_parent_identities(provider_identity,parent_id) VALUES(?,?)',providerId,parent)
      ]);
    } catch(error) {
      const concurrent=await one(db,`SELECT p.id FROM whatsapp_parent_identities w JOIN parents p ON p.id=w.parent_id
        WHERE w.provider_identity=? AND p.active=1 AND p.phone_index=?`,providerId,phoneIndex);
      if(!concurrent || (actor&&concurrent.id!==actor.id)) throw error;
      parent=concurrent.id;
    }
  }
  must(parent);
  const cfg=await settings(db);
  return whatsappSession(env,parent,sessionHash,attempt.return_to,int(cfg.parent_session_hours,168,1,168)*3600,attempt.support_request_id);
}
function whatsappSupportWrites(db:D1Database,record:string,parent:string) {
  const save=put(db,`INSERT INTO supports(request_id,parent_id,active,whatsapp_verified)
    SELECT r.id,p.id,1,1 FROM requests r JOIN versions v ON ${publicVersion('case')}
    JOIN parents p ON p.id=? AND p.active=1 JOIN whatsapp_parent_identities w ON w.parent_id=p.id
    WHERE r.id=? AND ${publicWhere('case')}
    ON CONFLICT(request_id,parent_id) DO UPDATE SET active=1,whatsapp_verified=1,
      abbreviated=CASE WHEN supports.active=1 THEN supports.abbreviated END`,parent,record);
  const closePending=put(db,`UPDATE support_queue SET state='withdrawn'
    WHERE request_id=? AND parent_id=? AND state IN ('pending','incomplete') AND changes()=1`,record,parent);
  return [save,closePending];
}
async function whatsappSession(env:Env,parent:string,sessionHash:string|null,returnTo:string,age:number,supportRequest:string|null) {
  const db=env.DB, secret=token();
  const result=await db.batch([
    put(db,"INSERT INTO sessions(hash,parent_id,expires,auth_method) VALUES(?,?,?,'whatsapp')",await digest(secret),parent,now()+age),
    ...(sessionHash?[put(db,'DELETE FROM sessions WHERE hash=?',sessionHash)]:[]),
    ...(supportRequest?whatsappSupportWrites(db,supportRequest,parent):[])
  ]);
  if(supportRequest&&result.at(-2)?.meta.changes!==1) returnTo+='&soutien=indisponible';
  const headers=new Headers();
  headers.append('Set-Cookie',cookie(env,secret,age));
  headers.append('Set-Cookie',hostedCookie(env,'',0));
  headers.set('Location',returnTo);
  return new Response(null,{status:303,headers});
}

const applicantSchema=z.object({first:clean(80),last:clean(80)});
const studentSchema=z.object({first:optional(80),last:optional(80),className:z.enum([...studentClasses,'']).default('')});
const contactSchema=applicantSchema.extend({phone:clean(40),relationship:clean(200),contact:z.literal(true)});
async function submit(req:Request,env:Env,path:string,input:Input,actor:Actor) {
  must(!actor||actor.role==='parent');
  must(!requiresWhatsApp(env)||actor?.whatsapp,'Connectez-vous avec WhatsApp avant d’envoyer votre demande.',401);
  const db=env.DB;
  const b=await input(z.object({key:uuid,contact:contactSchema.optional(),proof:optional(3000),school:uuid.optional(),category:z.enum(caseCategories).optional(),title:clean(180).optional(),original:text.optional(),desired:text.optional(),consent:selection.optional(),request:uuid.optional(),abbreviated:z.boolean().default(false),relationship:z.enum(schoolRelationships).optional(),student:studentSchema.optional(),applicant:applicantSchema.optional()}));
  const relationship=b.relationship??b.contact?.relationship;
  const student=b.student&&Object.values(b.student).some(Boolean)?b.student:null;
  must(!student||(path==='/api/submit'&&relationship===parentRelationship),'Les informations sur l’enfant sont réservées aux doléances déposées par un parent d’élève.',422);
  const key=await digest(path+':'+(actor?.id??'public')+':'+b.key);
  const existing=await one(db,'SELECT reference FROM idempotency WHERE id=?',key);
  if(existing) return json({reference:existing.reference});
  await throttle(db,env,req,path,20);
  if(!actor) await turnstile(env,b.proof);
  const writes:D1PreparedStatement[]=[];
  let parent=actor?.id;
  if(!parent) {
    must(b.contact,'Coordonnées requises.',422);
    let normalized:string;
    try { normalized=phone(b.contact.phone); } catch { throw new Failure(422,'Numéro WhatsApp international invalide.'); }
    parent=id();
    writes.push(put(db,'INSERT INTO parents(id,phone_index,contact) VALUES(?,?,?)',parent,await mac(env.PHONE_INDEX_KEY,'phone:'+normalized),await seal(env.CONTACT_KEY,{...b.contact,phone:normalized})));
  }
  let reference=id();
  if(path==='/api/support') {
    must(b.request,'Référence manquante.',422);
    const item=lookup(await one(db,caseQuery()+' AND r.id=?',b.request));
    reference=actor?.verified?item.id:id();
    if(!actor?.verified) {
      must(b.school,'Établissement requis.',422);
      await verifySchool(db,b.school);
      const pending=await one(db,"SELECT id FROM support_queue WHERE parent_id=? AND request_id=? AND state IN ('pending','incomplete')",parent,item.id);
      if(pending) return json({reference:pending.id});
      writes.push(put(db,`INSERT INTO support_queue(id,parent_id,request_id,school_id,abbreviated)
        SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM support_queue WHERE parent_id=? AND request_id=? AND state IN ('pending','incomplete'))`,
        reference,parent,item.id,b.school,+(!actor?.whatsapp&&b.abbreviated),parent,item.id));
      writes.push(put(db,`INSERT INTO idempotency(id,reference) SELECT ?,id FROM support_queue WHERE parent_id=? AND request_id=?
        AND state IN ('pending','incomplete') LIMIT 1`,key,parent,item.id));
    } else {
      const p=lookup(await one(db,'SELECT contact FROM parents WHERE id=?',parent));
      const c=b.abbreviated?await unseal(env.CONTACT_KEY,p.contact):null;
      writes.push(put(db,`INSERT INTO supports(request_id,parent_id,abbreviated) VALUES(?,?,?)
        ON CONFLICT(request_id,parent_id) DO UPDATE SET active=1,abbreviated=excluded.abbreviated`,item.id,parent,c?.first&&c?.last?c.first+' '+[...c.last][0]+'.':null));
    }
  } else {
    must(b.school&&b.category&&b.title&&b.original&&b.desired&&b.consent&&schoolRelationships.some(choice=>choice===relationship),'Complétez les champs du dossier.',422);
    await verifySchool(db,b.school);
    if(actor) {
      must(b.applicant,'Indiquez votre prénom et votre nom.',422);
      const profile=lookup(await one(db,'SELECT contact FROM parents WHERE id=? AND active=1',parent));
      const contact=await unseal(env.CONTACT_KEY,profile.contact);
      writes.push(put(db,'UPDATE parents SET contact=? WHERE id=? AND active=1',
        await seal(env.CONTACT_KEY,{...contact,...b.applicant}),parent));
    }
    writes.push(put(db,`INSERT INTO requests(id,parent_id,school_id,category,title,original,desired,relationship,contact_confirmed,parent_verified,publication,student_details) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      reference,parent,b.school,b.category,b.title,b.original,b.desired,relationship,+!!actor,+!!actor?.verified,b.consent.public?'proposed':'private',student?await seal(env.CONTACT_KEY,student):null));
    writes.push(...await consentWrites(db,'case',reference,parent,b.school,b.consent));
  }
  const queued=path==='/api/support'&&!actor?.verified;
  if(!queued) writes.push(put(db,'INSERT INTO idempotency(id,reference) VALUES(?,?)',key,reference));
  try { await db.batch(writes); }
  catch(e) {
    const retry=await one(db,'SELECT reference FROM idempotency WHERE id=?',key);
    if(retry) return json({reference:retry.reference});
    throw e;
  }
  if(queued) reference=(await one(db,'SELECT reference FROM idempotency WHERE id=?',key))?.reference??reference;
  return json({reference},201);
}
async function privateStudentDetails(env:Env,row:Row) {
  row.student=row.student_details?await unseal(env.CONTACT_KEY,row.student_details):null;
  delete row.student_details;
}
const party=z.object({name:clean(180),email:z.union([z.email().max(254),z.literal('')]).optional().default('')});
async function complaintFirstName(env:Env,parent:string) {
  const profile=await one(env.DB,'SELECT contact FROM parents WHERE id=? AND active=1',parent);
  const contact=profile?.contact?await unseal(env.CONTACT_KEY,profile.contact):null;
  const first=typeof contact?.first==='string'?contact.first.trim():'';
  return first.length<=80&&/^[\p{L}\p{M}]+(?:[ ’'‐‑-][\p{L}\p{M}]+)*$/u.test(first)?first:null;
}
async function parentRoutes(env:Env,req:Request,path:string,input:Input,parent:string) {
  const db=env.DB, method=req.method;
  if(method==='GET'&&path==='/api/parent/dashboard') {
    const [cases,outreach,supports,actions,complements,events,consents,versions,pendingSupports]=await Promise.all([
      all(db,`SELECT r.*,e.name school FROM requests r JOIN schools e ON e.id=r.school_id WHERE r.parent_id=? ORDER BY r.created_at DESC`,parent),
      all(db,`SELECT r.*,e.name school FROM outreach r JOIN schools e ON e.id=r.school_id WHERE r.parent_id=? ORDER BY r.sent DESC`,parent),
      all(db,`SELECT s.request_id,s.active,COALESCE(v.title,'Doléance retirée') title FROM supports s JOIN requests r ON r.id=s.request_id LEFT JOIN versions v ON ${publicWhere('case')} AND ${publicVersion('case')} WHERE s.parent_id=?`,parent),
      all(db,`SELECT a.request_id,a.type,a.organization,a.date,a.deadline,a.state,a.source,a.body
        FROM actions a JOIN requests r ON r.id=a.request_id WHERE r.parent_id=? AND a.validated_at IS NOT NULL ORDER BY a.date DESC,a.rowid DESC`,parent),
      all(db,`SELECT c.request_id,c.body,c.created_at FROM complements c JOIN requests r ON r.id=c.request_id
        WHERE r.parent_id=? ORDER BY c.rowid`,parent),
      all(db,`SELECT x.*,(SELECT rating FROM ratings t WHERE t.event_id=x.id ORDER BY rowid DESC LIMIT 1) rating
        FROM events x JOIN outreach r ON r.id=x.outreach_id WHERE r.parent_id=? ORDER BY x.date DESC,x.rowid DESC`,parent),
      all(db,`SELECT c.kind,c.record_id,c.audience FROM consents c WHERE c.granted=1 AND
        ((c.kind='case' AND c.record_id IN (SELECT id FROM requests WHERE parent_id=?))
        OR (c.kind='outreach' AND c.record_id IN (SELECT id FROM outreach WHERE parent_id=?)))`,parent,parent),
      all(db,`SELECT v.* FROM versions v WHERE v.audience='public' AND v.withdrawn_at IS NULL AND
        ((v.kind='case' AND v.record_id IN (SELECT id FROM requests WHERE parent_id=?))
        OR (v.kind='outreach' AND v.record_id IN (SELECT id FROM outreach WHERE parent_id=?))) ORDER BY v.rowid DESC`,parent,parent),
      all(db,`SELECT s.request_id,v.title FROM support_queue s
        JOIN requests r ON r.id=s.request_id JOIN versions v ON ${publicVersion('case')}
        WHERE s.parent_id=? AND s.state IN ('pending','incomplete') AND ${publicWhere('case')} GROUP BY s.request_id,v.title`,parent)
    ]);
    for(const item of cases) {
      item.actions=actions.filter(action=>action.request_id===item.id);
      item.complements=complements.filter(entry=>entry.request_id===item.id).map(({body,created_at})=>({body,created_at}));
      try {
        await privateStudentDetails(env,item);
      } catch {
        delete item.student_details;
        item.private_details_unavailable=true;
      }
    }
    for(const item of outreach) {
      item.events=events.filter(event=>event.outreach_id===item.id);
      try {
        item.parties=await unseal(env.CONTACT_KEY,item.parties);
      } catch {
        item.parties={};
        item.private_details_unavailable=true;
      }
    }
    for(const [kind,rows] of [['case',cases],['outreach',outreach]] as const) for(const r of rows) {
      r.consents=consents.filter(c=>c.kind===kind&&c.record_id===r.id).map(({audience})=>({audience}));
      r.versions=versions.filter(v=>v.kind===kind&&v.record_id===r.id)
        .map(({id,title,body,details,snapshot,approved_at,validated_at,public_first_name})=>
          ({id,title,body,details,snapshot,approved_at,validated_at,public_first_name:public_first_name??null}));
    }
    const publicFirstName=cases.some(r=>r.consents.some((c:Row)=>c.audience==='public'))?
      await complaintFirstName(env,parent).catch(()=>null):null;
    return json({cases,outreach,supports,pendingSupports,publicFirstName});
  }
  if(method==='POST'&&path==='/api/parent/outreach') {
    const b=await input(z.object({school:uuid,request:uuid.optional(),nature:clean(60),channel:z.enum(channel),subject:clean(180),summary:text,sent:date,
      from:party,to:z.array(party).min(1).max(20),cc:z.array(party).max(20),consent:selection}));
    await verifySchool(db,b.school);
    const options=configuredNatures((await settings(db)).outreach_natures);
    must(b.nature==='meeting'||b.nature==='request'||Object.hasOwn(options,b.nature),'Nature de démarche inconnue.',422);
    validDates('1900-01-01',b.sent);
    if(b.request) lookup(await one(db,'SELECT id FROM requests WHERE id=? AND parent_id=? AND school_id=?',b.request,parent,b.school));
    if(b.channel==='email') must([b.from,...b.to,...b.cc].every(p=>p.email),'Renseignez les adresses email de cet échange.',422);
    const reference=id();
    await db.batch([
      put(db,`INSERT INTO outreach(id,parent_id,school_id,request_id,nature,channel,subject,summary,parties,sent,publication) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        reference,parent,b.school,b.request??null,b.nature,b.channel,b.subject,b.summary,await seal(env.CONTACT_KEY,{from:b.from,to:b.to,cc:b.cc}),b.sent,b.consent.public?'proposed':'private'),
      ...await consentWrites(db,'outreach',reference,parent,b.school,b.consent)
    ]);
    return json({reference},201);
  }
  if(method==='POST'&&path==='/api/parent/withdraw-support') {
    const b=await input(z.object({request:uuid}));
    await db.batch([
      put(db,'UPDATE supports SET active=0,abbreviated=NULL WHERE parent_id=? AND request_id=?',parent,b.request),
      put(db,"UPDATE support_queue SET state='withdrawn' WHERE parent_id=? AND request_id=? AND state IN ('pending','incomplete')",parent,b.request)
    ]);
    return json({ok:true});
  }
  const match=path.match(/^\/api\/parent\/(case|outreach)\/([^/]+)\/(consent|propose|approve|complement|event|rating|meeting|delete)$/);
  if(method==='POST'&&match) {
    const [,kind,record,action]=match;
    const table=tableFor(kind);
    const r=lookup(await one(db,`SELECT * FROM ${table} WHERE id=? AND parent_id=?`,record,parent));
    if(action==='delete') {
      must(kind==='case','Cette opération est réservée aux doléances.',404);
      await input(z.object({confirmation:z.literal('EFFACER')}));
      return deleteComplaint(db,record,parent,true);
    }
    if(action==='consent') {
      const b=await input(selection);
      const writes=await consentWrites(db,kind,record,parent,r.school_id,b);
      if(writes.length) await db.batch(writes);
    } else if(action==='propose'||action==='approve') {
      must(await one(db,'SELECT granted FROM consents WHERE kind=? AND record_id=? AND audience=? AND granted=1',kind,record,'public'),'Autorisez d’abord la diffusion publique.',422);
      if(action==='propose') {
        const b=await input(z.object({title:clean(180),body:text,details:optional(2500),recipient:optional(180),publicFirstName:clean(80).optional()}));
        const first=kind==='case'&&b.publicFirstName?await complaintFirstName(env,parent):null;
        must(!b.publicFirstName||first===b.publicFirstName,'Le prénom a changé. Rechargez votre suivi avant de confirmer.',409);
        await db.batch([
          put(db,`INSERT INTO versions(id,kind,record_id,audience,title,body,details,revision,author,snapshot,approved_at,public_first_name) VALUES(?,?,?,'public',?,?,?,?,?,?,CURRENT_TIMESTAMP,?)`,id(),kind,record,b.title,b.body,b.details,r.revision??null,parent,kind==='outreach'?await publicationSnapshot(db,r,b.recipient):null,first),
          put(db,`UPDATE ${table} SET publication='proposed' WHERE id=? AND publication<>'published'`,record)
        ]);
      } else {
        const b=await input(z.object({version:uuid,publicFirstName:clean(80).optional()}));
        const first=kind==='case'&&b.publicFirstName?await complaintFirstName(env,parent):null;
        must(!b.publicFirstName||first===b.publicFirstName,'Le prénom a changé. Rechargez votre suivi avant de confirmer.',409);
        const changed=await run(db,"UPDATE versions SET approved_at=CURRENT_TIMESTAMP,public_first_name=? WHERE id=? AND kind=? AND record_id=? AND audience='public' AND withdrawn_at IS NULL AND validated_at IS NULL",first,b.version,kind,record);
        must(changed.meta.changes===1,'Version indisponible.',404);
      }
    } else if(kind==='case'&&action==='complement') {
      const b=await input(z.object({body:text}));
      await run(db,'INSERT INTO complements(id,request_id,body) VALUES(?,?,?)',id(),record,b.body);
    } else if(kind==='outreach') {
      const update=put(db,`UPDATE outreach SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?`,record);
      if(action==='event') {
        const b=await input(z.object({type:z.enum(['reminder','automatic','acknowledgement','substantive']),date,service:optional(),summary:optional(12000),replace:uuid.optional()}));
        validDates(r.sent,b.date);
        if(b.replace) {
          const [saved]=await db.batch([
            put(db,'INSERT INTO event_revisions(event_id,type,date,service,summary) SELECT id,type,date,service,summary FROM events WHERE id=? AND outreach_id=?',b.replace,record),
            put(db,'UPDATE events SET type=?,date=?,service=?,summary=? WHERE id=? AND outreach_id=?',b.type,b.date,b.service,b.summary,b.replace,record),
            put(db,'UPDATE outreach SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND changes()>0',record)
          ]);
          must(saved.meta.changes===1,'Événement introuvable dans cette démarche.',404);
        } else await db.batch([put(db,'INSERT INTO events(id,outreach_id,type,date,service,summary) VALUES(?,?,?,?,?,?)',id(),record,b.type,b.date,b.service,b.summary),update]);
      } else if(action==='rating') {
        const b=await input(z.object({event:uuid,rating,comment:optional(2500)}));
        const query=`INSERT INTO ratings(id,event_id,rating,comment) SELECT ?,id,?,? FROM events WHERE id=? AND id=(SELECT id FROM events WHERE outreach_id=? AND type='substantive' ORDER BY date DESC,rowid DESC LIMIT 1)`;
        const [result]=await db.batch([put(db,query,id(),b.rating,b.comment,b.event,record),put(db,'UPDATE outreach SET revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND changes()>0',record)]);
        must(result.meta.changes===1,'Appréciez la dernière réponse de fond.',422);
      } else if(action==='meeting') {
        must(r.nature==='meeting','Démarche sans rendez-vous.',422);
        const b=await input(z.object({state:z.enum(['waiting','accepted','proposed','confirmed','refused','held','cancelled']),proposed:date.nullish(),planned:date.nullish(),held:date.nullish(),rating:rating.nullish()}));
        validDates(r.sent,b.held);
        must((b.state==='held')===!!b.held && (!b.rating||b.held) && (!b.planned||b.planned>=r.sent) && (!b.proposed||b.proposed>=r.sent),'Dates ou état du rendez-vous incohérents.',422);
        await run(db,`UPDATE outreach SET meeting_state=?,proposed=?,planned=?,held=?,meeting_rating=?,accepted=MAX(accepted,?),refused=MAX(refused,?),revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?`,
          b.state,b.proposed??null,b.planned??null,b.held??null,b.rating??null,+['accepted','proposed','confirmed','held'].includes(b.state),+(b.state==='refused'),record);
      } else throw new Failure(404,'Action inconnue.');
    } else throw new Failure(404,'Action inconnue.');
    return json({ok:true});
  }
  throw new Failure(404,'Route personnelle inconnue.');
}

const actionSchema=z.object({request:uuid,type:clean(70),organization:clean(180),date,deadline:date.nullish(),state:clean(70),source:url.nullish(),body:text});
function associationPublicationCandidates() {
  return `SELECT v.id,r.id request,v.title,v.body,v.details,e.name school,p.id association_id,p.name association
    FROM versions v JOIN requests r ON r.id=v.record_id JOIN schools e ON e.id=r.school_id
    JOIN mandates m ON m.school_id=r.school_id JOIN accounts account ON account.id=m.account_id
    JOIN association_schools link ON link.association_id=m.association_id AND link.school_id=m.school_id
    JOIN parent_associations p ON p.id=m.association_id
    WHERE m.account_id=? AND (m.expires IS NULL OR m.expires>?) AND m.active=1 AND link.active=1 AND p.active=1
      AND account.role='association' AND account.active=1 AND account.temporary=0
      AND v.kind='case' AND v.audience='public' AND v.approved_at IS NOT NULL AND v.validated_at IS NULL
      AND v.withdrawn_at IS NULL AND r.verification='verified'
      AND ${granted('case','r.id',"'public'")}
      AND (${granted('case','r.id',"'associations_all'")} OR ${granted('case','r.id',"'association:'||p.id")})
      AND v.id=(SELECT newest.id FROM versions newest WHERE newest.kind='case' AND newest.record_id=r.id
        AND newest.audience='public' AND newest.withdrawn_at IS NULL ORDER BY newest.rowid DESC LIMIT 1)`;
}
function checkPublicationText(v:Row) {
  must(!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test([v.title,v.body,v.details,v.snapshot].join(' ')) &&
    !/\+\d[\d .()-]{7,}\d/.test([v.title,v.body,v.details,v.snapshot].join(' ')),
  'Retirez les coordonnées avant diffusion.',422);
}
async function publishAsAssociation(db:D1Database,input:Input,account:string) {
  const b=await input(z.object({version:uuid,association:uuid}));
  const candidates=associationPublicationCandidates();
  const v=lookup(await one(db,candidates+' AND v.id=? AND p.id=?',account,now(),b.version,b.association));
  checkPublicationText(v);
  const [updated]=await db.batch([
    put(db,`UPDATE versions SET validated_at=CURRENT_TIMESTAMP,publication_association_id=?,publication_association_name=(
      SELECT name FROM parent_associations WHERE id=?
    ) WHERE id=? AND EXISTS(SELECT 1 FROM (${candidates}) eligible WHERE eligible.id=versions.id AND eligible.association_id=?)`,
    b.association,b.association,b.version,account,now(),b.association),
    put(db,`INSERT INTO audit(actor,action,target) SELECT ?,'association_publication',? WHERE changes()=1`,account,b.version),
    put(db,"UPDATE requests SET publication='published' WHERE id=? AND changes()=1",v.request)
  ]);
  must(updated.meta.changes===1,'La version ou votre habilitation a changé.',409);
  return json({ok:true,reference:v.request});
}
async function supportAsAssociation(db:D1Database,input:Input,account:string) {
  const b=await input(z.object({request:uuid,association:uuid}));
  const eligible=`SELECT r.id,m.association_id,m.account_id,'supports' FROM requests r
    JOIN mandates m ON m.school_id=r.school_id JOIN accounts account ON account.id=m.account_id
    JOIN parent_associations p ON p.id=m.association_id
    JOIN association_schools a ON a.association_id=m.association_id AND a.school_id=m.school_id
    WHERE r.id=? AND m.association_id=? AND m.account_id=? AND (m.expires IS NULL OR m.expires>?)
      AND m.active=1 AND a.active=1 AND p.active=1 AND account.role='association' AND account.active=1 AND account.temporary=0
      AND ${publicWhere('case')} AND EXISTS(SELECT 1 FROM versions v WHERE ${publicVersion('case')})`;
  const args=[b.request,b.association,account,now()];
  must(await one(db,eligible,...args));
  await db.batch([
    put(db,`INSERT INTO positions(request_id,association_id,account_id,stance) ${eligible}
      ON CONFLICT(request_id,association_id) DO UPDATE SET account_id=excluded.account_id,stance=excluded.stance,comment=NULL,changed_at=CURRENT_TIMESTAMP
      WHERE positions.stance<>'supports'`,...args),
    put(db,`INSERT INTO position_history(request_id,association_id,account_id,stance)
      SELECT ?,?,?,'supports' WHERE changes()=1`,b.request,b.association,account),
    put(db,`INSERT INTO audit(actor,action,target) SELECT ?,'association_support',? WHERE changes()=1`,account,b.request)
  ]);
  return json({ok:true});
}
async function workspace(env:Env,req:Request,path:string,q:URLSearchParams,input:Input,actor:NonNullable<Actor>,account:string) {
  const db=env.DB;
  if(req.method==='GET') {
    if(path==='/api/workspace/kpis') return json(await kpis(env,q,actor));
    const contactPath=path.match(/^\/api\/workspace\/case\/([a-f0-9-]{36})\/contact$/);
    if(contactPath) {
      const access=actor.role==='association'
        ? `(${sharedWhere('case',actor.role)} OR (${caseAssociationWhere(true)}))`
        : sharedWhere('case',actor.role);
      const record=lookup(await one(db,`SELECT p.contact,
        ${granted('case','r.id',"'contact_phone'")} share_phone,
        ${granted('case','r.id',"'contact_identity'")} share_identity
        FROM requests r JOIN schools e ON e.id=r.school_id JOIN parents p ON p.id=r.parent_id AND p.active=1
        WHERE r.id=? AND ${access}
          AND (${granted('case','r.id',"'contact_phone'")} OR ${granted('case','r.id',"'contact_identity'")})
          AND EXISTS(SELECT 1 FROM versions v WHERE v.record_id=r.id AND v.kind='case' AND v.audience='shared'
            AND v.validated_at IS NOT NULL AND v.withdrawn_at IS NULL AND ${originalShare('v')})`,
        contactPath[1],account,now(),...(actor.role==='association'?[account,now()]:[])));
      const contact=record.contact?await unseal(env.CONTACT_KEY,record.contact):null;
      must(contact,'Coordonnées indisponibles.',404);
      return json({
        ...(record.share_phone&&typeof contact.phone==='string'&&/^\+[1-9]\d{6,14}$/.test(contact.phone)?{phone:contact.phone}:{}),
        ...(record.share_identity?{first:contact.first??'',last:contact.last??''}:{})
      });
    }
    const internalPath=path.match(/^\/api\/workspace\/case\/([a-f0-9-]{36})\/progress$/);
    if(internalPath) {
      const record=lookup(await one(db,`SELECT r.id,r.followup FROM requests r JOIN schools e ON e.id=r.school_id
        WHERE r.id=? AND ${sharedWhere('case',actor.role)}
          AND EXISTS(SELECT 1 FROM versions v WHERE v.record_id=r.id AND v.kind='case' AND v.audience='shared'
            AND v.validated_at IS NOT NULL AND v.withdrawn_at IS NULL AND ${originalShare('v')})`,internalPath[1],account,now()));
      const actions=await all(db,`SELECT id,type,organization,date,state,deadline,source,body
        FROM actions WHERE request_id=? AND validated_at IS NOT NULL ORDER BY date DESC,rowid DESC`,record.id);
      return json({followup:record.followup,actions});
    }
    if(path==='/api/workspace') {
      const results:Record<string,Row[]>={};
      for(const kind of kinds) results[kind]=await all(db,`SELECT r.id,r.school_id,v.title,v.body,v.details,e.name school,e.country,e.city,v.validated_at
          ${kind==='case'?`,(${granted('case','r.id',"'contact_phone'")} OR ${granted('case','r.id',"'contact_identity'")}) can_view_phone`:''}
        FROM ${tableFor(kind)} r JOIN schools e ON e.id=r.school_id JOIN versions v ON v.id=(
          SELECT x.id FROM versions x WHERE x.kind='${kind}' AND x.record_id=r.id AND x.audience='shared' AND x.validated_at IS NOT NULL AND x.withdrawn_at IS NULL ${kind==='case'?`AND ${originalShare('x')}`:''} ORDER BY x.rowid DESC LIMIT 1
        ) WHERE ${sharedWhere(kind,actor.role)} ${kind==='outreach'?' AND v.revision=r.revision':''} ORDER BY v.validated_at DESC LIMIT 150`,account,now());
      if(actor.role==='association') {
        results.reviewCases=await all(db,`SELECT r.id,r.school_id,v.title,v.body,v.details,e.name school,e.country,
          (${granted('case','r.id',"'contact_phone'")} OR ${granted('case','r.id',"'contact_identity'")}) can_view_phone
          FROM requests r JOIN schools e ON e.id=r.school_id JOIN versions v ON v.id=(
            SELECT x.id FROM versions x WHERE x.kind='case' AND x.record_id=r.id AND x.audience='shared'
            AND x.validated_at IS NOT NULL AND x.withdrawn_at IS NULL AND ${originalShare('x')} ORDER BY x.rowid DESC LIMIT 1
          ) WHERE ${caseAssociationWhere(true)} ORDER BY r.created_at DESC LIMIT 100`,account,now());
        results.countryMandates=await all(db,`SELECT m.association_id,m.country,p.name association FROM association_country_mandates m
          JOIN parent_associations p ON p.id=m.association_id AND p.active=1
          WHERE m.account_id=? AND m.active=1 AND (m.expires IS NULL OR m.expires>?)`,account,now());
        results.publicationCandidates=await all(db,associationPublicationCandidates()+' ORDER BY v.rowid DESC LIMIT 100',account,now());
        results.mandates=await all(db,`SELECT m.association_id,m.school_id,p.name association,e.name school FROM mandates m JOIN association_schools a ON a.association_id=m.association_id AND a.school_id=m.school_id JOIN parent_associations p ON p.id=m.association_id JOIN schools e ON e.id=m.school_id WHERE m.account_id=? AND m.active=1 AND a.active=1 AND p.active=1 AND (m.expires IS NULL OR m.expires>?)`,account,now());
        results.public=[];
        results.positions=await all(db,`SELECT p.request_id,p.association_id,p.stance,p.comment,p.changed_at FROM positions p JOIN requests r ON r.id=p.request_id
          JOIN accounts a ON a.id=? AND a.active=1 JOIN mandates m ON m.account_id=a.id AND m.association_id=p.association_id AND m.school_id=r.school_id
          WHERE m.active=1 AND (m.expires IS NULL OR m.expires>?) AND ${publicWhere('case')}`,account,now());
        results.actions=await all(db,`SELECT x.id,x.request_id,x.type,x.organization,x.date,x.deadline,x.state,x.validated_at FROM actions x
          WHERE x.account_id=? AND EXISTS(SELECT 1 FROM requests r JOIN schools e ON e.id=r.school_id WHERE r.id=x.request_id
            AND ((${publicWhere('case')} AND EXISTS(SELECT 1 FROM mandates m JOIN association_schools a ON a.association_id=m.association_id AND a.school_id=m.school_id
              JOIN parent_associations p ON p.id=m.association_id WHERE m.account_id=x.account_id AND m.school_id=r.school_id AND m.active=1 AND a.active=1 AND p.active=1 AND (m.expires IS NULL OR m.expires>?)))
              OR (${sharedWhere('case','association')}))) ORDER BY x.date DESC LIMIT 100`,account,now(),account,now());
        for(const school of new Set(results.mandates.map(m=>m.school_id))) results.public.push(...await all(db,caseQuery()+' AND r.school_id=? ORDER BY updated_at DESC LIMIT 40',school));
        for(const item of results.public) item.positions=await casePositions(db,item.id,item.school_id);
      }
      return json(results);
    }
  }
  if(req.method==='POST') {
    must(actor.role==='association');
    if(path==='/api/workspace/review') {
      const b=await input(z.object({request:uuid,association:uuid,method:z.enum(verificationMethods),result:z.enum(['confirmed','incomplete','unconfirmed'])}));
      const reference=id();
      const saved=await run(db,`INSERT INTO association_case_reviews(id,request_id,account_id,association_id,method,result)
        SELECT ?,r.id,?,?,?,? FROM requests r JOIN schools e ON e.id=r.school_id
        WHERE r.id=? AND ${caseAssociationWhere(true,true)}
          AND EXISTS(SELECT 1 FROM versions v WHERE v.record_id=r.id AND v.kind='case' AND v.audience='shared'
            AND v.validated_at IS NOT NULL AND v.withdrawn_at IS NULL AND ${originalShare('v')})`,reference,account,b.association,b.method,b.result,b.request,account,now(),b.association);
      must(saved.meta.changes===1,'Vérification inaccessible dans votre périmètre.',404);
      return json({ok:true,reference});
    }
    if(path==='/api/workspace/publish') return publishAsAssociation(db,input,account);
    if(path==='/api/workspace/support') return supportAsAssociation(db,input,account);
    if(['/api/workspace/position','/api/workspace/action','/api/workspace/response'].includes(path)) {
      const b=await input(path.endsWith('/position')
        ? z.object({request:uuid,association:uuid,stance:z.enum(['supports','neutral']),comment:optional(1500)})
        : path.endsWith('/response')
          ? actionSchema.omit({type:true,state:true,deadline:true}).extend({association:uuid}).transform(response=>({...response,type:'Réponse de l’administration',state:'Reçue'}))
          : actionSchema.extend({association:uuid}));
      const publicCase=await one(db,caseQuery()+' AND r.id=?',b.request);
      const access=publicCase??(!('stance' in b)?await one(db,`SELECT r.school_id FROM requests r JOIN schools e ON e.id=r.school_id
        WHERE r.id=? AND ${sharedWhere('case','association')} AND (${granted('case','r.id','?')} OR ${granted('case','r.id',"'associations_all'")})
        AND EXISTS(SELECT 1 FROM versions x WHERE x.kind='case' AND x.record_id=r.id AND x.audience='shared' AND x.validated_at IS NOT NULL AND x.withdrawn_at IS NULL AND ${originalShare('x')})`,
        b.request,account,now(),'association:'+b.association):null);
      const r=lookup(access);
      const active=await one(db,`SELECT m.account_id FROM mandates m JOIN association_schools a ON a.association_id=m.association_id AND a.school_id=m.school_id JOIN parent_associations p ON p.id=m.association_id WHERE m.account_id=? AND m.association_id=? AND m.school_id=? AND m.active=1 AND a.active=1 AND p.active=1 AND (m.expires IS NULL OR m.expires>?)`,account,b.association,r.school_id,now());
      must(active);
      if('stance' in b) await db.batch([
        put(db,`INSERT INTO position_proposals(id,request_id,association_id,account_id,stance,comment) VALUES(?,?,?,?,?,?)`,id(),b.request,b.association,account,b.stance,b.comment),
        audit(db,account,'position_proposed',b.request)
      ]);
      else {
        if(path.endsWith('/response')) checkPublicationText({...b,title:b.organization});
        await addAction(db,account,b,false);
      }
      return json({ok:true});
    }
  }
  throw new Failure(404,'Route professionnelle inconnue.');
}
async function addAction(db:D1Database,account:string,b:z.output<typeof actionSchema>,publish:boolean) {
  validDates('1900-01-01',b.date);
  const reference=id();
  await db.batch([
    put(db,`INSERT INTO actions(id,request_id,account_id,type,organization,date,deadline,state,source,body,validated_at) VALUES(?,?,?,?,?,?,?,?,?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP END)`,reference,b.request,account,b.type,b.organization,b.date,b.deadline??null,b.state,b.source??null,b.body,+publish),
    audit(db,account,'action_recorded',reference)
  ]);
}
const schoolSchema=z.object({id:uuid.optional(),source_key:optional(500),uai:optional(30),name:clean(250),country:clean(100),city:clean(100),campus:optional(150),status:z.enum(statuses),accreditation:optional(120),levels:optional(400),aliases:optional(400),grouping_name:optional(220),website:z.union([url,z.literal('')]).optional().default(''),school_year:optional(20),source:url,accreditation_note:optional(1200),status_source:z.union([url,z.literal('')]).optional().default(''),active:z.boolean().default(true)});
const financeSchema=z.object({id:clean(80),section:z.enum(['A','B','C']),label:clean(250),amount:z.number(),unit:clean(30),year:z.number().int().min(1900).max(2200),scope:clean(500),basis:clean(120),execution:clean(120),organization:clean(150),source:url,locator:clean(150),methodology:clean(2000),published:z.boolean().default(false)});
async function admin(env:Env,req:Request,path:string,input:Input,account:string) {
  const db=env.DB;
  if(req.method==='GET'&&path==='/api/admin/dashboard') {
    const data:Record<string,unknown>={settings:await settings(db)};
    for(const [key,query] of Object.entries({
      cases:'SELECT r.*,e.name school FROM requests r JOIN schools e ON e.id=r.school_id ORDER BY r.created_at DESC LIMIT 100',
      outreach:'SELECT * FROM outreach ORDER BY updated_at DESC LIMIT 100',
      parents:'SELECT id,contact,verified_at,active FROM parents ORDER BY created_at DESC LIMIT 100',
      support_queue:'SELECT * FROM support_queue ORDER BY created_at DESC LIMIT 100',
      deliveries:"SELECT o.id,o.state,o.created_at,(SELECT e.state FROM whatsapp_events e WHERE e.provider_hash=o.provider_hash ORDER BY CASE e.state WHEN 'read' THEN 5 WHEN 'delivered' THEN 4 WHEN 'failed' THEN 3 WHEN 'sent' THEN 2 ELSE 1 END DESC LIMIT 1) delivery FROM whatsapp_outbound o ORDER BY o.created_at DESC LIMIT 100",
      accounts:'SELECT id,username,role,active,temporary FROM accounts ORDER BY username LIMIT 200',
      associations:'SELECT * FROM parent_associations ORDER BY name LIMIT 200',
      mandates:'SELECT * FROM mandates LIMIT 200', country_mandates:'SELECT * FROM association_country_mandates LIMIT 200', observers:'SELECT * FROM observers LIMIT 200',
      scopes:'SELECT * FROM observer_scopes LIMIT 200', links:'SELECT l.*,a.name association,e.name school,e.city,e.country,e.campus FROM association_schools l JOIN parent_associations a ON a.id=l.association_id JOIN schools e ON e.id=l.school_id ORDER BY e.country,e.city,e.name,a.name LIMIT 200',
      versions:'SELECT * FROM versions ORDER BY rowid DESC LIMIT 100',
      actions:'SELECT * FROM actions ORDER BY date DESC LIMIT 100',
      positions:'SELECT * FROM position_proposals ORDER BY created_at DESC LIMIT 100',
      corrections:'SELECT * FROM corrections ORDER BY created_at DESC LIMIT 100',
      history:'SELECT * FROM consent_history ORDER BY id DESC LIMIT 100',
      verification:'SELECT * FROM verification_log ORDER BY id DESC LIMIT 100',
      audit:'SELECT * FROM audit ORDER BY id DESC LIMIT 100',
      finance:'SELECT * FROM finance ORDER BY section,year DESC',
      stats_history:'SELECT * FROM stats_validation_history ORDER BY id DESC LIMIT 100',
      imports:'SELECT * FROM imports ORDER BY created_at DESC LIMIT 30'
    })) {
      const rows=await all(db,query);
      for(const row of rows) {
        if(key==='parents') row.contact=row.contact?await unseal(env.CONTACT_KEY,row.contact):null;
        if(key==='corrections') row.body=row.body?await unseal(env.CONTACT_KEY,row.body):null;
        if(key==='outreach') {
          row.parties=row.parties?await unseal(env.CONTACT_KEY,row.parties):null;
          row.events=await all(db,`SELECT x.*,(SELECT rating FROM ratings t WHERE t.event_id=x.id ORDER BY rowid DESC LIMIT 1) rating FROM events x WHERE x.outreach_id=? ORDER BY x.date DESC,x.rowid DESC`,row.id);
          row.event_revisions=await all(db,'SELECT h.* FROM event_revisions h JOIN events e ON e.id=h.event_id WHERE e.outreach_id=? ORDER BY h.id DESC',row.id);
        }
        if(key==='cases') {
          await privateStudentDetails(env,row);
          row.complements=await all(db,'SELECT body,created_at FROM complements WHERE request_id=?',row.id);
        }
      }
      data[key]=rows;
    }
    return json(data);
  }
  const casePath=path.match(/^\/api\/admin\/case\/([a-f0-9-]{36})$/);
  if(req.method==='GET'&&casePath) {
    const id=casePath[1];
    lookup(await one(db,'SELECT id FROM requests WHERE id=?',id));
    const [versions,actions,consents,profile,reviews]=await Promise.all([
      all(db,"SELECT id,title,body,details,audience,approved_at,validated_at FROM versions WHERE kind='case' AND record_id=? AND withdrawn_at IS NULL AND (audience='public' OR approved_at IS NOT NULL) ORDER BY rowid DESC",id),
      all(db,'SELECT id,type,organization,date,deadline,state,source,body,validated_at FROM actions WHERE request_id=? ORDER BY date DESC,rowid DESC',id),
      all(db,"SELECT audience FROM consents WHERE kind='case' AND record_id=? AND granted=1",id),
      one(db,'SELECT p.contact FROM requests r JOIN parents p ON p.id=r.parent_id WHERE r.id=?',id),
      all(db,`SELECT v.id,v.method,v.result,v.created_at,p.name association FROM association_case_reviews v
        JOIN parent_associations p ON p.id=v.association_id WHERE v.request_id=? ORDER BY v.created_at DESC`,id)
    ]);
    const contact=profile?.contact?await unseal(env.CONTACT_KEY,profile.contact):null;
    return json({versions,actions,consents,contact,reviews});
  }
  if(req.method!=='POST') throw new Failure(404,'Route administrative inconnue.');
  const command=path.slice('/api/admin/'.length);
  const result=(extra:Row={})=>json({ok:true,...extra});
  const commit=async(target:string,...writes:D1PreparedStatement[])=>db.batch([...writes,audit(db,account,command,target)]);
  if(command==='delete-case') {
    const b=await input(z.object({id:uuid,confirmation:z.literal('EFFACER')}));
    return deleteComplaint(db,b.id,account,false);
  }
  if(command==='settings') {
    const b=await input(z.object({key:z.enum(['publisher','association_label','wait_days','minimum_cohort','parent_session_hours','parent_link_minutes','retention_days','outreach_natures']),value:optional(2000)}));
    if(b.key==='outreach_natures'&&b.value) {
      let raw:unknown;
      try { raw=JSON.parse(b.value); } catch { throw new Failure(422,'Saisissez un objet JSON de codes et libellés.'); }
      const values=outreachNatures.parse(raw);
      must(!Object.hasOwn(values,'meeting')&&!Object.hasOwn(values,'request')&&Object.keys(values).length<=20,'Conservez les natures de base et ajoutez au maximum 20 natures.',422);
    }
    await commit(b.key,put(db,'INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',b.key,b.value));
  } else if(command==='import-preview'||command==='import-apply') {
    const b=await input(z.object({rows:z.array(schoolSchema).min(1).max(60),confirmation:z.string().optional()}));
    const keys=new Set<string>(), writes:D1PreparedStatement[]=[];
    const preview=[];
    const fields=['uai','name','country','city','campus','status','accreditation','levels','accreditation_note','status_source','aliases','grouping_name','website','school_year','source'] as const;
    for(const row of b.rows) {
      must(row.source_key && !keys.has(row.source_key) && !row.id,'Utilisez une clé source distincte par implantation.',422);
      must(row.status==='unknown'||row.status_source,'Indiquez la source du statut de gestion.',422);
      must(!/^institut r[ée]gional de formation/i.test(row.name),'Excluez les instituts de formation de cet annuaire.',422);
      keys.add(row.source_key);
      const current=await one(db,'SELECT * FROM schools WHERE source_key=?',row.source_key);
      const sameSite=await one(db,'SELECT source_key FROM schools WHERE name=? COLLATE NOCASE AND country=? COLLATE NOCASE AND city=? COLLATE NOCASE AND campus=? COLLATE NOCASE AND (source_key IS NULL OR source_key<>?) LIMIT 1',row.name,row.country,row.city,row.campus,row.source_key);
      const changed=current && (Boolean(current.active)!==row.active||fields.some(f=>(current[f]??'')!==row[f]));
      const change=sameSite?'conflict':!current?'new':current.locked?'locked':changed?'changed':'same';
      preview.push({key:row.source_key,name:row.name,country:row.country,city:row.city,change});
      if(change==='new'||change==='changed') writes.push(put(db,`INSERT INTO schools(id,source_key,${fields.join(',')},active,imported_at)
        VALUES(?,?,${fields.map(()=>'?').join(',')},?,CURRENT_TIMESTAMP) ON CONFLICT(source_key) DO UPDATE SET
        ${fields.map(f=>f+'=excluded.'+f).join(',')},active=excluded.active,imported_at=CURRENT_TIMESTAMP WHERE schools.locked=0`,
        id(),row.source_key,...fields.map(f=>row[f]),+row.active));
    }
    const confirmation=await digest(JSON.stringify([b.rows,preview]));
    const report={rows:preview.length,countries:new Set(b.rows.map(r=>r.country)).size,changes:writes.length,conflicts:preview.filter(r=>r.change==='conflict').length};
    if(command==='import-preview') return result({preview,confirmation,report});
    must(confirmation===b.confirmation&&!report.conflicts,'Le contenu ou l’annuaire a changé. Relancez la prévisualisation.',409);
    await commit(confirmation,...writes,put(db,'INSERT OR IGNORE INTO imports(id,source,report) VALUES(?,?,?)',confirmation,'CSV administratif',JSON.stringify(report)));
    return result({report});
  } else if(command==='school') {
    const b=await input(schoolSchema);
    must(b.status==='unknown'||b.status_source,'Indiquez la source du statut de gestion.',422);
    const reference=b.id??id();
    await commit(reference,put(db,`INSERT INTO schools(id,source_key,uai,name,country,city,campus,status,accreditation,levels,aliases,grouping_name,website,school_year,source,accreditation_note,status_source,active,locked,verified_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET uai=excluded.uai,name=excluded.name,country=excluded.country,city=excluded.city,campus=excluded.campus,status=excluded.status,accreditation=excluded.accreditation,levels=excluded.levels,aliases=excluded.aliases,grouping_name=excluded.grouping_name,website=excluded.website,school_year=excluded.school_year,source=excluded.source,accreditation_note=excluded.accreditation_note,status_source=excluded.status_source,active=excluded.active,locked=1,verified_at=CURRENT_TIMESTAMP`,
     reference,b.source_key||null,b.uai,b.name,b.country,b.city,b.campus,b.status,b.accreditation,b.levels,b.aliases,b.grouping_name,b.website,b.school_year,b.source,b.accreditation_note,b.status_source,+b.active));
    return result({reference});
  } else if(command==='association') {
    const b=await input(z.object({id:uuid.optional(),name:clean(200),active:z.boolean().default(true)}));
    const reference=b.id??id();
    await commit(reference,put(db,'INSERT INTO parent_associations(id,name,active) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,active=excluded.active',reference,b.name,+b.active));
    return result({reference});
  } else if(command==='association-school') {
    const b=await input(z.object({association:uuid,school:uuid,active:z.boolean()}));
    await commit(b.association,put(db,'INSERT INTO association_schools(association_id,school_id,active) VALUES(?,?,?) ON CONFLICT(association_id,school_id) DO UPDATE SET active=excluded.active',b.association,b.school,+b.active));
  } else if(command==='account') {
    const scopeId=z.union([uuid,z.literal('')]).optional();
    const b=await input(z.object({username:clean(80),role:z.enum(['observer','association']),association:scopeId,school:scopeId,country:optional(100)}));
    must((!!b.association===!!(b.school||b.country))&&(!b.association||b.role==='association'),
      'Pour attribuer un mandat, choisissez un compte APE, une association et un périmètre.',422);
    if(b.association) {
      lookup(await one(db,'SELECT id FROM parent_associations WHERE id=? AND active=1',b.association));
      if(b.school) lookup(await one(db,`SELECT a.school_id FROM association_schools a JOIN schools e ON e.id=a.school_id
        WHERE a.association_id=? AND a.school_id=? AND a.active=1 AND e.active=1`,b.association,b.school));
      if(b.country) lookup(await one(db,'SELECT id FROM schools WHERE country=? AND active=1 LIMIT 1',b.country));
    }
    const reference=id(), secret=token();
    await commit(reference,
      put(db,'INSERT INTO accounts(id,username,password,role) VALUES(?,?,?,?)',reference,b.username.toLowerCase(),await password(secret),b.role),
      ...(b.school?[put(db,'INSERT INTO mandates(account_id,association_id,school_id) VALUES(?,?,?)',reference,b.association,b.school)]:[]),
      ...(b.country?[put(db,'INSERT INTO association_country_mandates(account_id,association_id,country) VALUES(?,?,?)',reference,b.association,b.country)]:[]));
    return result({reference,temporaryPassword:secret});
  } else if(command==='account-access') {
    const b=await input(z.object({id:uuid,active:z.boolean(),reset:z.boolean().default(false)}));
    must(b.id!==account,'Utilisez les réglages de votre session.',422);
    const a=lookup(await one(db,"SELECT id FROM accounts WHERE id=? AND role<>'admin'",b.id));
    const secret=b.reset?token():null;
    await commit(a.id,put(db,'UPDATE accounts SET active=?,password=COALESCE(?,password),temporary=CASE WHEN ? THEN 1 ELSE temporary END WHERE id=?',+b.active,secret?await password(secret):null,+b.reset,a.id),put(db,'DELETE FROM sessions WHERE account_id=?',a.id));
    return result(secret?{temporaryPassword:secret}:{});
  } else if(command==='mandate') {
    const b=await input(z.object({account:uuid,association:uuid,school:uuid,expires:date.nullish(),active:z.boolean()}));
    lookup(await one(db,"SELECT id FROM accounts WHERE id=? AND role='association'",b.account));
    await commit(b.account,put(db,`INSERT INTO mandates(account_id,association_id,school_id,expires,active) VALUES(?,?,?,?,?) ON CONFLICT(account_id,association_id,school_id) DO UPDATE SET expires=excluded.expires,active=excluded.active`,b.account,b.association,b.school,b.expires?Date.parse(b.expires)/1000:null,+b.active));
  } else if(command==='country-mandate') {
    const b=await input(z.object({account:uuid,association:uuid,country:clean(100),expires:date.nullish(),active:z.boolean()}));
    lookup(await one(db,"SELECT id FROM accounts WHERE id=? AND role='association'",b.account));
    lookup(await one(db,'SELECT id FROM parent_associations WHERE id=?',b.association));
    lookup(await one(db,'SELECT id FROM schools WHERE country=? AND active=1 LIMIT 1',b.country));
    await commit(b.account,put(db,`INSERT INTO association_country_mandates(account_id,association_id,country,expires,active)
      VALUES(?,?,?,?,?) ON CONFLICT(account_id,association_id,country) DO UPDATE SET expires=excluded.expires,active=excluded.active`,
      b.account,b.association,b.country,b.expires?Date.parse(b.expires)/1000:null,+b.active));
  } else if(command==='observer') {
    const b=await input(z.object({account:uuid,category:z.enum(categories),identity:clean(200),organization:clean(200),function:clean(200),method:clean(500),verified:z.boolean(),active:z.boolean(),expires:date.nullish(),scopes:z.array(z.object({kind:z.enum(['country','school','case','outreach']),value:clean(120)})).max(50)}));
    lookup(await one(db,"SELECT id FROM accounts WHERE id=? AND role='observer'",b.account));
    await commit(b.account,
      put(db,`INSERT INTO observers(account_id,category,identity,organization,function,method,result,verified_by,expires,active) VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(account_id) DO UPDATE SET category=excluded.category,identity=excluded.identity,organization=excluded.organization,function=excluded.function,method=excluded.method,result=excluded.result,verified_by=excluded.verified_by,verified_at=CURRENT_TIMESTAMP,expires=excluded.expires,active=excluded.active`,b.account,b.category,b.identity,b.organization,b.function,b.method,b.verified?'verified':'refused',account,b.expires?Date.parse(b.expires)/1000:null,+b.active),
      put(db,'DELETE FROM observer_scopes WHERE account_id=?',b.account),
      ...b.scopes.map(s=>put(db,'INSERT OR IGNORE INTO observer_scopes(account_id,kind,value) VALUES(?,?,?)',b.account,s.kind,s.value)),
      put(db,`INSERT INTO verification_log(kind,record_id,admin_id,method,result) VALUES('observer',?,?,?,?)`,b.account,account,b.method,b.verified?'verified':'refused'));
  } else if(command==='verify') {
    const b=await input(z.object({kind:z.enum(['case','outreach','support']),id:uuid,state:z.enum(review),contact:z.boolean().default(false),parent:z.boolean().default(false),admissible:z.boolean().default(false),method:clean(800),notes:optional(1500),confirmedExisting:uuid.optional()}));
    if(b.kind==='case') must(verificationMethods.some(method=>method===b.method),'Choisissez une méthode de vérification proposée.',422);
    const table=b.kind==='support'?'support_queue':tableFor(b.kind);
    const r=lookup(await one(db,`SELECT * FROM ${table} WHERE id=?`,b.id));
    must(b.kind!=='support'||r.state!=='withdrawn','Ce soutien a été retiré.',409);
    const p=lookup(await one(db,'SELECT * FROM parents WHERE id=? AND active=1',r.parent_id));
    const verified=b.state==='verified';
    if(verified&&b.kind!=='outreach') must(b.contact&&b.parent&&b.admissible,'Confirmez séparément les trois contrôles.',422);
    if(verified&&b.kind==='outreach') must(p.verified_at,'Parent non vérifié.',422);
    const known=verified&&b.kind!=='outreach'?await one(db,'SELECT id FROM parents WHERE phone_index=? AND verified_at IS NOT NULL AND active=1 AND id<>?',p.phone_index,p.id):null;
    if(known) must(b.confirmedExisting===known.id,'Numéro déjà vérifié. Confirmez le rapprochement avec la fiche parent après vérification privée.',409);
    const parent=known?.id??p.id;
    const writes=[put(db,'INSERT INTO verification_log(kind,record_id,admin_id,method,result,notes) VALUES(?,?,?,?,?,?)',b.kind,b.id,account,b.method,b.state,b.notes)];
    if(verified&&b.kind!=='outreach') {
      writes.push(put(db,'UPDATE parents SET verified_at=COALESCE(verified_at,CURRENT_TIMESTAMP) WHERE id=?',parent));
      writes.push(put(db,'INSERT OR IGNORE INTO parent_schools(parent_id,school_id) VALUES(?,?)',parent,r.school_id));
    }
    if(b.kind==='case') writes.push(put(db,'UPDATE requests SET parent_id=?,verification=?,contact_confirmed=?,parent_verified=?,admissible=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',parent,b.state,+b.contact,+b.parent,+b.admissible,b.id));
    if(b.kind==='outreach') writes.push(put(db,'UPDATE outreach SET verification=? WHERE id=?',b.state,b.id));
    if(b.kind==='support') {
      writes.push(put(db,'UPDATE support_queue SET state=?,parent_id=? WHERE id=?',b.state,parent,b.id));
      if(verified) {
        const c=r.abbreviated?await unseal(env.CONTACT_KEY,p.contact):null;
        writes.push(put(db,'INSERT OR IGNORE INTO supports(request_id,parent_id,abbreviated) VALUES(?,?,?)',r.request_id,parent,c?.first&&c?.last?c.first+' '+[...c.last][0]+'.':null));
      }
    }
    await commit(b.id,...writes);
    return result({parent});
  } else if(command==='parent-access') {
    const b=await input(z.object({id:uuid,action:z.enum(['issue','revoke','suspend'])}));
    lookup(await one(db,'SELECT id FROM parents WHERE id=? AND verified_at IS NOT NULL AND active=1',b.id));
    if(b.action==='issue') {
      const s=await settings(db), clear=token();
      const minutes=int(s.parent_link_minutes,30,5,60);
      await commit(b.id,put(db,'INSERT INTO parent_links(hash,parent_id,expires) VALUES(?,?,?)',await digest(clear),b.id,now()+minutes*60));
      return result({link:env.PUBLIC_ORIGIN+'/acces#'+clear,minutes});
    }
    await commit(b.id,put(db,'UPDATE parent_links SET revoked=1 WHERE parent_id=?',b.id),put(db,'DELETE FROM sessions WHERE parent_id=?',b.id),
      ...(b.action==='suspend'?[put(db,'UPDATE parents SET active=0 WHERE id=?',b.id)]:[]));
  } else if(command==='erase-parent') {
    const b=await input(z.object({id:uuid,confirmation:z.literal('EFFACER')}));
    lookup(await one(db,'SELECT id FROM parents WHERE id=?',b.id));
    const filter=`((kind='case' AND record_id IN (SELECT id FROM requests WHERE parent_id=?)) OR (kind='outreach' AND record_id IN (SELECT id FROM outreach WHERE parent_id=?)))`;
    await commit(b.id,
      put(db,"UPDATE parents SET active=0,contact='',phone_index='',verified_at=NULL WHERE id=?",b.id),
      put(db,'DELETE FROM sessions WHERE parent_id=?',b.id),
      put(db,'DELETE FROM parent_links WHERE parent_id=?',b.id),
      put(db,'DELETE FROM parent_schools WHERE parent_id=?',b.id),
      put(db,'UPDATE supports SET active=0,abbreviated=NULL WHERE parent_id=?',b.id),
      put(db,"UPDATE support_queue SET abbreviated=0,state='refused' WHERE parent_id=?",b.id),
      put(db,"UPDATE requests SET title='Dossier effacé',original='',desired='',relationship='',student_details=NULL,publication='withdrawn',verification='refused' WHERE parent_id=?",b.id),
      put(db,"UPDATE outreach SET subject='Démarche effacée',summary='',parties='',publication='withdrawn',verification='refused',stats_revision=NULL WHERE parent_id=?",b.id),
      put(db,"UPDATE versions SET title='Version effacée',body='',details='',snapshot=NULL,public_first_name=NULL,withdrawn_at=CURRENT_TIMESTAMP WHERE "+filter,b.id,b.id),
      put(db,"UPDATE consents SET granted=0,changed_at=CURRENT_TIMESTAMP WHERE "+filter,b.id,b.id),
      put(db,"UPDATE verification_log SET notes=NULL,method='Effacement' WHERE "+filter,b.id,b.id),
      put(db,'DELETE FROM complements WHERE request_id IN (SELECT id FROM requests WHERE parent_id=?)',b.id),
      put(db,'UPDATE ratings SET comment=NULL WHERE event_id IN (SELECT e.id FROM events e JOIN outreach r ON r.id=e.outreach_id WHERE r.parent_id=?)',b.id),
      put(db,'UPDATE events SET service=NULL,summary=NULL WHERE outreach_id IN (SELECT id FROM outreach WHERE parent_id=?)',b.id),
      put(db,'UPDATE event_revisions SET service=NULL,summary=NULL WHERE event_id IN (SELECT e.id FROM events e JOIN outreach r ON r.id=e.outreach_id WHERE r.parent_id=?)',b.id),
      put(db,"UPDATE actions SET body='',source=NULL,organization='',validated_at=NULL WHERE request_id IN (SELECT id FROM requests WHERE parent_id=?)",b.id),
      put(db,"UPDATE corrections SET body='',state='closed' WHERE parent_id=?",b.id),
      put(db,'DELETE FROM whatsapp_opt_in WHERE parent_id=?',b.id));
  } else if(command==='version') {
    const b=await input(z.object({kind:z.enum(kinds),id:uuid,audience:z.enum(['public','shared']),title:clean(180),body:text,details:optional(2500),recipient:optional(180)}));
    const r=lookup(await one(db,`SELECT * FROM ${tableFor(b.kind)} WHERE id=?`,b.id));
    must(b.kind!=='case'||b.audience!=='shared','Le partage reprend le texte autorisé par l’auteur.',422);
    const reference=id();
    await commit(reference,
      put(db,`INSERT INTO versions(id,kind,record_id,audience,title,body,details,revision,author,snapshot) VALUES(?,?,?,?,?,?,?,?,?,?)`,reference,b.kind,b.id,b.audience,b.title,b.body,b.details,r.revision??null,account,b.kind==='outreach'&&b.audience==='public'?await publicationSnapshot(db,r,b.recipient):null),
      ...(b.audience==='public'?[put(db,`UPDATE ${tableFor(b.kind)} SET publication='moderation' WHERE id=? AND publication='proposed'`,b.id)]:[]));
    return result({reference});
  } else if(command==='publish') {
    const b=await input(z.object({id:uuid}));
    const v=lookup(await one(db,'SELECT * FROM versions WHERE id=? AND withdrawn_at IS NULL AND validated_at IS NULL',b.id));
    must(kinds.includes(v.kind));
    checkPublicationText(v);
    const table=tableFor(v.kind);
    const r=lookup(await one(db,`SELECT current.* FROM ${table} current WHERE id=? AND (verification='verified'
      ${v.kind==='case'&&v.audience==='shared'?`OR (verification IN ('pending','incomplete') AND ${granted('case','current.id',"'ape_review'")})`:''})`,v.record_id));
    must(v.kind!=='outreach'||v.revision===r.revision,'Préparez une version à partir de la dernière actualisation.',409);
    if(v.kind==='case'&&v.audience==='shared') {
      must(v.approved_at&&v.title===r.title&&v.body===r.original&&v.details===r.desired&&
        await one(db,"SELECT 1 FROM consents WHERE kind='case' AND record_id=? AND audience='share_original' AND granted=1",r.id),
        'Le parent doit autoriser le partage de son texte original.',409);
    }

    if(v.audience==='public') {
      const [updated]=await commit(v.id,
        put(db,`UPDATE versions SET validated_at=CURRENT_TIMESTAMP WHERE id=? AND approved_at IS NOT NULL AND validated_at IS NULL AND withdrawn_at IS NULL AND EXISTS(SELECT 1 FROM ${table} current WHERE current.id=versions.record_id AND current.verification='verified' ${v.kind==='outreach'?'AND current.revision=versions.revision':''}) AND ${granted(v.kind,'versions.record_id',"'public'")}`,v.id),
        put(db,`UPDATE ${table} SET publication='published' WHERE id=? AND EXISTS(SELECT 1 FROM versions WHERE id=? AND validated_at IS NOT NULL AND withdrawn_at IS NULL)`,r.id,v.id));
      must(updated.meta.changes===1,'Approbation du parent et consentement nécessaires.',409);
    } else await commit(v.id,put(db,'UPDATE versions SET validated_at=CURRENT_TIMESTAMP WHERE id=?',v.id));
  } else if(command==='withdraw'||command==='stats') {
    const b=await input(z.object({kind:z.enum(kinds),id:uuid,active:z.boolean().default(false),revision:z.number().int().nonnegative().optional()}));
    const table=tableFor(b.kind);
    lookup(await one(db,`SELECT id FROM ${table} WHERE id=?`,b.id));
    if(command==='withdraw') await commit(b.id,put(db,`UPDATE ${table} SET publication='withdrawn' WHERE id=?`,b.id),put(db,"UPDATE versions SET withdrawn_at=CURRENT_TIMESTAMP WHERE kind=? AND record_id=? AND audience='public' AND withdrawn_at IS NULL",b.kind,b.id));
    else {
      must(b.kind==='outreach');
      const eligible=`id=? AND (?=0 OR (verification='verified' AND revision=? AND ${granted('outreach','outreach.id',"'stats'")}))`;
      const args=[b.id,+b.active,b.revision??null];
      const [,change]=await commit(b.id,
        put(db,`INSERT INTO stats_validation_history(outreach_id,account_id,revision,active) SELECT id,?,revision,? FROM outreach WHERE ${eligible}`,account,+b.active,...args),
        put(db,`UPDATE outreach SET stats_revision=CASE WHEN ? THEN revision END WHERE ${eligible}`,+b.active,...args));
      must(change.meta.changes===1,'Consentement statistique et vérification nécessaires.',409);
    }
  } else if(command==='followup') {
    const b=await input(z.object({id:uuid,state:z.enum(states),organization:optional(),body:optional(2500)}));
    if(b.state==='resolved') {
      must(b.organization&&b.body,'Indiquez qui déclare la résolution et si le parent la confirme.',422);
      await addAction(db,account,{request:b.id,type:'Résolution déclarée',date:today(),organization:b.organization,state:b.state,body:b.body},true);
    }
    await commit(b.id,put(db,'UPDATE requests SET followup=?,followup_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?',b.state,b.id));
  } else if(command==='action') {
    await addAction(db,account,await input(actionSchema),true);
  } else if(command==='approve-action') {
    const b=await input(z.object({id:uuid}));
    await commit(b.id,put(db,'UPDATE actions SET validated_at=CURRENT_TIMESTAMP WHERE id=? AND validated_at IS NULL',b.id));
  } else if(command==='position') {
    const b=await input(z.object({id:uuid,accept:z.boolean()}));
    const p=lookup(await one(db,"SELECT * FROM position_proposals WHERE id=? AND state='pending'",b.id));
    if(!b.accept) await commit(b.id,put(db,"UPDATE position_proposals SET state='refused' WHERE id=? AND state='pending'",b.id));
    else await commit(b.id,
      put(db,`INSERT INTO position_history(request_id,association_id,account_id,stance,comment) SELECT request_id,association_id,account_id,stance,comment FROM position_proposals WHERE id=? AND state='pending'`,b.id),
      put(db,`INSERT INTO positions(request_id,association_id,account_id,stance,comment) SELECT request_id,association_id,account_id,stance,comment FROM position_proposals WHERE id=? AND state='pending' ON CONFLICT(request_id,association_id) DO UPDATE SET account_id=excluded.account_id,stance=excluded.stance,comment=excluded.comment,changed_at=CURRENT_TIMESTAMP`,b.id),
      put(db,"UPDATE position_proposals SET state='approved' WHERE id=? AND state='pending'",b.id));
  } else if(command==='solicit') {
    const b=await input(z.object({request:uuid,association:uuid}));
    lookup(await one(db,'SELECT r.id FROM requests r JOIN association_schools a ON a.school_id=r.school_id AND a.active=1 WHERE r.id=? AND a.association_id=?',b.request,b.association));
    await commit(b.request,put(db,`INSERT OR IGNORE INTO positions(request_id,association_id,account_id,stance) VALUES(?,?,?,'no_reply')`,b.request,b.association,account));
  } else if(command==='correction') {
    const b=await input(z.object({id:uuid,state:z.enum(['pending','accepted','refused','closed'])}));
    await commit(b.id,put(db,'UPDATE corrections SET state=? WHERE id=?',b.state,b.id));
  } else if(command==='whatsapp-opt-in') {
    const b=await input(z.object({id:uuid,active:z.boolean(),method:clean(400)}));
    await commit(b.id,put(db,`INSERT INTO whatsapp_opt_in(parent_id,recorded_by,active,method) VALUES(?,?,?,?) ON CONFLICT(parent_id) DO UPDATE SET recorded_by=excluded.recorded_by,active=excluded.active,method=excluded.method,recorded_at=CURRENT_TIMESTAMP`,b.id,account,+b.active,b.method));
  } else if(command==='whatsapp-template') {
    const b=await input(z.object({key:uuid,id:uuid}));
    must(env.META_ACCESS_TOKEN&&/^\d+$/.test(env.META_PHONE_ID??'')&&/^v\d+\.\d+$/.test(env.META_GRAPH_VERSION??'')&&/^[a-z0-9_]+$/.test(env.META_TEMPLATE??''),'Intégration officielle à configurer.',503);
    const p=lookup(await one(db,'SELECT p.contact FROM parents p JOIN whatsapp_opt_in o ON o.parent_id=p.id WHERE p.id=? AND p.active=1 AND o.active=1',b.id));
    const c=await unseal(env.CONTACT_KEY,p.contact);
    const reservation=await run(db,`INSERT OR IGNORE INTO whatsapp_outbound(id,parent_id,state) VALUES(?,?,'pending')`,b.key,b.id);
    if(!reservation.meta.changes) throw new Failure(409,'Cette demande figure déjà dans le suivi des envois.');
    let state='unconfirmed', provider:string|null=null;
    try {
      const reply=await fetch('https://graph.facebook.com/'+env.META_GRAPH_VERSION+'/'+env.META_PHONE_ID+'/messages',{
        method:'POST',headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN,'Content-Type':'application/json'},
        body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:c.phone.replace(/^\+/,''),type:'template',template:{name:env.META_TEMPLATE,language:{code:env.META_TEMPLATE_LANGUAGE??'fr'}}})
      });
      if(reply.ok) {
        const receipt=await reply.json<{messages?:{id:string}[]}>();
        if(receipt.messages?.[0]?.id){provider=await digest(receipt.messages[0].id);state='accepted';}
      } else if(reply.status<500) state='failed';
    } catch { /* The provider may have received the request. */ }
    await commit(b.key,put(db,'UPDATE whatsapp_outbound SET provider_hash=?,state=? WHERE id=?',provider,state,b.key));
    return result({state});
  } else if(command==='finance') {
    const b=await input(financeSchema);
    await commit(b.id,put(db,`INSERT INTO finance VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET section=excluded.section,label=excluded.label,amount=excluded.amount,unit=excluded.unit,year=excluded.year,scope=excluded.scope,basis=excluded.basis,execution=excluded.execution,organization=excluded.organization,source=excluded.source,locator=excluded.locator,methodology=excluded.methodology,published=excluded.published`,
      b.id,b.section,b.label,b.amount,b.unit,b.year,b.scope,b.basis,b.execution,b.organization,b.source,b.locator,b.methodology,+b.published));
  } else throw new Failure(404,'Commande administrative inconnue.');
  return result();
}
async function whatsapp(req:Request,env:Env,u:URL) {
  must(env.META_APP_SECRET&&env.META_VERIFY_TOKEN,'Intégration WhatsApp indisponible.',503);
  if(req.method==='GET') {
    must(u.searchParams.get('hub.mode')==='subscribe'&&equal(env.META_VERIFY_TOKEN,u.searchParams.get('hub.verify_token')??''));
    return new Response(u.searchParams.get('hub.challenge')??'');
  }
  must(req.method==='POST','Méthode inconnue.',405);
  const raw=await req.text();
  must(bytes(raw).length<=160000,'Requête trop volumineuse.',413);
  must(equal(req.headers.get('x-hub-signature-256')??'','sha256='+await mac(env.META_APP_SECRET,raw)));
  const event=z.object({object:z.literal('whatsapp_business_account'),entry:z.array(z.object({changes:z.array(z.object({value:z.object({statuses:z.array(z.object({id:clean(250),status:z.enum(['sent','delivered','read','failed','deleted']),timestamp:clean(20)})).optional()})}))}))}).parse(JSON.parse(raw));
  const writes=[];
  for(const entry of event.entry) for(const change of entry.changes) for(const status of change.value.statuses??[]) {
    const key=await digest(status.id+':'+status.status+':'+status.timestamp);
    writes.push(put(env.DB,'INSERT OR IGNORE INTO whatsapp_events(id,state,provider_hash) VALUES(?,?,?)',key,status.status,await digest(status.id)));
  }
  for(let i=0;i<writes.length;i+=50) await env.DB.batch(writes.slice(i,i+50));
  return json({ok:true});
}
const pages:Record<string,[string,string]> = {
  '/':['La voix des familles','Recueillir les doléances et suivre le dialogue dans le réseau mondial d’enseignement français à l’étranger.'],
  '/doleances':['Doléances publiques','Consultez les demandes publiées et leurs avancées.'],
  '/deposer':['Déposer une doléance','Dépôt confidentiel sans inscription.'],
  '/soutenir':['Soutenir une doléance','Exprimez votre soutien à une doléance publique.'],
  '/ape':['Associations de parents d’élèves','Associations et groupes de parents du lycée Descartes et de l’école Paul-Cézanne à Rabat.'],
  '/ape/':['Associations de parents d’élèves','Associations et groupes de parents du lycée Descartes et de l’école Paul-Cézanne à Rabat.'],
  '/remerciements':['Remerciements','Remerciements à Anas du groupe Renouveau et à Yasmine de l’UCPE de l’école Paul-Cézanne.'],
  '/annuaire':['Annuaire mondial','Recherchez un établissement et les associations liées.'],
  '/demarches':['Démarches et indicateurs','Suivez le dialogue des familles avec les établissements.'],
  '/methode':['Méthode de vérification','Découvrez les étapes de vérification et de partage.'],
  '/charte':['Charte de publication','Consultez les règles de rédaction et de publication.'],
  '/confidentialite':['Confidentialité','Consultez les règles de traitement des données.'],
  '/mentions-legales':['Mentions légales','Informations relatives à la plateforme indépendante.'],
  '/correction':['Demander une correction ou un retrait','Contactez l’équipe au sujet d’un dossier ou d’un contenu publié.'],
  '/suivi':['Suivi personnel','Accédez à vos dossiers personnels.'],
  '/connexion':['Connexion','Accès pour les associations de parents d’élèves, les journalistes, les élus et les fonctionnaires.'],
  '/espace':['Espace professionnel','Dossiers autorisés dans votre périmètre.'],
  '/administration':['Administration','Espace réservé à l’équipe.'],
  '/acces':['Accès personnel','Confirmez l’ouverture de votre session.']
};
export default {
  async scheduled(_event:ScheduledController,env:Env) {
    const time=now(), cfg=await settings(env.DB);
    const retention=int(cfg.retention_days,365,30,3650);
    await env.DB.batch([
      put(env.DB,'DELETE FROM sessions WHERE expires<=?',time),
      put(env.DB,'DELETE FROM whatsapp_signins WHERE expires<=?',time),
      put(env.DB,'DELETE FROM whatsapp_hosted_signins WHERE expires<=?',time),
      put(env.DB,'DELETE FROM parent_links WHERE expires<=? OR revoked=1',time),
      put(env.DB,'DELETE FROM rate_limits WHERE expires<=?',time),
      put(env.DB,"DELETE FROM idempotency WHERE created_at<datetime('now','-2 days')"),
      put(env.DB,"DELETE FROM whatsapp_events WHERE created_at<datetime('now',?)",'-'+retention+' days'),
      put(env.DB,"UPDATE parents SET contact='',phone_index='',active=0 WHERE verified_at IS NULL AND active=1 AND created_at<datetime('now',?)",'-'+retention+' days')
    ]);
  },
  async fetch(req:Request,env:Env):Promise<Response> {
    const u=new URL(req.url), path=u.pathname;
    const legacyDirectory=path==='/api'||path==='/api/';
    const isApi=!legacyDirectory&&path.startsWith('/api/');
    let response:Response;
    try {
      if(isApi) response=await api(req,env,path,u);
      else if(req.method!=='GET'&&req.method!=='HEAD') response=new Response('Méthode non autorisée',{status:405});
      else if(legacyDirectory) response=new Response(null,{status:308,headers:{Location:'/ape'}});
      else {
        const caseId=path.match(/^\/doleances\/([a-f0-9-]{36})$/)?.[1];
        const schoolId=path.match(/^\/annuaire\/([a-f0-9-]{36})$/)?.[1];
        let page=pages[path];
        if(caseId) {
          const item=await one(env.DB,caseQuery()+' AND r.id=?',caseId);
          if(item) page=[item.title,item.body.slice(0,150)];
        }
        if(schoolId) {
          const s=await one(env.DB,'SELECT name,city,country FROM schools WHERE id=? AND active=1',schoolId);
          if(s) page=[s.name,s.city+' · '+s.country];
        }
        if(page||caseId||schoolId||!path.split('/').at(-1)?.includes('.')) {
          const asset=await env.ASSETS.fetch(new Request(new URL('/',u),req));
          const [title,description]=page??['Page introuvable','Revenez à l’accueil de la plateforme.'];
          const indexable=!!page && !['/suivi','/connexion','/espace','/administration','/acces'].includes(path) && env.APP_ENV==='production';
          response=new HTMLRewriter()
            .on('title',{element(el){el.setInnerContent(title+' | AEFE — Parlons Vrai');}})
            .on('meta[name="description"]',{element(el){el.setAttribute('content',description);}})
            .on('meta[name="robots"]',{element(el){el.setAttribute('content',indexable?'index,follow':'noindex,nofollow');}})
            .on('link[rel="canonical"]',{element(el){el.setAttribute('href','https://aefe-parlonsvrai.org'+path);}})
            .transform(new Response(req.method==='HEAD'?null:asset.body,{status:page?200:404,headers:asset.headers}));
        } else response=await env.ASSETS.fetch(req);
      }
    } catch(e) {
      if(path===hostedCallback&&req.method==='GET') response=hostedFailure(env,'/suivi',e);
      else if(e instanceof Failure) response=json({error:e.message},e.status,e.headers);
      else if(e instanceof z.ZodError) response=json({error:'Vérifiez les champs indiqués.',fields:e.issues.map(x=>x.path.join('.'))},422);
      else response=json({error:'Une erreur empêche cette opération. Réessayez ou contactez l’équipe.'},500);
    }
    const headers=new Headers(response.headers);
    if(isApi||response.headers.get('Content-Type')?.includes('text/html')) headers.set('Cache-Control','no-store');
    headers.set('Referrer-Policy','no-referrer');
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('X-Frame-Options','DENY');
    headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if(env.APP_ENV!=='local') headers.set('Strict-Transport-Security','max-age=31536000');
    return new Response(response.body,{status:response.status,headers});
  }
};
