import { Associations, Thanks } from './associations';
import { createRoot } from 'react-dom/client';
import { Config,Page,WhatsApp,useData } from './common';
import { CaseDetail,Cases,Correction,Directory,Editorial,Home,Outreach,SupportPage } from './public';
import { Access,Deposit,Follow } from './parent';
import { Administration,Professional,SignIn } from './professional';
import './style.css';

const nav=[['/doleances','Doléances'],['/demarches','Démarches & KPI'],['/annuaire','Annuaire mondial'],['/ape','Associations de parents'],['/#finances','Financement']];
function App(){
  const cfg=useData('/config');
  const path=location.pathname.replace(/\/$/,'')||'/';
  const parts=path.split('/');
  const render=()=>{
    if(path==='/')return <Home/>;
    if(path==='/deposer')return <Deposit/>;
    if(path==='/soutenir')return <SupportPage/>;
    if(path==='/doleances')return <Cases/>;
    if(parts[1]==='doleances'&&parts.length===3)return <CaseDetail id={parts[2]}/>;
    if(path==='/ape')return <Associations/>;
    if(path==='/remerciements')return <Thanks/>;
    if(path==='/annuaire')return <Directory/>;
    if(parts[1]==='annuaire'&&parts.length===3)return <Directory id={parts[2]}/>;
    if(path==='/demarches')return <Outreach/>;
    if(path==='/correction')return <Correction/>;
    if(path==='/acces')return <Access/>;
    if(path==='/suivi')return <Follow/>;
    if(path==='/connexion')return <SignIn/>;
    if(path==='/espace')return <Professional/>;
    if(path==='/administration')return <Administration/>;
    if(['methode','charte','confidentialite','mentions-legales'].includes(parts[1]))return <Editorial page={parts[1]}/>;
    return <Page title="Page introuvable"><a href="/">Revenir à l’accueil</a></Page>;
  };
  return <Config.Provider value={cfg.data??{}}>
    <a className="skip" href="#main">Aller au contenu</a>
    <header className="header"><div className="wrap top">
      <a className="brand" href="/"><img src="/logo-header.webp" alt="AEFE — Parlons Vrai" width="1246" height="148"/></a>
      <nav aria-label="Navigation principale">{nav.map(([href,label])=><a key={href} href={href} aria-current={path.startsWith(href)?'page':undefined}>{label}</a>)}</nav>
      <div className="top-actions">
        <a className="button primary" href="/suivi" aria-current={path==='/suivi'?'page':undefined}>Suivi parent</a>
        <a className="button secondary" href="/connexion" aria-current={path==='/connexion'?'page':undefined}>Accès associations et observateurs</a>
      </div>
    </div></header>
    {render()}
    <footer><div className="wrap footer"><div><a className="brand" href="/">AEFE — Parlons Vrai</a><p>Plateforme indépendante, non affiliée à l’AEFE ni aux établissements du réseau.</p></div><nav aria-label="Informations"><a href="/charte">Charte de publication</a><a href="/confidentialite">Confidentialité</a><a href="/mentions-legales">Mentions légales</a><a href="/ape">Associations de parents</a><a href="/remerciements">Remerciements</a><a href="/correction">Correction ou retrait</a><a href="https://github.com/xyz-nobody/aefe-parlonsvrai">Code source sur GitHub</a></nav><nav aria-label="Accès"><a href="/connexion">Connexion des associations et observateurs</a><a href="/suivi">Suivi personnel</a><WhatsApp/></nav></div></footer>
  </Config.Provider>;
}
createRoot(document.getElementById('root')!).render(<App/>);
