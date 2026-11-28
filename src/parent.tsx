import { parentRelationship,schoolRelationships,studentClasses } from '../relationships';
import { WhatsAppSignIn } from './whatsapp-signin';
import { useState,type FormEvent } from 'react';
import { Challenge,ConsentFields,DeleteComplaint,Field,Load,Page,SchoolPicker,Select,WhatsApp,caseCategories,channels,dateLabel,emptyConsent,eventTypes,follow,formData,hasPrivateRecipients,meetings,nature,publication,ratings,useConfig,useData,useMutation,verification,type Row } from './common';

function NameFields({values}:{values:Row}) {
  return <div className="grid two">
    <Field label="Votre prénom"><input name="first" defaultValue={values.first} autoComplete="given-name" required maxLength={80}/></Field>
    <Field label="Votre nom"><input name="last" defaultValue={values.last} autoComplete="family-name" required maxLength={80}/></Field>
  </div>;
}
function ContactFields({values}:{values:Row}) {return <><Field label="Numéro WhatsApp au format international"><input name="phone" defaultValue={values.phone} type="tel" autoComplete="tel" placeholder="+33 …" required/></Field><label className="check"><input type="checkbox" name="contact" defaultChecked={values.contact==='on'} required/>J’accepte que l’équipe me contacte en privé pour vérifier ma demande.</label></>;}
export function Deposit() {
  const session=useData('/session');
  const config=useConfig();
  return <Load state={session}>{a=>config.requireWhatsapp!==false&&!a?.whatsapp
    ? <Page title="Déposer une doléance"><WhatsAppSignIn/></Page>
    : <DepositForm parent={a?.role==='parent'}/>}</Load>;
}
function complaintSharing(value:ReturnType<typeof emptyConsent>) {
  const privateRecipients=hasPrivateRecipients(value);
  return {...value,shareOriginal:privateRecipients,associationReview:value.allAssociations,
    sharePhone:privateRecipients,shareIdentity:privateRecipients};
}
function defaultComplaintConsent() {
  return complaintSharing({...emptyConsent(),allAssociations:true,press:true,elected:true,official:true,public:true});
}
function DepositForm({parent}:{parent:boolean}) {
  const [step,setStep]=useState(0),[values,setValues]=useState<Row>({}),[school,setSchool]=useState('');
  const [relationship,setRelationship]=useState('');
  const [consent,setConsent]=useState(defaultComplaintConsent),[proof,setProof]=useState(''),[attempt,retry]=useState(0);
  const [key]=useState(()=>crypto.randomUUID()),[result,done]=useState('');
  const m=useMutation();
  async function submit(e:FormEvent<HTMLFormElement>) {
    const next:Row={...values,...formData(e)};
    if(relationship!==parentRelationship) {
      delete next.studentFirst; delete next.studentLast; delete next.studentClass;
    }
    setValues(next);
    if(step<3){setStep(step+1);return;}
    const {first,last,phone:contactPhone,contact:contactConsent,studentFirst,studentLast,studentClass,...fields}=next;
    const contact=parent?undefined:{first,last,phone:contactPhone,relationship:next.relationship,contact:contactConsent==='on'};
    const body={...fields,contact,school,consent,proof,key,applicant:parent?{first,last}:undefined,student:relationship===parentRelationship?{first:studentFirst,last:studentLast,className:studentClass}:undefined};
    await m.send('/submit',body,r=>done(r.reference));
    retry(n=>n+1);
  }
  if(result)return <Page title="Doléance reçue"><div className="card"><p>Votre référence est <strong>{result}</strong>.</p><p>{parent?'Retrouvez vos informations depuis le suivi personnel.':'L’équipe vous contactera en privé sur WhatsApp pour confirmer votre dépôt et vérifier votre lien avec l’établissement.'}</p>{!parent&&<WhatsApp button/>}<p><a href={parent?'/suivi#doleance-'+result:'/'}>{parent?'Suivre ma doléance':'Retour à l’accueil'}</a></p></div></Page>;
  return <Page title="Déposer une doléance" intro="Sans inscription, sans email et sans mot de passe. Vous décidez qui peut consulter votre doléance.">
    <form className="card form" onSubmit={submit}>
    <p className="eyebrow">ÉTAPE {step+1} SUR 4</p>
    {<fieldset className="step-fields" hidden={step!==0} disabled={step!==0}><h2>Votre établissement</h2><SchoolPicker value={school} change={setSchool}/><NameFields values={values}/>{!parent&&<ContactFields values={values}/>}<Field label="Votre lien avec l’établissement"><Select name="relationship" required placeholder="Choisir" options={Object.fromEntries(schoolRelationships.map(label=>[label,label]))} value={relationship} onChange={setRelationship}/></Field>
      {relationship===parentRelationship&&<>
        <p className="muted">Informations facultatives, réservées à votre dossier privé et à l’équipe habilitée.</p>
        <div className="grid two"><Field label="Prénom de l’enfant"><input name="studentFirst" maxLength={80} defaultValue={values.studentFirst}/></Field><Field label="Nom de l’enfant"><input name="studentLast" maxLength={80} defaultValue={values.studentLast}/></Field></div>
        <Field label="Classe de l’enfant (facultatif)"><select name="studentClass" defaultValue={values.studentClass??''}><option value="">Choisir une classe</option>{studentClasses.map(level=><option key={level}>{level}</option>)}</select></Field>
      </>}</fieldset>}
    {step===1&&<><h2>Décrire la doléance</h2><p>Évitez les noms d’enfants, les coordonnées de tiers et les informations sensibles inutiles.</p><Field label="Sujet"><input name="title" required maxLength={180} defaultValue={values.title}/></Field><Field label="Catégorie"><select name="category" required defaultValue={values.category??''}><option value="">Choisir</option>{caseCategories.map(c=><option key={c}>{c}</option>)}</select></Field><Field label="Faits, dates ou période"><textarea name="original" rows={6} required maxLength={12000} defaultValue={values.original}/></Field><Field label="Changement ou réponse souhaitée"><textarea name="desired" rows={3} required maxLength={12000} defaultValue={values.desired}/></Field></>}
    {step===2&&<><p>Décochez les destinataires et options que vous ne souhaitez pas autoriser.</p><ConsentFields school={school} value={consent} change={value=>setConsent(complaintSharing(value))} deposit/></>}
    {step===3&&<><h2>Vérifier avant l’envoi</h2><p><strong>{values.title}</strong> · {values.category}</p><p>{relationship}</p>{parent&&<p>Contact privé · {values.first} {values.last}</p>}{[values.studentFirst,values.studentLast,values.studentClass].some(Boolean)&&<p>Informations privées sur l’enfant · {[values.studentFirst,values.studentLast].filter(Boolean).join(' ')} {values.studentClass&&' · '+values.studentClass}</p>}<p className="preline">{values.original}</p><p className="preline">{values.desired}</p><p>{consent.allAssociations?'Toutes les associations habilitées':'Aucun partage avec les associations'}{consent.press?' · journalistes':''}{consent.elected?' · élus de la République':''}{consent.official?' · fonctionnaires':''}{consent.public?' · proposition de publication':''}.</p>{(consent.sharePhone||consent.shareIdentity)&&<p>En confirmant l’envoi, vous partagez votre prénom, votre nom et votre numéro WhatsApp avec les destinataires privés cochés.</p>}{consent.associationReview&&<p>Participation des APE habilitées à la vérification autorisée.</p>}<p>Vous et l’équipe pouvez voir le dossier original. {consent.shareOriginal?'Les destinataires privés sélectionnés pourront lire votre texte tel que vous l’avez rédigé, après contrôle.':'Votre texte reste privé tant que vous n’autorisez pas sa lecture.'} La publication exige votre approbation et la validation de l’équipe. {consent.public&&'Seul votre prénom pourra apparaître sur la fiche publique.'}</p>{!parent&&<><p>Contact privé · {values.first} {values.last} · {values.phone}</p><Challenge change={setProof} attempt={attempt}/></>}</>}
    {step===2&&hasPrivateRecipients(consent)&&<p className="complaint-sharing-note"><strong>NB</strong> En continuant, vous partagez en privé votre prénom, votre nom et votre numéro WhatsApp avec les destinataires cochés. Sur une doléance publique, seul votre prénom peut apparaître.</p>}
    <div className="buttons">{step>0&&<button type="button" className="secondary" onClick={()=>setStep(step-1)}>Étape précédente</button>}<button className="primary" disabled={m.busy}>{step===3?'Confirmer mes choix et envoyer':'Continuer'}</button></div>{m.status}</form>
  </Page>;
}
export function Access(){
  const [secret]=useState(()=>location.hash.slice(1)),m=useMutation();
  return <Page title="Accès personnel" intro="Confirmez l’accès sur cet appareil pour ouvrir votre suivi.">{/^[a-f0-9]{64}$/.test(secret)?<div className="card"><button className="primary" disabled={m.busy} onClick={()=>void m.send('/parent/exchange',{token:secret},()=>location.replace('/suivi'))}>Confirmer l’accès</button>{m.status}</div>:<div className="card"><p>Ouvrez le lien personnel transmis par l’équipe dans votre conversation privée.</p><WhatsApp button/></div>}</Page>;
}
export function Follow(){
  const actor=useData('/session');
  const config=useConfig();
  return <Page title="Mon suivi personnel" intro="Vos doléances, démarches et soutiens dans votre espace confidentiel."><Load state={actor}>{a=>a?.role==='parent'&&(a.whatsapp||config.requireWhatsapp===false)?<Dashboard/>:<><WhatsAppSignIn/><p>Pour rattacher un ancien suivi, ouvrez votre lien personnel avant de vous connecter avec WhatsApp. Si nécessaire, demandez un lien à l’équipe en privé.</p><WhatsApp button/></>}</Load></Page>;
}
function Dashboard(){
  const data=useData('/parent/dashboard'),m=useMutation();
  const [newOutreach,show]=useState(false);
  return <><div className="buttons"><a className="button primary" href="/deposer">Déposer une doléance</a><button className="secondary" onClick={()=>show(v=>!v)}>{newOutreach?'Fermer le formulaire':'Enregistrer une démarche'}</button><button className="secondary" onClick={()=>void m.send('/logout',{},()=>location.reload())}>Se déconnecter</button></div>{m.status}
    <Load state={data}>{(d:Row)=><>{newOutreach&&<OutreachForm cases={d.cases} done={()=>{show(false);data.refresh();}}/>}<h2>Mes doléances</h2>{d.cases.length?d.cases.map((r:Row)=><Record key={r.id} r={r} kind="case" refresh={data.refresh} publicFirstName={d.publicFirstName}/>):<p className="empty">Aucune doléance enregistrée.</p>}<h2>Mes démarches</h2>{d.outreach.length?d.outreach.map((r:Row)=><Record key={r.id} r={r} kind="outreach" refresh={data.refresh}/>):<p className="empty">Aucune démarche enregistrée.</p>}<h2>Mes soutiens</h2>{d.pendingSupports.map((s:Row)=><div className="listline" key={s.request_id}><span>{s.title} · En attente de vérification</span><button className="secondary" onClick={()=>void m.send('/parent/withdraw-support',{request:s.request_id},data.refresh)}>Retirer mon soutien</button></div>)}{d.supports.filter((s:Row)=>s.active).map((s:Row)=><div className="listline" key={s.request_id}><span>{s.title}</span><button className="secondary" onClick={()=>void m.send('/parent/withdraw-support',{request:s.request_id},data.refresh)}>Retirer mon soutien</button></div>)}</>}</Load></>;
}
function OutreachForm({cases,done}:{cases:Row[];done:()=>void}){
  const cfg=useConfig();
  const [school,setSchool]=useState(''),[consent,setConsent]=useState(emptyConsent),[channel,setChannel]=useState('email');
  const [to,setTo]=useState(1),[cc,setCC]=useState(0);
  const m=useMutation();
  return <form className="card form" onSubmit={e=>{const b=formData(e);const party=(p:string,i:number)=>({name:b[p+i],email:b[p+'Email'+i]??''});void m.send('/parent/outreach',{...b,school,channel,request:b.request||undefined,consent,from:party('from',0),to:Array.from({length:to},(_,i)=>party('to',i)),cc:Array.from({length:cc},(_,i)=>party('cc',i))},done);}}>
    <h2>Nouvelle démarche</h2><p>Décrivez un échange déjà effectué. Les relances et réponses s’ajoutent ensuite à la même démarche.</p><SchoolPicker value={school} change={s=>{setSchool(s);setConsent(emptyConsent());}}/>
    <Field label="Doléance associée"><Select name="request" options={Object.fromEntries(cases.filter(r=>r.school_id===school).map(r=>[r.id,r.title]))} placeholder="Aucune doléance associée"/></Field>
    <div className="grid three"><Field label="Nature"><Select name="nature" options={{...nature,...cfg.natures}}/></Field><Field label="Canal"><Select options={channels} value={channel} onChange={setChannel}/></Field><Field label="Date de l’envoi initial"><input name="sent" type="date" required/></Field></div>
    <Field label="Objet"><input name="subject" required/></Field><Field label="Résumé factuel"><textarea name="summary" required rows={4}/></Field>
    <fieldset><legend>Expéditeur, destinataires et copie</legend><p>Ces informations restent privées. L’expéditeur peut être le parent ou l’association qui le représente.</p>
    {[['from','From · Expéditeur',1],['to','To · Destinataire',to],['cc','CC · En copie',cc]].map(([key,label,count])=><div key={key}>{Array.from({length:Number(count)},(_,i)=><div className="grid two" key={i}><Field label={label+' · nom ou service'}><input name={key+String(i)} required/></Field><Field label={label+' · email'}><input name={key+'Email'+String(i)} type="email" required={channel==='email'}/></Field></div>)}</div>)}
    <div className="buttons"><button type="button" className="secondary" disabled={to>=20} onClick={()=>setTo(n=>n+1)}>Ajouter un destinataire</button><button type="button" className="secondary" disabled={cc>=20} onClick={()=>setCC(n=>n+1)}>Ajouter une copie</button></div></fieldset>
    <ConsentFields school={school} value={consent} change={setConsent} stats/><button className="primary" disabled={m.busy}>Enregistrer la démarche</button>{m.status}
  </form>;
}
function Snapshot({raw}:{raw:string}) {
  const s=JSON.parse(raw);
  return <p>Destinataire · {s.recipient||'—'} · envoi {dateLabel(s.sent)} · première réponse de fond {dateLabel(s.first)} · appréciation {s.first?ratings[s.rating??'pending']:'—'} {s.meeting&&'· rendez-vous '+meetings[s.meeting]} {s.held&&'· tenu le '+dateLabel(s.held)}</p>;
}
function Record({r,kind,refresh,publicFirstName}:{r:Row;kind:string;refresh:()=>void;publicFirstName?:string|null}){
  const cfg=useConfig();
  const selected=new Set(r.consents.map((x:Row)=>x.audience));
  const [consent,change]=useState(()=>({...emptyConsent(),associations:[...selected].filter((s):s is string=>typeof s==='string'&&s.startsWith('association:')).map(s=>s.slice(12)),allAssociations:selected.has('associations_all'),sharePhone:selected.has('contact_phone'),shareIdentity:selected.has('contact_identity'),associationReview:selected.has('ape_review'),shareOriginal:selected.has('share_original'),press:selected.has('press'),elected:selected.has('elected'),official:selected.has('official'),public:selected.has('public'),stats:selected.has('stats')}));
  const m=useMutation(), endpoint='/parent/'+kind+'/'+r.id+'/';
  const send=(action:string,b:unknown)=>void m.send(endpoint+action,b,refresh);
  const latest=r.events?.find((e:Row)=>e.type==='substantive');
  const [eventToEdit,setEventToEdit]=useState('');
  const oldEvent=r.events?.find((e:Row)=>e.id===eventToEdit);
  const pendingCase=kind==='case'&&r.verification==='pending';
  const apeReview=selected.has('ape_review')&&selected.has('share_original')&&(selected.has('associations_all')||[...selected].some(a=>typeof a==='string'&&a.startsWith('association:')));
  const pendingLabel=apeReview?'En attente de validation par une APE':'En attente de vérification par l’équipe';
  const anchor=kind==='case'?'doleance-'+r.id:undefined;
  return <details className="record" id={anchor} open={anchor&&location.hash==='#'+anchor?true:undefined}>
    <summary>{r.title??r.subject} · {r.school}{pendingCase&&<span className="tag complaint-pending">{pendingLabel}</span>}</summary>
    {r.private_details_unavailable&&<p role="status">Certaines informations privées de ce dossier sont temporairement indisponibles.</p>}
    <p>{!pendingCase&&<>{verification[r.verification]} · </>} {publication[r.publication]} {r.followup&&'· '+follow[r.followup]} · actualisé le {dateLabel(r.updated_at)}</p><p className="preline">{r.original??r.summary}</p>{r.desired&&<p className="preline">{r.desired}</p>}<p className="muted">Référence {r.id}</p>
    {kind==='case'&&<><h3>Avancées de la doléance</h3>{r.actions?.length?r.actions.map((action:Row,i:number)=><div className="listline" key={i}><strong>{action.type} · {action.organization}</strong><span>{dateLabel(action.date)} · {action.state}</span><p className="preline">{action.body}</p>{action.source&&<a href={action.source}>Source</a>}</div>):<p>Aucune réponse ou action enregistrée pour le moment.</p>}</>}
    {kind==='case'&&<>{r.relationship&&<p>Lien avec l’établissement · {r.relationship}</p>}{r.student&&<p>Informations privées sur l’enfant · {[r.student.first,r.student.last].filter(Boolean).join(' ')} {r.student.className&&' · '+r.student.className}</p>}<h3>Compléments</h3>{r.complements.map((c:Row,i:number)=><p className="preline" key={i}>{dateLabel(c.created_at)} · {c.body}</p>)}<form className="form" onSubmit={e=>send('complement',formData(e))}><Field label="Ajouter un complément privé"><textarea name="body" required/></Field><button className="secondary">Enregistrer le complément</button></form></>}
    {kind==='outreach'&&<><h3>Journal de la démarche</h3><p>Envoi le {dateLabel(r.sent)} · {nature[r.nature]??cfg.natures?.[r.nature]??r.nature} · {channels[r.channel]}</p><details><summary>Coordonnées privées de l’échange</summary>{Object.entries(r.parties).map(([key,value])=><p key={key}>{key.toUpperCase()} · {([value].flat() as Row[]).map((p:Row)=>[p.name,p.email].filter(Boolean).join(' · ')).join(', ')}</p>)}</details>
      {r.events.map((e:Row)=><div className="listline" key={e.id}><strong>{eventTypes[e.type]} · {dateLabel(e.date)}</strong><span>{e.service}</span><p>{e.summary}</p></div>)}
      <Field label="Ajouter ou corriger un événement"><Select options={Object.fromEntries(r.events.map((e:Row)=>[e.id,eventTypes[e.type]+' · '+dateLabel(e.date)]))} value={eventToEdit} onChange={setEventToEdit} placeholder="Nouvel événement"/></Field>
      <form key={eventToEdit} className="form" onSubmit={e=>send('event',{...formData(e),replace:eventToEdit||undefined})}>
        <div className="grid two"><Field label="Événement"><select name="type" defaultValue={oldEvent?.type??'reminder'}>{Object.entries(eventTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field><Field label="Date de l’événement"><input name="date" type="date" required defaultValue={oldEvent?.date}/></Field></div>
        <Field label="Service répondant"><input name="service" defaultValue={oldEvent?.service??''}/></Field><Field label="Résumé"><textarea name="summary" defaultValue={oldEvent?.summary??''}/></Field><button className="secondary">{oldEvent?'Enregistrer la correction':'Ajouter au journal'}</button>
      </form>
      {latest&&<form className="form" onSubmit={e=>send('rating',{...formData(e),event:latest.id})}><Field label="Appréciation de la dernière réponse de fond"><Select name="rating" options={{pending:ratings.pending,good:ratings.good,bad:ratings.bad}} value={undefined}/></Field><p>Appréciation actuelle · {ratings[latest.rating??'pending']}</p><Field label="Commentaire facultatif"><textarea name="comment"/></Field><button className="secondary">Enregistrer l’appréciation</button></form>}
      {r.nature==='meeting'&&<form className="form" onSubmit={e=>{const b=formData(e);send('meeting',{state:b.state,proposed:b.proposed||null,planned:b.planned||null,held:b.held||null,rating:b.rating||null});}}><h3>Rendez-vous</h3><p>État actuel · {meetings[r.meeting_state]}</p><Field label="Nouvel état"><Select name="state" options={meetings}/></Field><div className="grid three">{[['proposed','Date proposée'],['planned','Date prévue'],['held','Date réelle du rendez-vous tenu']].map(([k,label])=><Field label={label} key={k}><input name={k} type="date" defaultValue={r[k]??''}/></Field>)}</div><Field label="Appréciation du rendez-vous tenu"><Select name="rating" placeholder="Aucune appréciation" options={ratings}/></Field><button className="secondary">Enregistrer le rendez-vous</button></form>}
    </>}
    <form className="form" onSubmit={e=>{e.preventDefault();send('consent',consent);}}><ConsentFields school={r.school_id} value={consent} change={change} stats={kind==='outreach'}/><button className="secondary">Enregistrer les choix de partage</button></form>
    {selected.has('public')&&<><h3>Version publique</h3>{publicFirstName&&<p>Prénom affiché si vous approuvez une nouvelle version : <strong>{publicFirstName}</strong>.</p>}{r.versions.map((v:Row)=><article className="listline" key={v.id}><strong>{v.title}</strong><p className="preline">{v.body}</p><p className="preline">{v.details}</p>{v.snapshot&&<Snapshot raw={v.snapshot}/>}{v.approved_at?<span>Approuvée le {dateLabel(v.approved_at)}{v.public_first_name&&' · Prénom public : '+v.public_first_name}</span>:<button className="secondary" onClick={()=>send('approve',{version:v.id,publicFirstName:publicFirstName??undefined})}>{publicFirstName?'Approuver le texte et mon prénom pour publication':'Approuver ce texte pour publication'}</button>}</article>)}<form className="form" onSubmit={e=>send('propose',{...formData(e),publicFirstName:publicFirstName??undefined})}><Field label="Titre public proposé"><input name="title" required/></Field><Field label="Texte public expurgé"><textarea name="body" required rows={4}/></Field><Field label="Éléments documentés et réponse souhaitée"><textarea name="details"/></Field>{kind==='outreach'&&<Field label="Destinataire institutionnel (service ou organisme)"><input name="recipient"/></Field>}<button className="secondary">{publicFirstName?'Approuver cette version avec mon prénom':'Proposer et approuver cette version'}</button></form></>}
    <a href="/correction">Demander une correction ou un retrait</a>{m.status}
    {kind==='case'&&<DeleteComplaint endpoint={endpoint+'delete'} done={refresh}/>}
  </details>;
}
