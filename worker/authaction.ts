import { z } from 'zod';

export interface AuthActionConfig {
  AUTHACTION_DOMAIN?: string;
  AUTHACTION_APPLICATION_ID?: string;
  AUTHACTION_M2M_CLIENT_ID?: string;
  AUTHACTION_M2M_CLIENT_SECRET?: string;
}

const transactionSchema=z.object({
  transactionId:z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  webUrl:z.url().refine(value=>{
    const url=new URL(value);
    return url.origin==='https://wa.me' && !url.username && !url.password && /^\/\d+$/.test(url.pathname);
  }),
  expiresAt:z.iso.datetime({offset:true})
});
const statusSchema=z.discriminatedUnion('status',[
  z.object({status:z.literal('pending')}),
  z.object({status:z.literal('expired')}),
  z.object({status:z.literal('verified'),nonce:z.string().min(1).max(512)})
]);
const identitySchema=z.object({
  userId:z.string().min(1).max(200),phoneNumber:z.string().regex(/^\+[1-9]\d{6,14}$/),
  name:z.string().max(200).optional(),verified:z.literal(true)
});

type Operation = 'M2M' | 'transaction' | 'status' | 'verify';

export class AuthActionError extends Error {
  constructor(readonly operation:Operation,readonly reason:number|'network'|'format') {
    super('AuthAction indisponible.');
  }
}

export function authAction(config:AuthActionConfig) {
  const domain=config.AUTHACTION_DOMAIN?.trim().toLowerCase();
  const application=config.AUTHACTION_APPLICATION_ID;
  if(!domain || !/^[a-z0-9-]+\.[a-z0-9-]+\.authaction\.com$/.test(domain) ||
    !application || !/^[A-Za-z0-9_-]{1,128}$/.test(application) ||
    !config.AUTHACTION_M2M_CLIENT_ID || !config.AUTHACTION_M2M_CLIENT_SECRET) return null;
  const origin='https://'+domain;
  async function request<T>(operation:Operation,path:string,schema:z.ZodType<T>,init?:RequestInit):Promise<T> {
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
  async function authorized<T>(operation:'transaction'|'verify',schema:z.ZodType<T>,body?:unknown) {
    const credentials=await request('M2M','/oauth2/m2m/token',z.object({access_token:z.string().min(1)}),{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        client_id:config.AUTHACTION_M2M_CLIENT_ID,client_secret:config.AUTHACTION_M2M_CLIENT_SECRET,
        audience:origin,grant_type:'client_credentials'
      })
    });
    return request(operation,`/api/v1/whatsapp/${application}/${operation}`,schema,{
      method:'POST',headers:{Authorization:'Bearer '+credentials.access_token,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)
    });
  }
  return {
    domain,
    start:()=>authorized('transaction',transactionSchema),
    status:(id:string)=>request('status',`/api/v1/whatsapp-public/${application}/transaction/${encodeURIComponent(id)}/status`,statusSchema),
    verify:(nonce:string)=>authorized('verify',identitySchema,{nonce})
  };
}
