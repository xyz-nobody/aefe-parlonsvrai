import { useState } from 'react';
import { Field,Load,Page,Select,WhatsApp,api,dateLabel,follow,formData,identityCategories,publication,stance,statuses,useData,useMutation,verification,type Row } from './common';
import { DirectoryImport } from './directory-import';
import { KpiCards } from './public';

function Password({done}:{done?:()=>void}){
  const m=useMutation();
  return <form className="form" onSubmit={e=>{
    const form=e.currentTarget;
    void m.send('/password',formData(e),()=>{form.reset();done?.();});
  }}>
    <Field label="Mot de passe actuel"><input name="current" type="password" autoComplete="current-password" required/></Field>
    <Field label="Nouveau mot de passe (15 caractères minimum)"><input name="next" type="password" autoComplete="new-password" minLength={15} required/></Field>
    <button className="primary" disabled={m.busy}>Enregistrer le mot de passe</button>{m.status}
  </form>;
}
function Logout(){
  const m=useMutation();
  return <><button className="secondary" onClick={()=>void m.send('/logout',{},()=>location.assign('/connexion'))}>Se déconnecter</button>{m.status}</>;
}
function AccountSignIn({admin=false,done}:{admin?:boolean;done:(account:Row)=>void}) {
  const m=useMutation();
  return <form className="form" onSubmit={e=>void m.send('/login',formData(e),done)}>
    <Field label="Identifiant"><input name="username" autoComplete="username" required/></Field>
    <Field label="Mot de passe"><input name="password" type="password" autoComplete="current-password" required/></Field>
    {admin&&<Field label="Code de l’application d’authentification"><input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/></Field>}
    <button className="primary" disabled={m.busy}>Se connecter</button>{m.status}
  </form>;
}
const accountHome=(role:string)=>role==='admin'?'/administration':'/espace';

export function SignIn(){
  const session=useData('/session');
  function signedIn(account:Row) {
    if(account.role&&!account.temporary) location.replace(accountHome(account.role));
    else session.refresh();
  }
  const account=session.data&&session.data.role!=='parent'&&!session.data.whatsapp?session.data:null;
  const adminEntry=location.hash==='#administrateur';
  return <Page title={account?'Mon compte':'Connexion'}>
    <Load state={session}>{()=>account?<div className="sign-in-panel">
      {account.temporary?<section className="card"><h2>Renouveler le mot de passe temporaire</h2><Password done={()=>location.replace(accountHome(account.role))}/></section>:<>
        <div className="buttons"><a className="button primary" href={accountHome(account.role)}>{account.role==='admin'?'Ouvrir l’administration':'Ouvrir mon espace'}</a><Logout/></div>
        <details className="record" id="mot-de-passe" open={location.hash==='#mot-de-passe'}><summary>Changer mon mot de passe</summary><Password/></details>
      </>}
      {account.temporary&&<Logout/>}
    </div>:<div className="sign-in-panel">
      <details className="record" open={!adminEntry}><summary>Associations et observateurs</summary><p>Associations de parents d’élèves, journalistes, élus et fonctionnaires.</p><AccountSignIn done={signedIn}/></details>
      <details className="record" id="administrateur" open={adminEntry}><summary>Connexion administrateur</summary><AccountSignIn admin done={signedIn}/></details>
    </div>}</Load>
  </Page>;
}
export function Professional(){
  const session=useData('/session');
  return <Page title="Espace professionnel"><Load state={session}>{a=>!a||!['observer','association'].includes(a.role)||a.temporary||a.whatsapp?<a href="/connexion">Accéder à la connexion professionnelle</a>:<Workspace role={a.role}/>}</Load></Page>;
}
function Workspace({role}:{role:string}){
  const data=useData('/workspace'), metrics=useData('/workspace/kpis');
  const m=useMutation();
  return <><div className="buttons"><Logout/></div>{role==='observer'&&<p>Lecture seule. Toute mise en relation avec un parent passe par l’équipe.</p>}
    <Load state={data}>{(d:Row)=><>{[['case','Doléances partagées'],['outreach','Démarches partagées']].map(([key,label])=><section key={key}><h2>{label}</h2>{d[key].length?d[key].map((r:Row)=><details className="record" key={r.id}><summary>{r.title} · {r.school}</summary><p>{r.country} · {r.city}</p><p className="preline">{r.body}</p><p className="preline">{r.details}</p><p>Version contrôlée le {dateLabel(r.validated_at)}</p>{key==='case'&&r.can_view_phone&&<ContactParent id={r.id}/>}{role==='association'&&key==='case'&&<ActionProposal r={r} mandates={d.mandates}/>}</details>):<p className="empty">Aucun dossier partagé dans votre périmètre.</p>}</section>)}
    {role==='association'&&<><h2>Versions à relire et à publier</h2>
    {d.publicationCandidates.length?d.publicationCandidates.map((v:Row)=><details className="record" key={v.id+v.association_id}>
      <summary>{v.title} · {v.school} · {v.association}</summary>
      <p>Version approuvée par le parent. Vérifiez que le texte ne révèle aucune donnée privée avant de le publier au nom de {v.association}.</p>
      <p className="preline">{v.body}</p>{v.details&&<p className="preline">{v.details}</p>}
      <form className="form" onSubmit={e=>{e.preventDefault();void m.send('/workspace/publish',{version:v.id,association:v.association_id},data.refresh);}}>
        <label className="check"><input type="checkbox" required/>J’ai relu la version destinée au public.</label>
        <button type="submit" className="primary" disabled={m.busy}>Valider et publier au nom de {v.association}</button>
      </form>
    </details>):<p>Aucune version approuvée à publier dans vos établissements.</p>}
    {m.status}<h2>Mandats actifs</h2>{d.mandates.map((r:Row)=><p key={r.association_id+r.school_id}>{r.association} · {r.school}</p>)}<h2>Doléances publiques de vos établissements</h2>{d.public.map((r:Row)=><details className="record" key={r.id}><summary>{r.title} · {r.school}</summary><p><a href={'/doleances/'+r.id}>Lire la fiche publique</a> · {follow[r.followup]}</p>
    <div className="buttons">{d.mandates.filter((a:Row)=>a.school_id===r.school_id).map((a:Row)=><button key={a.association_id} type="button" className="secondary" disabled={m.busy||r.positions?.some((p:Row)=>p.id===a.association_id&&p.stance==='supports')} onClick={()=>void m.send('/workspace/support',{request:r.id,association:a.association_id},data.refresh)}>Soutenir au nom de {a.association}</button>)}</div>
    <form className="form" onSubmit={e=>void m.send('/workspace/position',{...formData(e),request:r.id})}><Field label="Association représentée"><Select name="association" options={Object.fromEntries(d.mandates.filter((x:Row)=>x.school_id===r.school_id).map((x:Row)=>[x.association_id,x.association]))}/></Field><Field label="Position"><Select name="stance" options={{supports:'Soutient',neutral:'Ne se prononce pas'}}/></Field><Field label="Commentaire public proposé"><textarea name="comment"/></Field><button className="secondary" disabled={m.busy}>Proposer la position</button></form>
    <ActionProposal r={r} mandates={d.mandates}/>
    {m.status}</details>)}
    <h2>Positions enregistrées</h2>{d.positions.length?d.positions.map((p:Row)=><div className="listline" key={p.request_id+p.association_id}><a href={'/doleances/'+p.request_id}>{d.public.find((c:Row)=>c.id===p.request_id)?.title??'Voir la doléance'}</a><span>{stance[p.stance]} · {dateLabel(p.changed_at)}</span></div>):<p>Aucune position enregistrée.</p>}
    <h2>Actions proposées</h2>{d.actions.length?d.actions.map((a:Row)=><div className="listline" key={a.id}><strong>{a.type} · {a.organization}</strong><span>{dateLabel(a.date)} · {a.validated_at?'Validée':'À modérer'}</span></div>):<p>Aucune action proposée.</p>}</>}</>}</Load>
    <h2>Indicateurs dans votre périmètre</h2><Load state={metrics}>{d=><KpiCards d={d}/>}</Load><WhatsApp/>
  </>;
}
function ContactParent({id}:{id:string}) {
  const [phone,setPhone]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function reveal() {
    setBusy(true);setError('');
    try {
      const contact=await api<{phone:string}>('/workspace/case/'+id+'/contact');
      setPhone(contact.phone);
    } catch {
      setError('Le numéro n’est plus accessible ou est indisponible.');
    } finally {
      setBusy(false);
    }
  }
  return <div className="buttons">{phone?
    <><a className="button secondary" href={'https://wa.me/'+phone.slice(1)} target="_blank" rel="noreferrer">Ouvrir WhatsApp · {phone}</a><button type="button" className="secondary" onClick={()=>setPhone('')}>Masquer</button></>:
    <button type="button" className="secondary" disabled={busy} onClick={()=>void reveal()}>{busy?'Vérification de l’accès…':'Afficher le numéro WhatsApp autorisé'}</button>}
    {error&&<p role="alert" className="error">{error}</p>}
  </div>;
}
function ActionProposal({r,mandates}:{r:Row;mandates:Row[]}) {
  const options=Object.fromEntries(mandates.filter(x=>x.school_id===r.school_id).map(x=>[x.association_id,x.association]));
  return <Command command="/workspace/action" title="Proposer une action" fields={actionFields} defaults={{request:r.id}} extra={[[ 'association','Association représentée',options ]]}/>;
}
type FieldSpec=[string,string,(string|Record<string,string>)?,boolean?];
const actionFields:FieldSpec[]=[['request','Référence de la doléance'],['type','Type (transmission, réponse, engagement, action…)'],['organization','Responsable ou organisme'],['date','Date','date'],['deadline','Échéance','date',true],['state','État de l’action'],['source','Source HTTPS','url',true],['body','Texte public expurgé','textarea']];
const schoolFields:FieldSpec[]=[['id','Identifiant existant (vide pour créer)','text',true],['name','Nom officiel'],['country','Pays'],['city','Ville'],['campus','Campus','text',true],['status','Statut AEFE',statuses],['uai','UAI','text',true],['accreditation','Homologation','text',true],['levels','Niveaux homologués','text',true],['aliases','Alias','text',true],['grouping_name','Groupement','text',true],['website','Site officiel','url',true],['school_year','Année scolaire','text',true],['source','Source de l’homologation','url'],['accreditation_note','Remarque officielle','textarea',true],['status_source','Source du statut de gestion','url',true],['active','Actif','check']];
const check:Record<string,string>={active:'Actif',contact:'Contact confirmé',parent:'Qualité de parent vérifiée',admissible:'Dossier recevable',verified:'Identité et qualité vérifiées',reset:'Réinitialiser le mot de passe',accept:'Valider la proposition',published:'Publier',};
const types:Record<string,string>={case:'Doléance',outreach:'Démarche',support:'Soutien'};
const modes:Record<string,[string,FieldSpec[]]> = {
  settings:['Paramètre',[['key','Paramètre',{publisher:'Éditeur',association_label:'Libellé des associations',wait_days:'Seuil de suivi des réponses (jours)',minimum_cohort:'Effectif minimum public',parent_session_hours:'Durée session parent (heures)',parent_link_minutes:'Durée lien parent (minutes)',retention_days:'Conservation (jours)',outreach_natures:'Natures complémentaires (JSON)'}],['value','Valeur','textarea',true]]],
  school:['Établissement / campus',schoolFields],
  association:['Association',[['id','Identifiant existant','text',true],['name','Nom'],['active','Active','check']]],
  account:['Créer un compte individuel',[['username','Identifiant de connexion'],['role','Rôle',{association:'Représentant d’association',observer:'Observateur'}]]],
  'account-access':['Compte, suspension et récupération',[['id','Identifiant du compte'],['active','Compte actif','check'],['reset','Générer un nouveau mot de passe temporaire','check']]],
  mandate:['Mandat d’association',[['account','Identifiant du compte'],['association','Identifiant association'],['school','Identifiant établissement'],['expires','Date d’expiration','date',true],['active','Actif','check']]],
  observer:['Habilitation observateur',[['account','Identifiant du compte'],['category','Catégorie',identityCategories],['identity','Identité vérifiée'],['organization','Organisme ou média'],['function','Fonction ou mandat'],['method','Méthode de vérification et pertinence'],['verified','Vérification concluante','check'],['active','Active','check'],['expires','Expiration','date',true],['scopes','Périmètres (une ligne pays, école ou dossier au format country:France, school:identifiant, case:identifiant, outreach:identifiant)','textarea',true]]],
  verify:['Vérifier un dossier ou un soutien',[['kind','Type',types],['id','Identifiant'],['state','Résultat',verification],['contact','Contact confirmé','check'],['parent','Qualité de parent vérifiée','check'],['admissible','Dossier recevable','check'],['method','Méthode de vérification'],['notes','Notes internes','textarea',true],['confirmedExisting','Identifiant de la fiche parent déjà vérifiée, après rapprochement confirmé','text',true]]],
  'parent-access':['Lien personnel ou révocation',[['id','Identifiant du parent vérifié'],['action','Action',{issue:'Créer un lien personnel d’accès',revoke:'Révoquer liens et sessions',suspend:'Suspendre le parent'}]]],
  'erase-parent':['Effacement d’une fiche parent',[['id','Identifiant du parent'],['confirmation','Saisir EFFACER après validation de la demande']]],
  version:['Préparer une version expurgée',[['kind','Type',{case:'Doléance',outreach:'Démarche'}],['id','Identifiant du dossier'],['audience','Version',{shared:'Partage habilité',public:'Publication soumise au parent'}],['title','Titre diffusable'],['body','Texte expurgé','textarea'],['details','Détails diffusables','textarea',true],['recipient','Destinataire institutionnel pour une démarche','text',true]]],
  publish:['Valider une version',[['id','Identifiant de la version relue']]],
  withdraw:['Retirer une publication',[['kind','Type',{case:'Doléance',outreach:'Démarche'}],['id','Identifiant du dossier']]],
  stats:['Autoriser une révision dans les KPI publics',[['id','Identifiant de la démarche'],['revision','Numéro de révision contrôlé','number'],['active','Valider cette révision pour les KPI publics','check']]],
  followup:['Suivi d’une doléance',[['id','Identifiant du dossier'],['state','Étape du suivi',follow],['organization','Organisme annonçant la résolution','text',true],['body','Éléments sur la résolution et confirmation du parent','textarea',true]]],
  action:['Publier une réponse ou action',actionFields],
  'approve-action':['Valider une proposition d’action',[['id','Identifiant de l’action']]],
  position:['Modérer une position d’association',[['id','Identifiant de la proposition'],['accept','Valider la position','check']]],
  solicit:['Enregistrer une sollicitation d’association',[['request','Identifiant de la doléance'],['association','Identifiant de l’association']]],
  correction:['Traiter une demande de correction ou retrait',[['id','Identifiant de la demande'],['state','État',{pending:'En attente',accepted:'Acceptée',refused:'Refusée',closed:'Clôturée'}]]],
  'whatsapp-opt-in':['Accord pour les messages automatisés',[['id','Identifiant parent'],['active','Accord actif','check'],['method','Méthode et date de recueil']]],
  'whatsapp-template':['Proposer l’envoi du modèle WhatsApp approuvé',[['id','Identifiant parent']]],
  finance:['Indicateur financier',[['id','Clé stable de l’indicateur'],['section','Rubrique',{A:'Frais et contributions',B:'Financements publics',C:'Recettes fiscales'}],['label','Libellé'],['amount','Montant','number'],['unit','Unité'],['year','Année','number'],['scope','Périmètre'],['basis','Brut, net ou nature du montant'],['execution','Exécution ou prévision'],['organization','Organisme'],['source','Lien officiel','url'],['locator','Page ou tableau'],['methodology','Note méthodologique','textarea'],['published','Source et méthode validées · publier','check']]]
};
function Command({command,title,fields,defaults={},extra=[],fixed={},done}:{command:string;title:string;fields:FieldSpec[];defaults?:Row;extra?:FieldSpec[];fixed?:Row;done?:()=>void}){
  const m=useMutation();
  const [output,set]=useState<Row|null>(null);
  const [deliveryKey]=useState(()=>crypto.randomUUID());
  const all=[...fields,...extra];
  return <details className="record"><summary>{title}</summary><form className="form" onSubmit={e=>{
    const b:Row={...formData(e),...fixed};
    for(const [key,,type] of all) {
      if(type==='check') b[key]=b[key]==='on';
      if(type==='number') b[key]=Number(b[key]);
      if(['id','confirmedExisting','deadline','expires','source'].includes(key)&&!b[key]) delete b[key];
    }
    if(command.endsWith('/observer')) b.scopes=String(b.scopes??'').split('\n').filter(Boolean).map((s:string)=>{const i=s.indexOf(':');return {kind:s.slice(0,i).trim(),value:s.slice(i+1).trim()};});
    if(command.endsWith('/stats')) b.kind='outreach';
    if(command.endsWith('/whatsapp-template')) b.key=deliveryKey;
    set(null);
    void m.send(command,b,r=>{set(r);done?.();});
  }}>
    {all.map(([key,label,type,optional])=>type==='check'?<label className="check" key={key}><input name={key} type="checkbox" defaultChecked={Boolean(defaults[key])}/>{label||check[key]}</label>:<Field key={key} label={label}>{typeof type==='object'?<select name={key} defaultValue={defaults[key]}>{Object.entries(type).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>:type==='textarea'?<textarea name={key} rows={4} defaultValue={defaults[key]} required={!optional}/>:<input name={key} type={type??'text'} step={type==='number'?'any':undefined} defaultValue={defaults[key]} required={!optional}/>}</Field>)}
    <button className="primary" disabled={m.busy}>Enregistrer</button>{m.status}
    {output?.link&&<div className="card"><p>À transmettre uniquement en conversation privée. Validité · {output.minutes} min.</p><code>{output.link}</code></div>}
    {output?.temporaryPassword&&<div className="card"><p>Mot de passe temporaire à transmettre en privé.</p><code>{output.temporaryPassword}</code></div>}
    {output?.reference&&<p>Identifiant · <code>{output.reference}</code></p>}
    {output?.state&&<p>État fournisseur · {output.state}. Consultez le journal des envois pour la livraison.</p>}
    {output?.parent&&<p>Fiche parent · <code>{output.parent}</code></p>}
  </form></details>;
}
function AssociationSchoolCommand({associations,schools,done}:{associations:Row[];schools:Row[];done:()=>void}) {
  if(!associations.length||!schools.length) return <p>Ajoutez une association et un établissement pour configurer un rattachement.</p>;
  const options:FieldSpec[]=[
    ['association','Association',Object.fromEntries(associations.map(row=>[row.id,row.name]))],
    ['school','Établissement',Object.fromEntries(schools.map(row=>[row.id,[row.name,row.campus,row.city,row.country].filter(Boolean).join(' · ')]))],
    ['active','Actif','check']
  ];
  return <Command command="/admin/association-school" title="Rattachement association – établissement" fields={options} defaults={{active:true}} done={done}/>;
}
const labels:Record<string,string>={deliveries:'Envois WhatsApp automatisés',cases:'File des doléances',outreach:'Journal des démarches',parents:'Fiches parent privées',support_queue:'Soutiens à vérifier',accounts:'Comptes professionnels',associations:'Associations',mandates:'Mandats',observers:'Vérifications des observateurs',scopes:'Périmètres',links:'Rattachements',versions:'Versions préparées',actions:'Chronologie et propositions',positions:'Propositions de positions',corrections:'Corrections et retraits',history:'Historique des consentements',verification:'Historique des vérifications',audit:'Journal d’audit',finance:'Indicateurs financiers',stats_history:'Historique de validation des KPI',imports:'Imports',settings:'Paramètres'};
export function Administration(){
  const session=useData('/session');
  return <Page title="Administration" intro="Vérification privée, publication, habilitations et suivi du dialogue."><Load state={session}>{a=>a?.role==='admin'&&!a.temporary?<AdminDashboard/>:<a href="/connexion#administrateur">Connexion administrative</a>}</Load></Page>;
}
function ComplaintAdmin({r,refresh}:{r:Row;refresh:()=>void}) {
  const [expanded,setExpanded]=useState(false);
  return <details className="record" onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>{r.title} · {r.school}</summary>
    <p>{verification[r.verification]} · {publication[r.publication]} · {follow[r.followup]}</p>
    {expanded&&<ComplaintOperations r={r} refresh={refresh}/>}
  </details>;
}
function ComplaintOperations({r,refresh}:{r:Row;refresh:()=>void}) {
  const data=useData('/admin/case/'+r.id);
  const mutation=useMutation();
  const done=()=>{data.refresh();refresh();};
  const operation=(command:string,title:string,fixed:Row,defaults:Row={})=>
    <Command command={'/admin/'+command} title={title} fields={modes[command][1].filter(([field])=>!Object.hasOwn(fixed,field))} fixed={fixed} defaults={defaults} done={done}/>;
  return <>
    <details><summary>Dossier privé · {r.id}</summary><p className="preline">{r.original}</p><p className="preline">{r.desired}</p>
      {r.student&&<p>Enfant · {[r.student.first,r.student.last,r.student.className].filter(Boolean).join(' · ')}</p>}
      {r.complements?.map((entry:Row,index:number)=><p key={index} className="preline">{dateLabel(entry.created_at)} · {entry.body}</p>)}
    </details>
    {operation('verify','Vérifier la doléance',{kind:'case',id:r.id},{state:r.verification,contact:r.contact_confirmed,parent:r.parent_verified,admissible:r.admissible})}
    <Load state={data}>{(d:Row)=>{
      const audiences=new Set(d.consents.map((item:Row)=>item.audience));
      const shared=[...audiences].some(a=>typeof a==='string'&&(a.startsWith('association:')||['associations_all','press','elected','official'].includes(a)));
      return <>
        <h3>Diffusion</h3>
        {shared&&operation('version','Préparer une version pour les destinataires habilités',{kind:'case',id:r.id,audience:'shared',recipient:''})}
        {audiences.has('public')?operation('version','Préparer une version publique à faire approuver',{kind:'case',id:r.id,audience:'public',recipient:''}):<p>Le parent n’a pas autorisé la publication.</p>}
        {d.versions.map((v:Row)=><details className="record" key={v.id}><summary>{v.title} · {v.audience==='public'?'Public':'Partage habilité'} · {v.validated_at?'Validée':v.audience==='public'&&!v.approved_at?'En attente de l’accord du parent':'À valider'}</summary>
          <p className="preline">{v.body}</p>{v.details&&<p className="preline">{v.details}</p>}
          {!v.validated_at&&r.verification==='verified'&&(v.audience==='shared'?shared:audiences.has('public')&&v.approved_at)&&
            <button type="button" className="primary" disabled={mutation.busy} onClick={()=>void mutation.send('/admin/publish',{id:v.id},done)}>{v.audience==='public'?'Valider et publier cette version':'Valider la version partagée'}</button>}
        </details>)}
        {r.publication==='published'&&<p><a href={'/doleances/'+r.id}>Voir la fiche publique</a></p>}
        {mutation.status}
        <h3>Avancement</h3>
        {operation('followup','Changer l’étape du suivi',{id:r.id},{state:r.followup})}
        {operation('action','Ajouter une réponse ou une action',{request:r.id},{date:new Date().toISOString().slice(0,10)})}
        {d.actions.map((a:Row)=><div className="listline" key={a.id}><strong>{a.type} · {a.organization}</strong><span>{dateLabel(a.date)} · {a.state}{a.validated_at?'':' · À modérer'}</span><p className="preline">{a.body}</p>{!a.validated_at&&<button type="button" className="secondary" disabled={mutation.busy} onClick={()=>void mutation.send('/admin/approve-action',{id:a.id},done)}>Valider cette action</button>}</div>)}
      </>;
    }}</Load>
  </>;
}
function AdminDashboard(){
  const data=useData('/admin/dashboard');
  const schools=useData('/schools');
  return <><div className="buttons"><a href="/connexion#mot-de-passe">Gérer mon compte</a><Logout/><button className="secondary" onClick={data.refresh}>Actualiser les files</button></div>
    <div className="grid two"><section><h2>Dossiers et files</h2><Load state={data}>{(d:Row)=>Object.entries(labels).map(([key,label])=><details className="record" key={key}><summary>{label}{Array.isArray(d[key])?' · '+d[key].length:''}</summary>{Array.isArray(d[key])?d[key].map((r:Row,i:number)=>key==='cases'?<ComplaintAdmin key={r.id} r={r} refresh={data.refresh}/>:<details key={r.id??i}><summary>{(key==='links'?`${r.association} · ${r.school} · ${r.active?'Actif':'À confirmer ou désactivé'}`:null)??r.title??r.name??r.subject??r.username??r.label??r.id??r.account_id??r.record_id}</summary>{key==='parents'&&r.contact?.phone&&<a href={'https://wa.me/'+r.contact.phone.replace(/^\+/,'')} target="_blank" rel="noreferrer">Ouvrir la conversation privée</a>}<pre>{JSON.stringify(r,null,2)}</pre></details>):<pre>{JSON.stringify(d[key],null,2)}</pre>}</details>)}</Load>
    <details className="record"><summary>Identifiants de l’annuaire</summary><Load state={schools}>{(rows:Row[])=><div>{rows.map(r=><div className="listline" key={r.id}>{r.name} · {r.city} · {r.country}<code>{r.id}</code></div>)}</div>}</Load></details></section>
    <section><h2>Opérations</h2><Load state={data}>{d=><Load state={schools}>{rows=><AssociationSchoolCommand associations={d.associations} schools={rows} done={data.refresh}/>}</Load>}</Load><DirectoryImport done={()=>{data.refresh();schools.refresh();}}/>{Object.entries(modes).map(([key,[title,fields]])=><Command key={key} command={'/admin/'+key} title={title} fields={fields} defaults={{active:['school','association','mandate'].includes(key)}} done={key==='association'?data.refresh:undefined}/>)}</section></div>
  </>;
}
