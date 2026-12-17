import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { CH_STREAM_MS, CH_NEW_DAYS, CH_ENRICH_BATCH, ownWebsite, sameDomainContact, websiteContacts, websiteVerification, verificationPages, activeOtherCompanies, readDirectorOfficers, matchedOfficerPaths, orderOtherCompanies, directorContact, type OfficerSearchItem, type DirectorOfficer, type OtherCompany, type Appointment } from './companies-house';
type Admin = SupabaseClient<Database>;
function check(error: { message: string } | null) { if (error) throw new Error(error.message); }
async function enabled(admin: Admin) {
  const initialized=await admin.from('ch_feed_settings').upsert({id:1},{onConflict:'id',ignoreDuplicates:true});check(initialized.error);
  const {data,error} = await admin.from('ch_feed_settings').select('*').eq('id',1).maybeSingle(); check(error);
  return data;
}
export async function streamCompanies(admin: Admin, key: string | undefined) {
  if (!(await enabled(admin))?.enabled) return { skipped: true };
  if (!key) throw new Error('CH_STREAM_KEY secret is not set');
  const {data:state,error} = await admin.from('ch_stream_state').select('timepoint').eq('id',1).maybeSingle(); check(error);
  let timepoint: number | null = state?.timepoint ?? null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CH_STREAM_MS);
  const connect = (tp: number | null) => fetch('https://stream.companieshouse.gov.uk/companies' + (tp ? `?timepoint=${tp}` : ''), {headers:{Authorization:'Basic '+btoa(key+':')},signal:controller.signal});
  let seen=0, saved=0;
  let rows: Database['public']['Tables']['new_companies']['Insert'][] = [];
  const flush = async () => {
    if (rows.length) { const result = await admin.from('new_companies').upsert(rows,{onConflict:'company_number',ignoreDuplicates:true,count:'exact'}); check(result.error); saved+=result.count??0; rows=[]; }
    if (timepoint !== null) { const result = await admin.from('ch_stream_state').upsert({id:1,timepoint,updated_at:new Date().toISOString()}); check(result.error); }
  };
  try {
    let res=await connect(timepoint);
    if(res.status===416){await res.body?.cancel();timepoint=null;res=await connect(null);}
    if(!res.ok||!res.body) { await res.body?.cancel(); throw new Error(`Companies House stream returned ${res.status}`); }
    const cutoff=new Date(Date.now()-CH_NEW_DAYS*86400000).toISOString().slice(0,10);
    const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer='';
    try {
      while(true){
        const {value,done}=await reader.read(); if(done)break;
        buffer+=value;const lines=buffer.split('\n');buffer=lines.pop()??'';
        for(const line of lines){
          if(!line.trim())continue;
          let evt;try{evt=JSON.parse(line);}catch{continue;}
          seen++; if(evt?.event?.timepoint)timepoint=evt.event.timepoint;
          const d=evt?.data;
          if(evt?.resource_kind==='company-profile'&&d?.company_number&&d?.date_of_creation&&d.date_of_creation>=cutoff){
            const a=d.registered_office_address??{};
            rows.push({company_number:d.company_number,company_name:d.company_name??null,company_status:d.company_status??null,company_type:d.type??null,date_of_creation:d.date_of_creation,jurisdiction:d.jurisdiction??null,sic_codes:d.sic_codes??null,address_line_1:a.address_line_1??null,locality:a.locality??null,postal_code:a.postal_code??null,country:a.country??null,registered_office:a,raw:d});
          }
        }
        if(rows.length>=200)await flush();
      }
    } finally { await reader.cancel().catch(()=>{}); }
  } catch(e) { if(!(e instanceof Error&&e.name==='AbortError')) { await flush().catch(()=>{}); throw e; } }
  finally { clearTimeout(timer); }
  await flush();return {seen,saved,timepoint};
}
export async function companyDirectors(admin: Admin, key: string | undefined) {
  if (!(await enabled(admin))?.enabled) return {skipped:true};
  if(!key)throw new Error('CH_REST_KEY secret is not set');
  const {data:rows,error}=await admin.rpc('ch_claim_directors');check(error);
  let done=0,none=0,errors=0;
  for(let i=0;i<(rows??[]).length;i++) {
    const row=rows?.[i];if(!row)continue;
    try {
      const names:string[]=[];const officers:DirectorOfficer[]=[];let start=0;
      while(true) {
        const res=await fetch(`https://api.company-information.service.gov.uk/company/${encodeURIComponent(row.company_number)}/officers?items_per_page=100&start_index=${start}`,{headers:{Authorization:'Basic '+btoa(key+':')},signal:AbortSignal.timeout(12000)});
        if(res.status===429){await res.body?.cancel();for(const unprocessed of (rows??[]).slice(i)){const reset=await admin.from('new_companies').update({directors_status:'pending',directors_attempts:Math.max(0,unprocessed.directors_attempts-1),directors_checked_at:null}).eq('company_number',unprocessed.company_number);check(reset.error);}return {done,none,errors,stopped:429};}
        if(res.status===404){await res.body?.cancel();break;}
        if(!res.ok){await res.body?.cancel();throw new Error(`Officers returned ${res.status}`);}
        const body=await res.json() as {items?:{name:string;officer_role:string;resigned_on?:string;date_of_birth?:{month?:number;year?:number};links?:{officer?:{appointments?:string}}}[];total_results?:number};
        for(const officer of body.items??[])if(officer.officer_role.includes('director')&&!officer.resigned_on){
          names.push(officer.name);
          const path=officer.links?.officer?.appointments;
          if(path&&!officers.some(o=>o.appointments_path===path))officers.push({name:officer.name,appointments_path:path,...(officer.date_of_birth?.month!==undefined?{dob_month:officer.date_of_birth.month}:{}),...(officer.date_of_birth?.year!==undefined?{dob_year:officer.date_of_birth.year}:{})});
        }
        start+=(body.items??[]).length;if(!body.items?.length||start>=(body.total_results??start))break;
      }
      const result=await admin.from('new_companies').update({director_names:[...new Set(names)],director_officers:officers,directors_status:names.length?'done':'none',directors_checked_at:new Date().toISOString()}).eq('company_number',row.company_number);check(result.error);if(names.length)done++;else none++;
    }catch { const result=await admin.from('new_companies').update({directors_status:'error',directors_checked_at:new Date().toISOString()}).eq('company_number',row.company_number);check(result.error);errors++; }
  }
  return {done,none,errors};
}
class FirecrawlError extends Error { constructor(public status:number, public detail:string){super(`Firecrawl returned ${status}: ${detail}`);} }
type Firecrawl = {search:(query:string)=>Promise<{url:string;title?:string}[]>;scrape:(url:string)=>Promise<{markdown:string;links:string[]}>};
export function firecrawlClient(gatewayKey: string | undefined, connectionKey: string | undefined): Firecrawl {
  if(!gatewayKey||!connectionKey)throw new Error('Firecrawl connection is not linked');
  const call=async(path:string,body:object)=>{
    const res=await fetch('https://connector-gateway.lovable.dev/firecrawl/v2/'+path,{method:'POST',headers:{Authorization:'Bearer '+gatewayKey,'X-Connection-Api-Key':connectionKey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    if(!res.ok){const detail=await res.text();console.error('Firecrawl failed',res.status,detail);throw new FirecrawlError(res.status,detail);}
    const result=await res.json();if(result.success===false)throw new FirecrawlError(502,String(result.error??'Request failed'));return result;
  };
  return {search:async query=>(await call('search',{query,limit:5})).data?.web??[],scrape:async url=>{const r=await call('scrape',{url,formats:['markdown','links'],onlyMainContent:false});return {markdown:r.data?.markdown??'',links:r.data?.links??[]};}};
}
class AppointmentsError extends Error { constructor(public status:number){super(`Companies House appointments returned ${status}`);} }
export async function directorOtherCompanies(number: string, director: DirectorOfficer, key: string): Promise<OtherCompany[]> {
  const request = (path: string) => fetch(`https://api.company-information.service.gov.uk${path}`, { headers: { Authorization: 'Basic ' + btoa(key + ':') }, signal: AbortSignal.timeout(12000) });
  const own = await request(`${director.appointments_path}?items_per_page=50`);
  if (!own.ok) { await own.body?.cancel(); throw new AppointmentsError(own.status); }
  const body = await own.json() as { items?: Appointment[] };
  const companies = activeOtherCompanies(number, director.name, body.items ?? []);
  if (!director.dob_month || !director.dob_year) return orderOtherCompanies(companies);
  try {
    const search = await request(`/search/officers?q=${encodeURIComponent(directorContact(director.name))}&items_per_page=50`);
    if (!search.ok) { await search.body?.cancel(); if (search.status === 429) throw new AppointmentsError(429); return orderOtherCompanies(companies); }
    const result = await search.json() as { items?: OfficerSearchItem[] };
    for (const path of matchedOfficerPaths(director, result.items ?? [])) {
      const response = await request(`${path}?items_per_page=50`);
      if (!response.ok) { await response.body?.cancel(); if (response.status === 429) throw new AppointmentsError(429); continue; }
      const appointments = await response.json() as { items?: Appointment[] };
      companies.push(...activeOtherCompanies(number, director.name, appointments.items ?? [], 'name_and_dob'));
    }
  } catch (error) {
    if (error instanceof AppointmentsError && error.status === 429) throw error;
    // An optional search/alternate-record failure must not discard the own-record appointments.
  }
  return orderOtherCompanies(companies);
}
export async function verifiedCompanyWebsite(firecrawl: Firecrawl, number: string, name: string, query: string) {
  const results = await firecrawl.search(query);
  const candidates = [...new Set(results.flatMap(result => { const site = ownWebsite(name, [result]); return site ? [site] : []; }))].slice(0, 2);
  for (const site of candidates) {
    const home = await firecrawl.scrape(site);
    const pages = [{ url: site, ...home }];
    let verifiedBy = websiteVerification(home.markdown, number, name);
    let verifiedUrl = verifiedBy ? site : null;
    if (!verifiedBy) for (const url of verificationPages(site, home.links, home.markdown)) {
      const page = await firecrawl.scrape(url); pages.push({ url, ...page });
      verifiedBy = websiteVerification(page.markdown, number, name);
      if (verifiedBy) { verifiedUrl = url; break; }
    }
    if (!verifiedBy || !verifiedUrl) continue;
    const contact = sameDomainContact(site, home.links, home.markdown);
    if (contact && !pages.some(page => new URL(page.url).href === new URL(contact).href)) pages.push({ url: contact, ...await firecrawl.scrape(contact) });
    return { website: site, ...websiteContacts(site, pages.map(page => page.markdown).join('\n'), pages.flatMap(page => page.links)), website_verified_by: verifiedBy, website_verified_url: verifiedUrl };
  }
  return null;
}
export async function enrichCompanies(admin:Admin,firecrawl:Firecrawl,restKey?:string){
  if(!(await enabled(admin))?.enabled)return {skipped:true};
  // Recover a previously saved website whose atomic lead insertion failed.
  const waiting=await admin.from('new_companies').select('company_number').eq('enrichment_status','found').is('lead_id',null).limit(5);check(waiting.error);
  for(const r of waiting.data??[]){const result=await admin.rpc('ch_push_lead',{p_number:r.company_number});check(result.error);}
  let found=0,noPhone=0,notQualified=0,errors=0;
  for(let i=0;i<CH_ENRICH_BATCH;i++){
    const {data:rows,error}=await admin.rpc('ch_claim_enrichment');check(error);
    const row=rows?.[0];if(!row)break;
    try{
      const own=await verifiedCompanyWebsite(firecrawl,row.company_number,row.company_name??'',`"${row.company_name??''}" ${row.locality??''} UK`);
      let chosen=own;let website=own?.website??null;let contacts:{phone:string|null;email:string|null}={phone:own?.phone??null,email:own?.email??null};
      let source:'own_website'|'director_other_company'|null=null;let contactCompany:OtherCompany|null=null;
      if(contacts.phone)source='own_website';
      let others:OtherCompany[]=[];
      if(!contacts.phone){
        const directors=readDirectorOfficers(row.director_officers).slice(0,2);
        if(directors.length&&!restKey)throw new Error('CH_REST_KEY secret is not set');
        for(const director of directors){
          others.push(...await directorOtherCompanies(row.company_number,director,restKey??''));
        }
        others=orderOtherCompanies(others);
        const saved=await admin.from('new_companies').update({other_companies:others.slice(0,10),other_company_count:others.length,qualified:!!own||others.length>0,website,email:contacts.email}).eq('company_number',row.company_number);check(saved.error);
        for(const other of others.slice(0,3)){
          const result=await verifiedCompanyWebsite(firecrawl,other.company_number,other.company_name,`"${other.company_name}" UK`);
          if(!result)continue;
          if(result.phone){chosen=result;website=result.website;contacts=result;source='director_other_company';contactCompany=other;break;}
          if(!website){chosen=result;website=result.website;contacts=result;}
        }
      }
      const qualified=!!own||others.length>0;
      const status=contacts.phone?'found':qualified?'no_phone':'not_qualified';
      const r=await admin.from('new_companies').update({website,phone:contacts.phone,email:contacts.email,website_verified_by:chosen?.website_verified_by??null,website_verified_url:chosen?.website_verified_url??null,qualified,other_companies:others.slice(0,10),other_company_count:others.length,contact_source:source,contact_company_name:source==='own_website'?row.company_name:contactCompany?.company_name??null,contact_company_number:source==='own_website'?row.company_number:contactCompany?.company_number??null,contact_director_name:contactCompany?.director_name??null,enrichment_status:status}).eq('company_number',row.company_number);check(r.error);
      if(status==='found'){const pushed=await admin.rpc('ch_push_lead',{p_number:row.company_number});check(pushed.error);found++;}else if(qualified)noPhone++;else notQualified++;
    }catch(e){
      errors++;
      if((e instanceof AppointmentsError&&e.status===429)||(e instanceof FirecrawlError&&[402,429].includes(e.status))){
        const reset=await admin.from('new_companies').update({enrichment_status:'pending',enrichment_attempts:Math.max(0,row.enrichment_attempts-1),enrichment_checked_at:null}).eq('company_number',row.company_number);check(reset.error);
        return {found,noPhone,notQualified,errors,stopped:e.status};
      }
      if(e instanceof FirecrawlError)return {found,noPhone,notQualified,errors,stopped:e.status,detail:e.detail};
    }
  }
  return {found,noPhone,notQualified,errors};
}