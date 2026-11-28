import { z } from 'zod';
import { createRemoteJWKSet,jwtVerify } from 'jose';
import { bytes,digest } from './security';

export interface AuthActionConfig {
  AUTHACTION_DOMAIN?: string;
  AUTHACTION_CLIENT_ID?: string;
  AUTHACTION_WHATSAPP_ONLY?: string;
}

export const hostedCallback='/api/auth/whatsapp/callback';

export class AuthActionError extends Error {
  constructor(readonly operation:'token'|'oidc'|'userinfo'|'identity',readonly reason:number|'network'|'format'|'phone'|'nonce'|'subject') {
    super('AuthAction indisponible.');
  }
}

const profile=z.object({
  sub:z.string().min(1).max(200),
  name:z.string().max(200).optional(),
  phone_number:z.string().optional(),
  phone_number_verified:z.boolean().optional()
});

export function authAction(config:AuthActionConfig) {
  const domain=config.AUTHACTION_DOMAIN?.trim().toLowerCase();
  const clientId=config.AUTHACTION_CLIENT_ID?.trim();
  if(!domain || !/^[a-z0-9-]+\.[a-z0-9-]+\.authaction\.com$/.test(domain) ||
    !clientId || !/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) return null;
  const origin='https://'+domain;
  const jwks=createRemoteJWKSet(new URL('/.well-known/jwks.json',origin),{timeoutDuration:8000});

  async function request<T>(operation:'token'|'userinfo',path:string,schema:z.ZodType<T>,init:RequestInit):Promise<T> {
    let response:Response;
    try {
      response=await fetch(origin+path,{...init,redirect:'manual',signal:AbortSignal.timeout(8000)});
    } catch {
      throw new AuthActionError(operation,'network');
    }
    if(!response.ok) throw new AuthActionError(operation,response.status);
    try {
      return schema.parse(await response.json());
    } catch {
      throw new AuthActionError(operation,'format');
    }
  }

  return {
    domain,
    async authorize(redirect:string,state:string,verifier:string) {
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(verifier)));
      const challenge=btoa(String.fromCharCode(...hash)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
      const params=new URLSearchParams({
        client_id:clientId, redirect_uri:redirect, response_type:'code',
        scope:'openid profile', state, nonce:await digest('oidc:'+state), code_challenge:challenge, code_challenge_method:'S256',
        ui_locales:'fr', prompt:'login'
      });
      return origin+'/oauth2/authorize?'+params;
    },
    async identity(redirect:string,code:string,verifier:string,state:string) {
      const grant=await request('token','/oauth2/token',z.object({access_token:z.string().min(1),id_token:z.string().min(1)}),{
        method:'POST',body:new URLSearchParams({
          grant_type:'authorization_code',client_id:clientId,redirect_uri:redirect,code,code_verifier:verifier
        })
      });
      let claims;
      try {
        ({payload:claims}=await jwtVerify(grant.id_token,jwks,{
          issuer:origin+'/',audience:clientId,algorithms:['RS256'],requiredClaims:['sub','exp','iat','nonce'],maxTokenAge:600
        }));
        if((claims.azp!==undefined&&claims.azp!==clientId) ||
          (Array.isArray(claims.aud)&&claims.aud.length>1&&claims.azp!==clientId)) throw new Error();
      } catch {
        throw new AuthActionError('oidc','format');
      }
      if(claims.nonce!==await digest('oidc:'+state)) throw new AuthActionError('oidc','nonce');
      const data=await request('userinfo','/oauth2/user',profile,{
        headers:{Authorization:'Bearer '+grant.access_token}
      });
      if(data.sub!==claims.sub) throw new AuthActionError('userinfo','subject');
      // AuthAction documents E.164 usernames for WhatsApp identities. This fallback
      // requires a tenant where WhatsApp alone provisions and authenticates users.
      const number=data.phone_number_verified===true ? data.phone_number :
        config.AUTHACTION_WHATSAPP_ONLY==='true'&&typeof claims.username==='string'?claims.username:undefined;
      if(!number||!/^\+[1-9]\d{6,14}$/.test(number)) throw new AuthActionError('identity','phone');
      return {userId:data.sub,phoneNumber:number,name:data.name};
    }
  };
}
