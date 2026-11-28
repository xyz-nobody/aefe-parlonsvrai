import { useState } from 'react';
import { api,useConfig } from './common';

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

export function WhatsAppSignIn({purpose='parent'}:{purpose?:'parent'|'professional'}) {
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
      const {authorizationUrl}=await api<{authorizationUrl:string}>('/auth/whatsapp/start',{purpose,returnTo:target.pathname+target.search});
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
    <p>{purpose==='professional'?'Utilisez le numéro WhatsApp autorisé par l’équipe.':'Vérifiez votre numéro WhatsApp pour accéder au formulaire et à votre suivi.'}</p>
    <button type="button" className="primary" disabled={busy||!config.whatsappAuth} onClick={()=>void start()}>{busy?'Ouverture d’AuthAction…':'Se connecter avec WhatsApp'}</button>
    {message&&<p className="error" role="alert">{message}</p>}
  </div>;
}
