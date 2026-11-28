import { QuickSupport } from './whatsapp-signin';
import { useState } from 'react';
import { Field, Load, Page, Select, WhatsApp, WhatsAppQr, caseCategories, channels, dateLabel, follow, nature, ratings, meetings, stance, statuses, useConfig, useData, type Row } from './common';

const independence='AEFE — Parlons Vrai n’est ni une association, ni un parti politique et ne représente aucune association de parents d’élèves. C’est une initiative citoyenne indépendante, apolitique et transpartisane, ouverte à toutes les familles et à toutes les associations de parents d’élèves.';
const disclaimer='Plateforme indépendante, non affiliée à l’AEFE ni aux établissements du réseau.';
const questions=[
  ['Qui peut déposer une doléance ?', 'Toutes les familles du réseau mondial d’enseignement français à l’étranger, quelle que soit leur nationalité. Les élèves sont au centre de la démarche.'],
  ['Dois-je créer un compte ?', 'Connectez-vous avec WhatsApp pour déposer, soutenir ou retrouver vos demandes. L’équipe vérifie votre lien avec l’établissement. Toute publication publique reste soumise à votre accord et à notre validation.'],
  ['Qui voit mon dossier ?', 'Vous et l’équipe habilitée pouvez consulter le dossier original. Les associations et observateurs habilités peuvent lire le texte que vous avez rédigé lorsque vous en autorisez le partage.'],
  ['Que signifie un soutien vérifié ?', 'Vous pouvez soutenir une doléance avec un numéro WhatsApp vérifié. Les parents dont le lien avec le réseau ou l’établissement a été vérifié sont comptés séparément. Le total représente des soutiens à la demande.'],
  ['Comment contacter l’équipe ?', 'Rejoignez la communauté WhatsApp pour poser une question ou demander à parler à l’équipe. La vérification et les échanges sur les dossiers se poursuivent en privé. Votre numéro peut être visible dans certains groupes de la communauté.']
];
const icons:Record<string,string>={mission:'M4 13h4l3 7 4-15 3 8h2',submit:'M5 4h10l4 4v12H5z M9 12h6 M9 16h6',verify:'M12 3l8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6z M8 12l3 3 5-6',share:'M7 12h10 M7 12l10-6 M7 12l10 6 M7 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M19 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M19 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4',track:'M4 19h16 M6 15v-3 M12 15V6 M18 15V9'};
function Icon({name}:{name:string}) {return <span className="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg></span>;}
export function Home(){
  const list=useData('/cases'), metrics=useData('/kpis'), actions=useData('/actions');
  return <main id="main">
    <section className="hero"><div className="wrap hero-layout"><div className="hero-grid">
      <div className="hero-copy">
        <p className="eyebrow">ENSEIGNEMENT FRANÇAIS À L’ÉTRANGER</p>
        <h1>La voix des familles.<br/><em>Des réponses pour les élèves.</em></h1>
        <p className="lead">Documentez une difficulté, portez une demande collective et suivez les engagements pris dans le réseau mondial d’enseignement français à l’étranger.</p>
        <div className="buttons"><a className="button primary" href="/deposer">Déposer une doléance</a><a className="button secondary" href="/doleances">Consulter les doléances</a></div>
        <p className="hero-note"><span aria-hidden="true"/> {disclaimer}</p>
      </div>
      <figure className="hero-art"><img src="/logo.webp" width="1536" height="1024" alt="" fetchPriority="high"/></figure>
    </div>
    <section className="hero-ape" aria-labelledby="role-ape">
      <h2 id="role-ape"><Icon name="mission"/>Les APE portent la voix des parents</h2>
      <div className="hero-ape-copy">
        <div>
          <p><strong>Les associations de parents d’élèves (APE) ont pour rôle de représenter les familles et de relayer leurs besoins auprès des établissements.</strong></p>
          <p>AEFE — Parlons Vrai s’en tient à son rôle d’outil de communication. Le site permet aux parents de signaler une difficulté, aux associations de s’en saisir et aux journalistes et autres interlocuteurs habilités de mieux comprendre les dysfonctionnements signalés. Les informations privées sont partagées selon les choix des parents.</p>
        </div>
        <div>
          <p>{independence}</p>
          <p className="hero-license">Le code source du projet est sous licence AGPLv3.</p>
        </div>
      </div>
    </section>
    </div></section>
    <section className="wrap section"><p className="eyebrow">COMMENT PARTICIPER</p><h2>Du dépôt au suivi</h2><p className="section-lead">Votre récit reste privé. Vous choisissez à qui une version préparée peut être communiquée.</p>
    <div className="grid four steps">{[
      ['submit','Déposer','Décrivez les faits et la réponse souhaitée, depuis votre téléphone ou votre ordinateur.'],
      ['verify','Vérifier','L’équipe confirme votre dépôt et votre lien avec l’établissement en conversation privée.'],
      ['share','Choisir le partage','Autorisez, si vous le souhaitez, certaines associations ou catégories habilitées, ou proposez une version publique.'],
      ['track','Suivre','Consultez vos dossiers, vos démarches et les avancées depuis votre lien personnel.']
    ].map(([icon,title,body])=><article className="card" key={title}><Icon name={icon}/><h3>{title}</h3><p>{body}</p></article>)}</div><a className="textlink" href="/methode">Lire la méthode de vérification</a></section>
    <section className="wrap section"><p className="eyebrow">LE SUIVI PUBLIC</p><h2>Doléances et dialogue</h2><div className="grid two">
      <article className="card"><h3>Dernières doléances publiées</h3><Load state={list}>{(d:Row)=>d.items.length?d.items.slice(0,3).map((r:Row)=><div className="listline" key={r.id}><a href={'/doleances/'+r.id}>{r.title}</a><span>{r.public_first_name&&`Par ${r.public_first_name} · `}{r.city} · {r.country} · {follow[r.followup]}</span></div>):<p>Aucune doléance publique pour le moment.</p>}</Load><a className="textlink" href="/doleances">Voir le tableau public</a></article>
      <article className="card"><h3>Dialogue avec les établissements</h3><Load state={metrics}>{(d:Row)=>d.masked?<p>Effectif insuffisant pour afficher les indicateurs.</p>:d.metrics?.total?<><strong className="big">{d.metrics.total}</strong><p>Démarches suivies · {d.metrics.answered} avec une réponse de fond</p></>:<p>Les indicateurs paraîtront lorsque des démarches auront été autorisées et validées.</p>}</Load><a className="textlink" href="/demarches">Voir les démarches et indicateurs</a></article>
    </div><h3 className="recent">Actions récentes</h3><Load state={actions}>{(rows:Row[])=>rows.length?rows.map(a=><div className="listline" key={a.id}><a href={'/doleances/'+a.request}>{a.type} · {a.title}</a><span>{a.organization} · {dateLabel(a.date)} · {a.state}</span></div>):<p className="muted">Aucune action publiée pour le moment.</p>}</Load></section>
    <section id="finances" className="finance-section"><div className="wrap section"><Finance/><aside className="legal"><h3>Exemple : le cadre franco-marocain</h3><blockquote>« Les établissements relevant du droit français sont placés sous l’autorité de l’Ambassade de France au Maroc. »</blockquote><p>Cette disposition concerne les établissements relevant du droit français dans le champ de cette convention au Maroc. Elle ne s’applique pas indistinctement à tous les établissements homologués ni aux autres pays.</p><p>Article 7 du second protocole administratif et financier annexé à la convention franco-marocaine, publiée par le décret n° 2010-857 du 23 juillet 2010.</p><div className="buttons"><a href="https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000022512313">Décret sur Légifrance</a><a href="https://www.assemblee-nationale.fr/13/projets/pl0300.asp">Dossier parlementaire</a></div></aside></div></section>
    <section className="wrap section"><h2>Accès habilités</h2><div className="grid two"><article className="card"><h3>{useConfig().associationLabel??'Associations de parents d’élèves'}</h3><p>Les représentants mandatés peuvent lire les doléances que les parents choisissent de partager dans leur établissement ou leur pays. Ils peuvent proposer une position ou une mise à jour dans leur établissement.</p><WhatsApp>Demander un accès association</WhatsApp></article><article className="card"><h3>Observateurs en lecture seule</h3><p>Les journalistes, élus de la République et fonctionnaires accèdent aux versions autorisées dans le périmètre de leur habilitation.</p><WhatsApp>Demander un accès observateur</WhatsApp></article></div><a className="textlink" href="/connexion">Connexion des associations et observateurs</a></section>
    <section className="wash"><div className="wrap section faq"><h2>Questions fréquentes</h2>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
    <section className="wrap section contact" id="contact">
      <div className="contact-community">
        <div>
          <h2>Rejoindre la communauté WhatsApp</h2>
          <p>Posez vos questions, proposez une correction ou demandez un accès depuis la communauté. Pour un dossier personnel, demandez à parler en privé à un membre de l’équipe.</p>
          <WhatsApp button>Ouvrir WhatsApp</WhatsApp>
          <p className="muted">Votre numéro peut être visible dans certains groupes. Gardez vos coordonnées, liens personnels et documents dans les échanges privés.</p>
        </div>
        <WhatsAppQr/>
      </div>
    </section>
  </main>;
}
const money = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
function amount(row: Row) {
  return `${money.format(row.amount)} ${row.unit}`;
}

function FinanceOverview({rows}:{rows:Row[]}) {
  const operating=rows.find(r=>r.id==='scsp');
  const intervention=rows.find(r=>r.id==='intervention');
  const tax=rows.find(r=>r.id==='plf-1401');
  const canSum=operating && intervention && operating.year===intervention.year
    && operating.unit===intervention.unit && operating.source===intervention.source
    && operating.execution===intervention.execution;
  return <div className="finance-overview">
    <article className="finance-panel">
      <h3>Ce que l’État finance pour l’AEFE</h3>
      {canSum ? <>
        <p className="finance-period">{operating.year} · Crédits exécutés</p>
        <strong className="finance-amount">{amount({...operating,amount:operating.amount+intervention.amount})}</strong>
        <p>Fonctionnement et intervention de l’agence.</p>
        <dl className="finance-breakdown">
          <div><dt>Fonctionnement</dt><dd>{amount(operating)}</dd></div>
          <div><dt>Intervention</dt><dd>{amount(intervention)}</dd></div>
        </dl>
        <a href={operating.source}>{operating.organization} · {operating.locator}</a>
      </> : <p>Les montants validés figurent dans le détail des sources.</p>}
    </article>
    <article className="finance-panel finance-tax">
      <h3>Impôts des non-résidents, tous impôts confondus</h3>
      <strong className="finance-unavailable">Total récent non établi</strong>
      <p>Les sources consultées couvrent des impôts ou des groupes de contribuables différents.</p>
      {tax && <div className="finance-reference">
        <strong>{amount(tax)}</strong>
        <span>{tax.year} · Ligne budgétaire 1401</span>
        <p>{tax.label}.</p>
        <a href={tax.source}>{tax.organization} · {tax.locator}</a>
      </div>}
    </article>
  </div>;
}

function Finance(){
  const data=useData('/finance');
  const sections:Record<string,string>={A:'Frais de scolarité et contributions des établissements',B:'Subventions publiques et aides à la scolarité',C:'Recettes fiscales dans les périmètres documentés'};
  return <>
    <div className="finance-heading">
      <p className="eyebrow">FINANCEMENT DU RÉSEAU</p>
      <h2>Les familles contribuent.<br/>Leur voix doit compter.</h2>
      <p className="section-lead">Les frais de scolarité et les financements publics font vivre le réseau. Certaines familles versent aussi des impôts et des prélèvements sociaux en France. Nous demandons des comptes clairs et un suivi public des engagements pris pour les élèves.</p>
    </div>
    <Load state={data}>{(rows:Row[])=><>
      <FinanceOverview rows={rows}/>
      <p className="finance-note">Les crédits couvrent les deux postes indiqués de l’AEFE. Les recettes fiscales alimentent le budget général selon leur propre périmètre. Toute famille a voix au chapitre, quelle que soit sa situation fiscale.</p>
      {Object.entries(sections).map(([key,label])=><details key={key} className="financial"><summary>{label}</summary>
        {key==='C' && <p>Pour 2020, un rapport parlementaire distingue environ <strong>1,6 Md€</strong> d’impositions perçues sur les particuliers non-résidents et <strong>3,3 Md€</strong> de montants perçus au titre des entreprises étrangères dans le périmètre de la DINR. Les impôts locaux sont hors de ce périmètre. <a href="https://www.assemblee-nationale.fr/dyn/opendata/RAPPANR5L15B4195-a25.html">Assemblée nationale · données 2020</a></p>}
        {rows.some(r=>r.section===key)?<div className="tablewrap"><table><thead><tr><th>Montant</th><th>Périmètre</th><th>Source et méthode</th></tr></thead><tbody>{rows.filter(r=>r.section===key).map(r=><tr key={r.id}><td><strong>{amount(r)}</strong><br/>{r.year} · {r.execution}</td><td>{r.label}<br/>{r.scope} · {r.basis}</td><td>{r.methodology}<br/><a href={r.source}>{r.organization} · {r.locator}</a></td></tr>)}</tbody></table></div>:<p>Aucun chiffre validé à afficher.</p>}
      </details>)}
    </>}</Load>
    <blockquote className="finance-quote">« Nous ne demandons pas la charité : nous demandons des comptes clairs, un dialogue réel et des engagements suivis d’effets. » <cite>Position du collectif</cite></blockquote>
  </>;
}
function Filters({values,change,kpi=false,cases=false}:{values:Row;change:(v:Row)=>void;kpi?:boolean;cases?:boolean}){
  const cfg=useConfig();
  const schools=useData<Row[]>('/schools');
  const items=schools.data??[];
  const options=(list:string[])=>Object.fromEntries([...new Set(list)].map(a=>[a,a]));
  const set=(key:string,v:string)=>change({...values,[key]:v,page:'1',...(key==='country'?{city:'',school:''}:key==='city'?{school:''}:{})});
  return <div className="filters">
    {cases&&<Field label="Rechercher"><input value={values.q??''} onChange={e=>set('q',e.target.value)} placeholder="Titre ou mot-clé"/></Field>}
    <Field label="Pays"><Select options={options(items.map(s=>s.country))} value={values.country??''} onChange={v=>set('country',v)} placeholder="Tous les pays"/></Field>
    <Field label="Ville"><Select options={options(items.filter(s=>!values.country||s.country===values.country).map(s=>s.city))} value={values.city??''} onChange={v=>set('city',v)} placeholder="Toutes les villes"/></Field>
    <Field label="Établissement"><Select options={Object.fromEntries(items.filter(s=>(!values.country||s.country===values.country)&&(!values.city||s.city===values.city)).map(s=>[s.id,s.name+(s.campus?' · '+s.campus:'')]))} value={values.school??''} onChange={v=>set('school',v)} placeholder="Tous les établissements"/></Field>
    <Field label="Statut AEFE"><Select options={statuses} value={values.status??''} onChange={v=>set('status',v)} placeholder="Tous les statuts"/></Field>
    {cases&&<><Field label="Catégorie"><Select options={options(caseCategories)} value={values.category??''} onChange={v=>set('category',v)} placeholder="Toutes les catégories"/></Field><Field label="Suivi"><Select options={follow} value={values.followup??''} onChange={v=>set('followup',v)} placeholder="Tous les suivis"/></Field><Field label="Trier par"><Select options={{recent:'Dernière actualisation',supports:'Nombre de soutiens'}} value={values.sort??'recent'} onChange={v=>set('sort',v)}/></Field></>}
    {kpi&&<><Field label="Nature"><Select options={{...nature,...cfg.natures}} value={values.nature??''} onChange={v=>set('nature',v)} placeholder="Toutes les natures"/></Field><Field label="Canal"><Select options={channels} value={values.channel??''} onChange={v=>set('channel',v)} placeholder="Tous les canaux"/></Field><Field label="Envois depuis"><input type="date" value={values.from??''} onChange={e=>set('from',e.target.value)}/></Field><Field label="Envois jusqu’au"><input type="date" value={values.to??''} onChange={e=>set('to',e.target.value)}/></Field></>}
  </div>;
}
const query=(q:Row)=>new URLSearchParams(Object.entries(q).filter(([,v])=>v!=='' )).toString();
export function Cases(){
  const [filter,set]=useState<Row>({});
  const data=useData('/cases?'+query(filter));
  return <Page title="Doléances publiques" intro="Demandes validées, soutiens vérifiés et suivi des réponses dans le réseau mondial."><div className="buttons"><a className="button primary" href="/deposer">Écrire une doléance</a><a href="/suivi">Mon suivi</a></div><Filters values={filter} change={set} cases/>
    <Load state={data}>{(d:Row)=>d.items.length?<><p>{d.total} doléance(s)</p><div className="tablewrap"><table><thead><tr>{['Doléance','Pays / ville','Établissement','Soutiens · dont parents vérifiés','Associations qui soutiennent','Autres positions','Suivi','Dernière mise à jour'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{d.items.map((r:Row)=><tr key={r.id}><td><a href={'/doleances/'+r.id}>{r.title}</a><br/><small>{r.category}{r.public_first_name&&` · Par ${r.public_first_name}`}</small>{r.publication_association_name&&<><br/><small>Publication validée par {r.publication_association_name}</small></>}</td><td>{r.country} · {r.city}</td><td>{r.school}</td><td>{r.supports}<br/><small>dont {r.parent_supports} parent(s) vérifié(s)</small></td><td>{r.positions.filter((p:Row)=>p.stance==='supports').map((p:Row)=>p.name).join(', ')||'—'}</td><td>{r.positions.filter((p:Row)=>p.stance!=='supports').map((p:Row)=>p.name+' · '+stance[p.stance]).join(', ')||'—'}</td><td><span className="tag">{follow[r.followup]}</span></td><td>{dateLabel(r.updated_at)}</td></tr>)}</tbody></table></div><div className="buttons"><button className="secondary" disabled={d.page===1} onClick={()=>set({...filter,page:String(d.page-1)})}>Page précédente</button><span>Page {d.page}</span><button className="secondary" disabled={d.page*12>=d.total} onClick={()=>set({...filter,page:String(d.page+1)})}>Page suivante</button></div></>:<div className="empty">Aucune doléance publique dans ce périmètre.</div>}</Load></Page>;
}
export function CaseDetail({id}:{id:string}){
  const data=useData('/cases/'+id);
  return <Load state={data}>{(r:Row)=><Page title={r.title} intro={r.school+' · '+r.city+' · '+r.country}>
    <div className="buttons"><span className="tag">{follow[r.followup]}</span><span>{statuses[r.status]} · publié le {dateLabel(r.published_at)} · actualisé le {dateLabel(r.updated_at)}</span></div>
    {r.public_first_name&&<p className="muted">Doléance déposée par <strong>{r.public_first_name}</strong></p>}
    {r.publication_association_name&&<p><strong>Publication validée par {r.publication_association_name}</strong></p>}
    <div className="grid detail"><article className="card"><h2>Texte public</h2><p className="preline">{r.body}</p>{r.details&&<><h3>Demande et éléments documentés</h3><p className="preline">{r.details}</p></>}{r.status_source&&<a href={r.status_source}>Source du statut de gestion</a>}</article><aside className="card"><h2>{r.supports} soutien(s) vérifié(s)</h2><p>Dont {r.parent_supports} parent(s) vérifié(s), avec {r.schoolSupports} rattachement(s) vérifié(s) à cet établissement.</p>{r.supporters.length>0&&<p>{r.supporters.map((s:Row)=>s.abbreviated).join(', ')}</p>}<QuickSupport id={id} onSupported={data.refresh}/><p><a href="/correction">Signaler un problème</a></p></aside></div>
    <h2>Associations qui soutiennent la doléance</h2>
    {r.positions.some((p:Row)=>p.stance==='supports')?<ul>{r.positions.filter((p:Row)=>p.stance==='supports').map((p:Row)=><li key={p.id}>{p.name}</li>)}</ul>:<p>Aucun soutien associatif enregistré.</p>}
    <h2>Positions des associations</h2>{r.positions.length?r.positions.map((p:Row)=><div className="listline" key={p.id}><strong>{p.name}</strong><span>{stance[p.stance]} {p.changed_at&&'· '+dateLabel(p.changed_at)}</span>{p.comment&&<p>{p.comment}</p>}</div>):<p>Aucune association référencée pour cet établissement.</p>}
    <h2>Chronologie</h2>{r.actions.length?r.actions.map((a:Row,i:number)=><article className="listline" key={i}><strong>{a.type} · {a.organization}</strong><span>{dateLabel(a.date)} · {a.state} {a.deadline&&'· échéance '+dateLabel(a.deadline)}</span><p>{a.body}</p>{a.source&&<a href={a.source}>Source</a>}</article>):<p>Aucune action publiée.</p>}</Page>}</Load>;
}
export function SupportPage() {
  const dossier=new URLSearchParams(location.search).get('dossier')??'';
  if(!/^[a-f0-9-]{36}$/.test(dossier)) return <Page title="Soutenir une doléance"><a href="/doleances">Consulter les doléances</a></Page>;
  return <SupportCase id={dossier}/>;
}
function SupportCase({id}:{id:string}) {
  const data=useData('/cases/'+id);
  return <Page title="Soutien à une doléance"><Load state={data}>{r=><div className="card">
    <h2>{r.title}</h2><QuickSupport id={id}/><p><a href={'/doleances/'+id}>Voir la doléance</a></p>
  </div>}</Load></Page>;
}
function CountryLegalReferences({country,state}:{country:string;state:{data?:Row[];error?:string}}) {
  const references=state.data?.filter(reference=>reference.country===country)??[];
  if(!references.length) return null;
  return <div className="directory-legal">
    <h3>Textes et dossiers parlementaires</h3>
    {references.map(reference=><article key={reference.id}>
      <h4>{reference.title}</h4>
      <p>{reference.scope}</p>
      <div className="buttons">
        <a href={reference.source_url}>{reference.source_label}</a>
        {reference.parliament_url&&<a href={reference.parliament_url}>Dossier parlementaire</a>}
      </div>
    </article>)}
  </div>;
}

export function Directory({id}:{id?:string}){
  const [filter,set]=useState<Row>({});
  const data=useData<Row[]>(id?'/schools/'+id:'/schools');
  const legal=useData<Row[]>('/directory/legal-references');
  const summary=useConfig().summary;
  if(id) return <Load state={data}>{(s:Row)=><Page title={s.name} intro={[s.country,s.city,s.campus].filter(Boolean).join(' · ')}><div className="card"><p><strong>{statuses[s.status]}</strong></p><p>Homologation · {s.accreditation||'À vérifier'}</p><p>Niveaux et classes · {s.levels||'À vérifier'}</p>{s.accreditation_note&&<p>Remarque officielle · {s.accreditation_note}</p>}<p>Année scolaire · {s.school_year||'À vérifier'} · UAI {s.uai||'à vérifier'}</p><p>Dernière vérification · {dateLabel(s.verified_at)}</p><a href={s.source}>{s.accreditation?'Source de l’homologation':'Source de la fiche établissement'}</a>{s.status_source&&<p><a href={s.status_source}>Source du statut de gestion</a></p>}{s.website&&<p><a href={s.website}>Site de l’établissement</a></p>}<h2>Associations de parents d’élèves</h2>{s.associations.length?s.associations.map((a:Row)=><p key={a.id}>{a.name}</p>):<p>Aucune association référencée.</p>}<a href="/correction">Suggérer une correction ou un rattachement</a></div></Page>}</Load>;
  const intro=summary?.schools
    ? `${summary.schools} implantations dans ${summary.countries} pays ou territoires. Statut documenté pour ${summary.statuses} implantations. Données chargées le ${dateLabel(summary.imported_at)}.`
    : 'Annuaire en cours de constitution à partir des sources officielles.';
  return <Page title="Annuaire mondial" intro={intro}>
    <p className="muted">Les décrets, autres textes officiels et dossiers parlementaires sont indiqués par pays lorsqu’une référence pertinente a été trouvée et vérifiée.</p>
    {legal.error&&<p className="muted" role="status">Les références juridiques sont momentanément indisponibles.</p>}
    <Filters values={filter} change={set}/>
    <Load state={data}>{(rows:Row[])=>{
      const fields=[['country','country'],['city','city'],['school','id'],['status','status']];
      const selected=rows.filter(row=>fields.every(([key,column])=>!filter[key]||row[column]===filter[key]));
      if(!selected.length) return <div className="empty">Aucun établissement dans ce périmètre. <a href="/correction">Suggérer un établissement</a>.</div>;
      const countries=new Map<string,Map<string,Row[]>>();
      for(const school of selected) {
        if(!countries.has(school.country)) countries.set(school.country,new Map());
        const cities=countries.get(school.country)!;
        if(!cities.has(school.city)) cities.set(school.city,[]);
        cities.get(school.city)!.push(school);
      }
      return <div className="directory">{[...countries].map(([country,cities])=><section className="card directory-country" key={country}>
        <h2>{country}</h2>
        <CountryLegalReferences country={country} state={legal}/>
        {[...cities].map(([city,schools])=><div className="directory-city" key={city}>
          <h3>{city}</h3>
          <ul>{schools.map(s=><li key={s.id}>
            <a href={'/annuaire/'+s.id}>{s.name}{s.campus?' · '+s.campus:''}</a>
            <span className="tag">{statuses[s.status]}</span>
          </li>)}</ul>
        </div>)}
      </section>)}</div>;
    }}</Load>
  </Page>;
}
export function KpiCards({d}:{d:Row}){
  const m=d.metrics;
  const pct=(x:number|null)=>x===null?'Non calculable':new Intl.NumberFormat('fr-FR',{style:'percent',maximumFractionDigits:1}).format(x);
  return <><p className="muted">Calcul au {dateLabel(d.date)} · seuil de suivi de {d.threshold} jours · envois du {dateLabel(d.filters.from)} au {dateLabel(d.filters.to||d.date)} · {d.filters.country||'Tous pays autorisés'}. Les réponses sont comptées jusqu’à la date de calcul.</p>
    {d.masked?<p className="empty">Effectif inférieur au seuil de publication ({d.minimum}).</p>:<><div className="grid three indicators">
      {[
        ['Démarches suivies',m.total],['Démarches par email',m.email],['Demandes de rendez-vous',m.meetings],
        ['Réponse de fond',`${m.answered} / ${m.total} · ${pct(m.responseRate)}`],['Sans réponse déclarée à ce jour',m.waiting],
        ['Délai médian de première réponse',m.medianResponse===null?'Aucun délai disponible':m.medianResponse+' jours'],
        ['Ancienneté médiane des démarches en attente',m.medianWaiting===null?'Aucune attente disponible':m.medianWaiting+' jours'],
        ['Sans réponse de fond après '+d.threshold+' jours',m.pastThreshold],['Relances',m.reminders],
        ['Réponse satisfaisante selon le parent',pct(m.satisfaction)],['Réponses évaluées',`${m.good} satisfaisantes · ${m.bad} non satisfaisantes · ${m.unevaluated} non évaluées`],
        ['Rendez-vous',`${m.accepted} acceptés · ${m.refused} refusés · ${m.held} tenus`],['Appréciation des rendez-vous tenus',`${m.meetingsGood} satisfaisants · ${m.meetingsBad} non satisfaisants`]
      ].map(([label,value])=><div className="card" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><p className="muted">Dernière actualisation · {dateLabel(m.updated)}. Le seuil est un repère de suivi. Les indicateurs portent sur les démarches recensées ici.</p></>}
  </>;
}
export function Outreach(){
  const cfg=useConfig();
  const [filter,set]=useState<Row>({});
  const stats=useData('/kpis?'+query(filter)), items=useData('/outreach?'+query(filter));
  return <Page title="Démarches et indicateurs" intro="Demandes de rendez-vous, emails, relances et réponses déclarées par les familles."><Filters values={filter} change={set} kpi/><Load state={stats}>{d=><KpiCards d={d}/>}</Load><h2>Démarches publiées</h2><Load state={items}>{(rows:Row[])=>rows.length?<div className="tablewrap"><table><thead><tr><th>Établissement</th><th>Démarche</th><th>Nature / canal</th><th>Destinataire institutionnel</th><th>Date d’envoi</th><th>Première réponse de fond</th><th>Délai / attente</th><th>Appréciation du parent</th><th>Rendez-vous</th><th>Dernière actualisation</th></tr></thead><tbody>{rows.map(r=>{
    const s=r.snapshot?JSON.parse(r.snapshot):{};
    const delay=s.first?(Date.parse(s.first)-Date.parse(s.sent))/86400000:null;
    return <tr key={r.id}><td>{r.school} · {r.city} · {r.country}</td><td><strong>{r.title}</strong><p>{r.body}</p><p className="preline">{r.details}</p></td><td>{nature[r.nature]??cfg.natures?.[r.nature]??r.nature} · {channels[r.channel]}</td><td>{s.recipient||'—'}</td><td>{dateLabel(s.sent)}</td><td>{dateLabel(s.first)}</td><td>{delay!==null?delay+' jours':'Sans réponse de fond à la validation'}</td><td>{s.first?ratings[s.rating??'pending']:'—'}</td><td>{s.meeting?meetings[s.meeting]:'—'} {s.held&&dateLabel(s.held)}</td><td>{dateLabel(r.updated_at)}</td></tr>;
  })}</tbody></table></div>:<p className="empty">Aucune démarche détaillée publiée dans ce périmètre.</p>}</Load></Page>;
}
export function Editorial({page}:{page:string}){
  const cfg=useConfig();
  const sections:Record<string,[string,string[]]>={
    methode:['Méthode de vérification',['La connexion par WhatsApp confirme que vous contrôlez le numéro. L’équipe vérifie ensuite votre lien avec l’établissement par un canal de confiance ou, si nécessaire, par un justificatif minimal expurgé.','L’équipe consigne séparément la confirmation du contact, la qualité de parent et la recevabilité. Une vérification du parent ne certifie pas chaque fait déclaré.','Retrouvez vos demandes dans Mon suivi en vous reconnectant avec le même numéro WhatsApp. Pour rattacher un ancien suivi, ouvrez d’abord le lien personnel transmis par l’équipe.']],
    charte:['Charte de publication',['Décrivez les faits, les dates, les démarches et la réponse attendue. Distinguez témoignages, faits documentés, demandes et réponses. Vous pouvez critiquer une décision ou un fonctionnement.','Évitez les noms d’enfants, les coordonnées de tiers et les informations identifiantes inutiles. L’équipe prépare une version expurgée et vérifie votre accord avant publication.','Les nouveaux faits ou les changements importants d’une version publique passent par une nouvelle approbation. Vous pouvez demander une correction ou un retrait.']],
    confidentialite:['Confidentialité',['Responsable du traitement · '+(cfg.publisher||'éditeur à renseigner avant l’ouverture publique')+'.','Nous utilisons les informations pour vérifier les dépôts, rendre le suivi possible, modérer les contenus et produire les indicateurs autorisés. Les adresses From, To et CC restent privées. Les associations et observateurs que vous avez autorisés peuvent consulter en privé votre prénom, votre nom et votre numéro WhatsApp selon vos choix de partage pour cette doléance. Si vous autorisez la publication au dépôt, votre prénom peut être affiché sur la fiche après validation. Votre nom de famille et votre numéro WhatsApp demeurent privés. Le prénom, le nom et la classe d’un enfant sont facultatifs et accessibles uniquement à l’auteur du dossier et à l’équipe habilitée.','L’équipe, les destinataires habilités choisis et le public accèdent aux versions correspondant à leurs droits. Cloudflare héberge le service et fournit Turnstile pour la protection contre les robots. WhatsApp (Meta) et AuthAction interviennent dans la vérification du numéro utilisé pour vous connecter. Le traitement peut impliquer plusieurs juridictions.', 'Les coordonnées des contacts non vérifiés sont nettoyées après '+(cfg.retention??365)+' jours. Les autres données sont traitées selon la politique de conservation de l’éditeur.', 'Les accès peuvent être retirés. Un retrait bloque les consultations futures sur la plateforme. Les copies déjà consultées ou rendues publiques peuvent subsister. Pour exercer vos droits, demandez à parler en privé à l’équipe via la communauté WhatsApp.']],
    'mentions-legales':['Mentions légales',[disclaimer,'Éditeur · '+(cfg.publisher||'Parents indépendants pour les parents')+'.','Hébergement · Cloudflare Workers et Cloudflare D1. Domaine · aefe-parlonsvrai.org.']]
  };
  const [title,paragraphs]=sections[page];
  return <Page title={title}><div className="prose">{paragraphs.map(p=><p key={p}>{p}</p>)}<WhatsApp>Contacter l’équipe via la communauté WhatsApp</WhatsApp></div></Page>;
}
export function Correction(){
  return <Page title="Contacter l’équipe sur WhatsApp" intro="Pour signaler un contenu, demander une correction ou un retrait, ou proposer un ajout à l’annuaire, rejoignez notre communauté.">
    <div className="card contact-community">
      <div>
        <p>Demandez à parler à un membre de l’équipe. Communiquez en privé les références de dossier, coordonnées et documents utiles.</p>
        <WhatsApp button/>
      </div>
      <WhatsAppQr/>
    </div>
  </Page>;
}
