import { useState } from 'react';
import { api,useConfig,useData } from './common';

function callbackMessage(reason:string|null) {
  switch(reason) {
    case 'phone': return 'AuthAction n’a pas transmis de numéro vérifié. Référence : WA-IDENTITY-TELEPHONE.';
    case 'config': return 'La configuration du Worker est incomplète. Référence : WA-CONFIG.';
    case 'contact-key-missing': return 'La clé de chiffrement manque sur le Worker. Référence : WA-CONTACT-KEY-MISSING.';
    case 'contact-key-format': return 'Le Worker attend une clé de chiffrement de 64 caractères hexadécimaux. Référence : WA-CONTACT-KEY-FORMAT.';
    case 'session': return 'Le site n’a pas pu ouvrir la session. Référence : WA-SESSION.';
    case 'access': return 'Ce compte ne peut pas ouvrir cet espace. Si vous rattachez un ancien suivi, ouvrez d’abord votre lien personnel.';
    case 'retry': return 'La connexion a expiré, a été annulée ou a déjà été utilisée. Réessayez.';
    case 'provider': return 'AuthAction n’a pas pu terminer la connexion. Relancez la connexion pour obtenir une référence détaillée.';
  }
  if(!reason || !/^(token|oidc|userinfo)-(?:[3-5][0-9]{2}|network|format|nonce|subject)$/.test(reason)) return '';
  return `La validation AuthAction a échoué. Référence : WA-${reason.toUpperCase()}.`;
}

export function WhatsAppSignIn() {
  const config=useConfig();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const callbackError=new URLSearchParams(location.search).get('wa_error');
  async function start() {
    setBusy(true);
    setError('');
    try {
      const target=new URL(location.href);
      target.searchParams.delete('wa_error');
      const {authorizationUrl}=await api<{authorizationUrl:string}>('/auth/whatsapp/start',{returnTo:target.pathname+target.search});
      location.assign(authorizationUrl);
    } catch(e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const message=error || (!busy?callbackMessage(callbackError):'');
  return <div className="card form">
    <h2>Se connecter avec WhatsApp</h2>
    {config.whatsappAuth===false&&<p>La connexion WhatsApp sera disponible dès que la configuration du service sera terminée.</p>}
    <p>Vérifiez votre numéro WhatsApp pour accéder au formulaire et à votre suivi.</p>
    <button type="button" className="primary" disabled={busy||!config.whatsappAuth} onClick={()=>void start()}>{busy?'Ouverture d’AuthAction…':'Se connecter avec WhatsApp'}</button>
    {message&&<p className="error" role="alert">{message}</p>}
  </div>;
}

export function QuickSupport({id,onSupported}:{id:string;onSupported?:()=>void}) {
  const config=useConfig();
  const session=useData('/session');
  const status=useData<{supported:boolean}>('/cases/'+id+'/support');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const params=new URLSearchParams(location.search);
  const linked=session.data?.role==='parent'&&session.data?.whatsapp;
  const failure=error||callbackMessage(params.get('wa_error'))||
    (params.get('soutien')==='indisponible'?'Cette doléance n’est plus ouverte au soutien.':'');
  async function support() {
    setBusy(true);setError('');
    try {
      if(linked) {
        await api('/cases/'+id+'/support',{});
        setSaved(true);
        onSupported?.();
      } else {
        const {authorizationUrl}=await api<{authorizationUrl:string}>('/auth/whatsapp/start',{supportRequest:id});
        location.assign(authorizationUrl);
        return;
      }
    } catch(e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  if(saved||status.data?.supported) return <p className="success" role="status">Soutien enregistré. Vous pouvez le retirer depuis <a href="/suivi">votre suivi</a>.</p>;
  return <>
    <button type="button" className="primary" disabled={busy||session.data===undefined||(!linked&&!config.whatsappAuth)} onClick={()=>void support()}>
      {busy?'Validation en cours…':linked?'Je soutiens cette demande':'Soutenir avec WhatsApp'}
    </button>
    {!linked&&<p className="muted">Envoyez le message prérempli dans WhatsApp pour confirmer votre soutien. Votre numéro reste privé.</p>}
    {session.error&&<p className="error" role="alert">{session.error}</p>}
    {failure&&<p className="error" role="alert">{failure}</p>}
  </>;
}
