import { createContext,useContext,useEffect,useRef,useState,type FormEvent,type ReactNode } from 'react';
export type Row=Record<string,any>;
export const Config=createContext<Row>({});
export const useConfig=()=>useContext(Config);
export async function api<T=any>(url:string,body?:unknown):Promise<T> {
  const response=await fetch('/api'+url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const raw=await response.text();
  let data:Row|null;
  try {
    data=JSON.parse(raw);
  } catch {
    if(!response.ok&&/\berror(?:\s+code)?\s*:?\s+1102\b/i.test(raw)) {
      throw new Error('Cloudflare a interrompu le traitement car le Worker a dépassé une limite de ressources (1102).');
    }
    if(response.status===503) {
      const ray=response.headers.get('CF-Ray')??'';
      const reference=/^[a-zA-Z0-9-]{1,64}$/.test(ray)?` Ray ID : ${ray}.`:'';
      throw new Error(`Le Worker est temporairement indisponible (HTTP 503).${reference} Réessayez dans quelques instants.`);
    }
    throw new Error(`Le serveur a renvoyé une réponse inattendue (HTTP ${response.status}). Réessayez dans quelques instants.`);
  }
  if(!response.ok) {
    const message=typeof data?.error==='string'?data.error:`Le serveur a refusé la requête (HTTP ${response.status}).`;
    const fields=Array.isArray(data?.fields)&&data.fields.length?' ('+data.fields.join(', ')+')':'';
    throw new Error(message+fields);
  }
  return data as T;
}
export function useData<T=any>(url:string) {
  const [state,set]=useState<{url?:string;data?:T;error?:string}>({});
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let alive=true;
    set(previous=>previous.url===url?previous:{url});
    api<T>(url).then(data=>{if(alive)set({url,data});}).catch(e=>{if(alive)set({url,error:e.message});});
    return ()=>{alive=false;};
  },[url,revision]);
  return {...(state.url===url?state:{}),refresh:()=>refresh(r=>r+1)};
}
export function Load({state,children}:{state:{error?:string;data?:any};children:(data:any)=>ReactNode}) {
  if(state.error) return <p role="alert" className="error">{state.error}</p>;
  if(state.data===undefined) return <p role="status">Chargement…</p>;
  return <>{children(state.data)}</>;
}
export const statuses:Record<string,string>={direct:'Gestion directe',convention:'Conventionné',partner:'Partenaire',unknown:'À vérifier'};
export const follow:Record<string,string>={open:'À traiter',sent:'Transmise',answered:'Réponse reçue',ongoing:'Action en cours',resolved:'Résolution déclarée',closed:'Clôturée'};
export const verification:Record<string,string>={pending:'En attente',incomplete:'À compléter',verified:'Vérifiée',refused:'Refusée'};
export const publication:Record<string,string>={private:'Privée',proposed:'Proposée',moderation:'En modération',published:'Publiée',withdrawn:'Retirée'};
export const stance:Record<string,string>={supports:'Soutient',neutral:'Ne se prononce pas',no_reply:'Aucune réponse enregistrée',not_contacted:'Non sollicitée'};
export const nature:Record<string,string>={meeting:'Demande de rendez-vous',request:'Autre demande'};
export const channels:Record<string,string>={email:'Email',whatsapp:'WhatsApp',phone:'Téléphone',mail:'Courrier',other:'Autre'};
export const ratings:Record<string,string>={good:'Satisfaisante',bad:'Non satisfaisante',pending:'Pas encore évaluée'};
export const meetings:Record<string,string>={waiting:'En attente de réponse',accepted:'Accepté / à planifier',proposed:'Proposé',confirmed:'Confirmé',refused:'Refusé',held:'Tenu',cancelled:'Annulé'};
export const eventTypes:Record<string,string>={reminder:'Relance',automatic:'Accusé automatique',acknowledgement:'Accusé de réception',substantive:'Réponse de fond'};
export const caseCategories=['Frais de scolarité','Gouvernance','Pédagogie','Inclusion','Conditions d’accueil','Sécurité','Dialogue avec les familles','Autre'];
export const identityCategories:Record<string,string>={press:'Journalistes',elected:'Élus de la République',official:'Fonctionnaires'};
export function dateLabel(value?:string) {
  if(!value) return '—';
  return new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value.replace(' ','T').slice(0,10)+'T00:00:00Z'));
}
export function Field({label,children}:{label:string;children:ReactNode}) {return <label className="field"><span>{label}</span>{children}</label>;}
export function Select({options,value,onChange,placeholder,name,required=false}:{options:Record<string,string>;value?:string;onChange?:(x:string)=>void;placeholder?:string;name?:string;required?:boolean}) {
  return <select name={name} value={value} onChange={onChange?e=>onChange(e.target.value):undefined} required={required}>{placeholder&&<option value="">{placeholder}</option>}{Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>;
}
export function Page({title,intro,children}:{title:string;intro?:string;children:ReactNode}) {
  return <main id="main" className="wrap inner"><div className="pagehead"><h1>{title}</h1>{intro&&<p>{intro}</p>}</div>{children}</main>;
}
const communityInvite='https://chat.whatsapp.com/FgKonTRGXBJDsDx1Wt9SwX';
export function WhatsApp({children,button=false}:{children?:ReactNode;button?:boolean}) {
  return <a className={button?'button secondary':undefined} href={communityInvite} target="_blank" rel="noreferrer">{children??'Rejoindre la communauté WhatsApp'}</a>;
}
export function WhatsAppQr(){
  return <figure className="whatsapp-qr">
    <img src="/whatsapp-community-qr.svg" width="144" height="144" alt="Code QR de l’invitation à la communauté WhatsApp" loading="lazy"/>
    <figcaption>Scannez avec votre téléphone</figcaption>
  </figure>;
}
interface Widget {render(element:HTMLElement,options:Row):string;remove(id:string):void;reset(id:string):void;}
let widgetScript:Promise<Widget>|undefined;
function turnstileWidget() {
  const w=window as Window & {turnstile?:Widget};
  if(w.turnstile) return Promise.resolve(w.turnstile);
  return widgetScript??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;
    script.onload=()=>w.turnstile?resolve(w.turnstile):reject();
    script.onerror=()=>reject();
    document.head.appendChild(script);
  });
}
export function Challenge({change,attempt=0}:{change:(token:string)=>void;attempt?:number}) {
  const key=useConfig().turnstile;
  const ref=useRef<HTMLDivElement>(null);
  const onChange=useRef(change);
  onChange.current=change;
  const [error,setError]=useState(false);
  useEffect(()=>{
    if(!key) return;
    let live=true, widget:Widget|undefined, id:string|undefined;
    onChange.current('');
    turnstileWidget().then(w=>{
      if(!live||!ref.current)return;
      widget=w;
      id=w.render(ref.current,{sitekey:key,language:'fr',callback:(t:string)=>onChange.current(t),'expired-callback':()=>onChange.current(''),'error-callback':()=>setError(true)});
    }).catch(()=>{if(live)setError(true);});
    return ()=>{live=false;if(id)widget?.remove(id);};
  },[key,attempt]);
  return key?<div ref={ref}>{error&&<p role="alert">Contrôle anti-robot indisponible.</p>}</div>:null;
}
export function SchoolPicker({value,change}:{value:string;change:(id:string)=>void}) {
  const data=useData<Row[]>('/schools');
  const [country,setCountry]=useState(''),[city,setCity]=useState('');
  return <Load state={data}>{(schools:Row[])=>{
    const places=(list:string[])=>Object.fromEntries([...new Set(list)].map(s=>[s,s]));
    return <div className="grid three">
      <Field label="Pays"><Select options={places(schools.map(s=>s.country))} value={country} onChange={v=>{setCountry(v);setCity('');change('');}} placeholder="Choisir un pays" required /></Field>
      <Field label="Ville"><Select options={places(schools.filter(s=>s.country===country).map(s=>s.city))} value={city} onChange={v=>{setCity(v);change('');}} placeholder="Choisir une ville" required /></Field>
      <Field label="Établissement / campus"><Select options={Object.fromEntries(schools.filter(s=>s.country===country&&s.city===city).map(s=>[s.id,s.name+(s.campus?' · '+s.campus:'')]))} value={value} onChange={change} placeholder="Choisir un établissement" required /></Field>
      {!schools.length&&<p>Annuaire en attente d’import. <a href="/correction">Demander l’ajout d’un établissement</a>.</p>}
    </div>;
  }}</Load>;
}
export const emptyConsent=()=>({associations:[] as string[],allAssociations:false,sharePhone:false,shareIdentity:false,associationReview:false,shareOriginal:false,press:false,elected:false,official:false,public:false,stats:false});
export type Consent=ReturnType<typeof emptyConsent>;
export const hasPrivateRecipients=(value:Consent)=>value.allAssociations||value.press||value.elected||value.official||value.associations.length>0;
export function ConsentFields({school,value,change,stats=false,deposit=false}:{school:string;value:Consent;change:(c:Consent)=>void;stats?:boolean;deposit?:boolean}) {
  const label=useConfig().associationLabel??'Associations de parents d’élèves';
  const showSchoolAssociations=stats||value.associations.length>0;
  const data=useData(showSchoolAssociations&&school?'/schools/'+school:'/config');
  const associations:Row[]=showSchoolAssociations&&school?data.data?.associations??[]:[];
  return <fieldset><legend>Vos choix de partage</legend>
    <p>{deposit?'Les destinataires cochés pourront lire votre texte tel que vous l’avez rédigé, après contrôle par l’équipe et dans leur périmètre. Vous pourrez retirer cet accord depuis votre suivi.':'Chaque accord concerne ce dossier uniquement. Il s’applique après vérification, dans le périmètre des destinataires habilités aujourd’hui ou ultérieurement, et peut être retiré depuis votre suivi.'}</p>
    {!deposit&&<h3>{label}</h3>}
    {!stats&&<><label className="check"><input type="checkbox" checked={value.allAssociations} onChange={e=>change({...value,allAssociations:e.target.checked})}/>{deposit?`${label} habilitées pour l’établissement ou le pays, avec participation à la vérification avant validation`:'Autoriser toutes les associations de parents d’élèves habilitées à lire la doléance partagée'}</label>
      {!deposit&&<p className="muted">Ce choix inclut les APE habilitées pour cet établissement ou son pays, y compris celles habilitées ultérieurement. La lecture est ouverte après vérification et contrôle du texte.</p>}
    </>}
    {showSchoolAssociations&&data.error&&<p role="alert">{data.error}</p>}
    {showSchoolAssociations&&school&&!data.data&&!data.error&&<p role="status">Chargement des associations…</p>}
    {stats&&associations.map(a=><label className="check" key={a.id}><input type="checkbox" checked={value.associations.includes(a.id)} onChange={e=>change({...value,associations:e.target.checked?[...value.associations,a.id]:value.associations.filter(x=>x!==a.id)})}/>{a.name}</label>)}
    {stats&&school&&data.data&&!associations.length&&<p>Aucune association référencée. <a href="/correction">Suggérer un ajout</a>.</p>}
    {!stats&&value.associations.length>0&&<div><p>Partages individuels déjà autorisés : {value.associations.map(id=>associations.find(a=>a.id===id)?.name??'Association précédemment sélectionnée').join(', ')}.</p><button type="button" className="secondary" onClick={()=>change({...value,associations:[]})}>Retirer les partages individuels</button></div>}
    {Object.entries(identityCategories).map(([k,label])=><label className="check" key={k}><input type="checkbox" checked={value[k as 'press']} onChange={e=>change({...value,[k]:e.target.checked})}/>{label} vérifiés et habilités</label>)}
    {deposit&&hasPrivateRecipients(value)&&<label className="check"><input type="checkbox" checked={value.sharePhone&&value.shareIdentity} onChange={e=>change({...value,sharePhone:e.target.checked,shareIdentity:e.target.checked})}/>Partager en privé mon prénom, mon nom et mon numéro WhatsApp avec les destinataires cochés. Ces coordonnées restent hors de la fiche publique.</label>}
    {!stats&&!deposit&&<label className="check"><input type="checkbox" checked={value.sharePhone} onChange={e=>change({...value,sharePhone:e.target.checked})}/>Autoriser les associations et observateurs que j’ai choisis à consulter mon numéro WhatsApp pour me recontacter en privé. Mon numéro ne sera jamais affiché sur la fiche publique.</label>}
    {!stats&&!deposit&&<>
      <label className="check"><input type="checkbox" checked={value.shareOriginal} onChange={e=>change({...value,shareOriginal:e.target.checked})}/>Autoriser la lecture de mon sujet, de mon récit et de ma demande tels que je les ai rédigés, par les destinataires privés choisis</label>
      <p className="muted">Relisez votre texte et retirez les noms d’enfants, numéros de téléphone et coordonnées. Utilisez les champs privés dédiés pour ces informations.</p>
      <label className="check"><input type="checkbox" checked={value.shareIdentity} onChange={e=>change({...value,shareIdentity:e.target.checked})}/>Partager en privé mon prénom et mon nom avec les associations et observateurs autorisés pour cette doléance</label>
      <label className="check"><input type="checkbox" checked={value.associationReview} onChange={e=>change({...value,associationReview:e.target.checked})}/>Autoriser les APE habilitées pour cet établissement ou ce pays à participer à la vérification avant validation du dossier</label>
      <p className="muted">La participation des APE nécessite aussi votre accord pour la lecture du texte original.</p>
    </>}
    <label className="check"><input type="checkbox" checked={value.public} onChange={e=>change({...value,public:e.target.checked})}/>Proposer une version publique à approuver avant publication</label>
    {stats&&<label className="check"><input type="checkbox" checked={value.stats} onChange={e=>change({...value,stats:e.target.checked})}/>Contribuer aux statistiques publiques agrégées après contrôle</label>}
  </fieldset>;
}
export function DeleteComplaint({endpoint,recordId,done}:{endpoint:string;recordId?:string;done:()=>void}) {
  const m=useMutation();
  return <details className="record"><summary>Effacer cette doléance</summary>
    <p>Cette action est définitive. La doléance, sa publication, ses soutiens et sa chronologie sont supprimés. Les démarches liées restent accessibles séparément.</p>
    <form className="form" onSubmit={e=>void m.send(endpoint,{...formData(e),id:recordId},done)}>
      <Field label="Saisissez EFFACER pour confirmer"><input name="confirmation" pattern="EFFACER" autoComplete="off" required/></Field>
      <button className="secondary" disabled={m.busy}>Effacer définitivement</button>{m.status}
    </form>
  </details>;
}
export function useMutation() {
  const [message,set]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  async function send(path:string,data:unknown,done?:(r:Row)=>void) {
    setBusy(true);set('');setError(false);
    try { const r=await api(path,data); set('Enregistré.'); done?.(r); }
    catch(e) {setError(true);set((e as Error).message);}
    finally{setBusy(false);}
  }
  return {send,busy,message,status:message?<p role={error?'alert':'status'} className={error?'error':'success'}>{message}</p>:null};
}
export const formData=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;};
