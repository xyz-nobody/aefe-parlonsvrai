import { useEffect,useState } from 'react';
import qrcode from 'qrcode-generator';
import { api,Challenge,useConfig } from './common';

type Attempt={webUrl:string;expiresAt:number};

export function WhatsAppSignIn({purpose='parent'}:{purpose?:'parent'|'professional'}) {
  const config=useConfig();
  const [attempt,setAttempt]=useState<Attempt|null>(null);
  const [proof,setProof]=useState(''), [revision,retry]=useState(0);
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  useEffect(()=>{
    if(!attempt) return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function poll() {
      if(!active) return;
      try {
        const answer=await api<{status:string}>('/auth/whatsapp/finish',{});
        if(!active) return;
        if(answer.status==='signed_in') { location.reload();return; }
        if(Date.now()>=attempt!.expiresAt) throw new Error('La connexion a expiré. Relancez-la.');
        timer=setTimeout(()=>void poll(),3000);
      } catch(e) {
        if(active) {setError((e as Error).message);setAttempt(null);}
      }
    }
    timer=setTimeout(()=>void poll(),3000);
    return ()=>{active=false;clearTimeout(timer);};
  },[attempt]);
  async function start() {
    setBusy(true);
    setError('');
    try {setAttempt(await api<Attempt>('/auth/whatsapp/start',{proof,purpose}));}
    catch(e) {setError((e as Error).message);}
    finally {setBusy(false);retry(n=>n+1);}
  }
  let qr:string|undefined;
  if(attempt) {
    const code=qrcode(0,'M');
    code.addData(attempt.webUrl);
    code.make();
    qr=code.createDataURL(4,16);
  }
  return <div className="card form">
    <h2>Se connecter avec WhatsApp</h2>
    {config.whatsappAuth===false?<p>La connexion WhatsApp sera disponible dès que la configuration du service sera terminée.</p>:null}
    {attempt?<><p>Ouvrez WhatsApp ou scannez le code avec votre téléphone. Envoyez le message prérempli depuis le numéro que vous souhaitez utiliser et gardez cette page ouverte.</p>
      <div className="buttons"><a className="button primary" href={attempt.webUrl} target="_blank" rel="noreferrer">Ouvrir WhatsApp</a><button type="button" className="secondary" onClick={()=>setAttempt(null)}>Annuler</button></div>
      <figure className="whatsapp-qr"><img src={qr} width="144" height="144" alt="Code QR temporaire de connexion WhatsApp"/><figcaption>Scannez avec votre téléphone</figcaption></figure>
      <p role="status">En attente de la confirmation sur WhatsApp…</p>
    </>:<>
      <p>{purpose==='professional'?'Utilisez le numéro WhatsApp autorisé par l’équipe.':'Vérifiez votre numéro WhatsApp pour accéder au formulaire et à votre suivi.'}</p>
      {config.whatsappAuth&&<Challenge change={setProof} attempt={revision}/>}
      <button type="button" className="primary" disabled={busy||!config.whatsappAuth||Boolean(config.turnstile&&!proof)} onClick={()=>void start()}>{busy?'Préparation…':'Se connecter avec WhatsApp'}</button>
    </>}
    {error&&<p className="error" role="alert">{error}</p>}
  </div>;
}
