import type { WaNumber } from './whatsapp-sender';
import { directNumberHealth } from './whatsapp-account.server';
import { whatsappRequest, whatsappTemplates } from './whatsapp.server';
import { servingFoxesName } from './whatsapp-account';
export type NumberHealth={connected:boolean;tokenValid:boolean|null;subscribed:boolean|null;quality:string;displayName:string;nameMatches:boolean;approvedCount:number|null;error:string|null};
export async function whatsappNumberHealth(n:WaNumber):Promise<NumberHealth>{
  const result:NumberHealth={connected:false,tokenValid:null,subscribed:null,quality:'Unknown',displayName:'',nameMatches:false,approvedCount:null,error:null};
  try{
    if(n.token_secret_name){Object.assign(result,await directNumberHealth(n));}
    else{const p=await whatsappRequest('/phone_number?fields=id,quality_rating,verified_name,status') as unknown as {id?:string;quality_rating?:string;verified_name?:string;status?:string};result.tokenValid=true;result.connected=(!n.phone_number_id||p.id===n.phone_number_id)&&(!p.status||p.status==='CONNECTED');result.quality=p.quality_rating??'Unknown';result.displayName=p.verified_name??'';result.nameMatches=servingFoxesName(result.displayName);result.error='WABA subscription is managed by the existing connector; read-only check unavailable through its gateway.';}
    result.approvedCount=(await whatsappTemplates(n)).filter(t=>t.status==='APPROVED').length;
  }catch(e){result.error=e instanceof Error?e.message:'Account check failed';}
  return result;
}