import { Page } from './common';

const schoolSource='https://www.lycee-descartes.ac.ma/elections-representants-parents-conseil-etablissement-2026-2027/';
const renouveauWhatsApp='https://chat.whatsapp.com/JhJRBCobHWyEEgST9hMX53?s=sw&p=a&iam=2';
const paulCezanneWhatsApp='https://chat.whatsapp.com/JNiuhrMuVEcKboZJEZmmLA?s=cl&p=i&iam=2';
const associations=[
  {name:'Renouveau',description:'Liste de parents d’élèves du lycée Descartes.',logo:'/renouveau-descarte.webp',whatsapp:renouveauWhatsApp},
  {name:'CAPE',description:'Collectifs autonomes de parents d’élèves.',logo:'/cape-descartes.webp'},
  {name:'UCPE',description:'Union des conseils de parents d’élèves.',logo:'/ucpe-descartes.webp'}
];

function AssociationWhatsApp({invite}:{invite?:string}) {
  if(invite) return <p className="association-contact"><a href={invite} rel="noreferrer">Rejoindre le groupe WhatsApp</a></p>;
  return <p className="association-contact"><a href="https://chat.whatsapp.com/whatsapptest">WhatsApp · lien de test</a> <span>(invitation à venir)</span></p>;
}

export function Associations() {
  return <Page title="Associations de parents d’élèves" intro="Les groupes et associations de parents d’élèves à Rabat, au Maroc.">
    <section aria-labelledby="rabat-associations">
      <h2 id="rabat-associations">Maroc · Rabat</h2>
      <h3>Lycée Descartes</h3>
      <div className="grid three">{associations.map(a=><article className="card association-card" key={a.name}>
        <img src={a.logo} alt="" loading="lazy"/>
        <h4>{a.name}</h4>
        <p>{a.description}</p>
        <AssociationWhatsApp invite={a.whatsapp}/>
      </article>)}</div>
      <p className="association-source"><a href={schoolSource}>Listes et documents publiés par le lycée Descartes</a></p>
      <h3>École Paul-Cézanne</h3>
      <div className="grid three">
        <article className="card association-card">
          <img src="/ucpe-descartes.webp" alt="" loading="lazy"/>
          <h4>UCPE</h4>
          <p>Union des conseils de parents d’élèves de l’école Paul-Cézanne.</p>
          <AssociationWhatsApp invite={paulCezanneWhatsApp}/>
        </article>
      </div>
      <p className="association-source"><a href="https://ecole-cezanne.ac.ma/">Site de l’école Paul-Cézanne</a></p>
    </section>
  </Page>;
}

export function Thanks() {
  return <Page title="Remerciements">
    <article className="card association-thanks">
      <img src="/renouveau-descarte.webp" alt="Renouveau"/>
      <div>
        <h2>Merci, Anas</h2>
        <p>Je remercie Anas, du groupe Renouveau, pour son aide dans la création du site AEFE — Parlons Vrai.</p>
        <p>Renouveau est une liste de parents d’élèves du lycée Descartes, à Rabat, au Maroc.</p>
        <AssociationWhatsApp invite={renouveauWhatsApp}/>
        <a href="/ape">Voir les associations et groupes de parents à Rabat</a>
      </div>
    </article>
    <article className="card association-thanks association-source">
      <img src="/ucpe-descartes.webp" alt=""/>
      <div>
        <h2>Merci, Yasmine</h2>
        <p>Merci à Yasmine pour son aide et pour son engagement au sein de l’UCPE auprès des familles de l’école Paul-Cézanne et du lycée Descartes, tous deux à Rabat.</p>
        <AssociationWhatsApp invite={paulCezanneWhatsApp}/>
      </div>
    </article>
  </Page>;
}
