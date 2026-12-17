import { afterEach, describe, expect, it, vi } from 'vitest';
import { companyDirectors, enrichCompanies, streamCompanies, firecrawlClient, verifiedCompanyWebsite, directorOtherCompanies } from './companies-house.server';
import { chErrorRetryable, type DirectorOfficer } from './companies-house';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
type Row={company_number?:string;company_name?:string;directors_status?:string;directors_attempts?:number;directors_checked_at?:string|null;director_names?:string[];enrichment_status?:string;timepoint?:number;enrichment_attempts?:number;enrichment_checked_at?:string|null;director_officers?:unknown;other_company_count?:number;other_companies?:unknown;[key:string]:unknown};
function fakeAdmin(initial:Row[]=[]){
  const rows=initial;const settings={enabled:true};const saves:Row[]=[];const pushes:string[]=[];let cursor:Row|undefined;
  const api={from:(table:string)=>{
    let operation='read',value:Row={},selected:string|undefined;
    const chain={select:()=>chain,eq:(_:string,v:string)=>{selected=v;return chain;},is:()=>chain,limit:()=>chain,
      in:(_:string,ids:string[])=>{for(const row of rows)if(ids.includes(String(row.company_number)))Object.assign(row,value);return Promise.resolve({error:null});},
      upsert:(v:Row|Row[])=>{operation='upsert';if(table==='new_companies')saves.push(...(Array.isArray(v)?v:[v]));if(table==='ch_stream_state')cursor=v as Row;return chain;},
      update:(v:Row)=>{operation='update';value=v;return chain;},
      maybeSingle:async()=>({data:table==='ch_feed_settings'?settings:null,error:null}),
      then:(resolve:(v:unknown)=>unknown)=>{if(operation==='update'){const row=rows.find(r=>r.company_number===selected);if(row)Object.assign(row,value);}return Promise.resolve({data:table==='new_companies'?[]:null,error:null,count:saves.length}).then(resolve);}};
    return chain;
  },rpc:async(name:string,args?:{p_number:string})=>{
    if(name==='ch_claim_directors'){const claimed=rows.filter(r=>!r.directors_status||r.directors_status==='pending'||chErrorRetryable(r.directors_status, r.directors_attempts??0,r.directors_checked_at));for(const row of claimed){row.directors_status='error';row.directors_attempts=(row.directors_attempts??0)+1;row.directors_checked_at=new Date().toISOString();}return {data:claimed.map(row=>({...row})),error:null};}
    if(name==='ch_claim_enrichment'){const next=rows.find(r=>r.enrichment_status==='pending'||chErrorRetryable(r.enrichment_status??'',r.enrichment_attempts??0,r.enrichment_checked_at));if(next){next.enrichment_status='error';next.enrichment_attempts=Number(next.enrichment_attempts??0)+1;next.enrichment_checked_at=new Date().toISOString();}return {data:next?[{...next}]:[],error:null};}
    if(name==='ch_push_lead'&&args)pushes.push(args.p_number);
    return {data:'lead-id',error:null};
  }};
  return {admin:api as unknown as SupabaseClient<Database>,settings,rows,saves,pushes,getCursor:()=>cursor};
}
afterEach(()=>vi.unstubAllGlobals());
describe('Companies House processing',()=>{
  it('skips a disabled stream without credentials or external requests',async()=>{const f=fakeAdmin();f.settings.enabled=false;const fetch=vi.fn();vi.stubGlobal('fetch',fetch);expect(await streamCompanies(f.admin,undefined)).toEqual({skipped:true});expect(fetch).not.toHaveBeenCalled();});
  it('saves recent profiles and advances the cursor past irrelevant events',async()=>{
    const f=fakeAdmin();const today=new Date().toISOString().slice(0,10);
    const events=[{resource_kind:'company-profile',event:{timepoint:101},data:{company_number:'12345678',company_name:'Fox River',date_of_creation:today}},{resource_kind:'company-profile',event:{timepoint:102},data:{company_number:'00000000',date_of_creation:'2000-01-01'}},{resource_kind:'other',event:{timepoint:103}}];
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(events.map(e=>JSON.stringify(e)).join('\n')+'\n')));
    const result=await streamCompanies(f.admin,'test-only');expect(result).toMatchObject({seen:3,saved:1,timepoint:103});expect(f.saves.map(r=>r.company_number)).toEqual(['12345678']);expect(f.getCursor()?.timepoint).toBe(103);
  });
  it('keeps active directors, excludes resigned officers and reads subsequent pages',async()=>{
    const f=fakeAdmin([{company_number:'12345678',directors_status:'pending'}]);
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({items:[{name:'SMITH, Jane',officer_role:'director',links:{officer:{appointments:'/officers/jane/appointments'}}},{name:'DOE, John',officer_role:'director',resigned_on:'2020-01-01',links:{officer:{appointments:'/officers/john/appointments'}}}],total_results:3})).mockResolvedValueOnce(Response.json({items:[{name:'RIVER, Alex',officer_role:'corporate-director'}],total_results:3}));vi.stubGlobal('fetch',fetch);
    expect(await companyDirectors(f.admin,'test-only')).toEqual({done:1,none:0,errors:0});expect(f.rows[0]?.director_names).toEqual(['SMITH, Jane','RIVER, Alex']);expect(f.rows[0]?.director_officers).toEqual([{name:'SMITH, Jane',appointments_path:'/officers/jane/appointments'}]);expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('leaves the current and remaining directors pending on 429',async()=>{
    const f=fakeAdmin([{company_number:'1',directors_status:'pending'},{company_number:'2',directors_status:'pending'}]);vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('',{status:429})));
    expect(await companyDirectors(f.admin,'test-only')).toMatchObject({stopped:429});expect(f.rows.map(r=>r.directors_status)).toEqual(['pending','pending']);
  });
  it('sets no directors on 404',async()=>{const f=fakeAdmin([{company_number:'1'}]);vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('',{status:404})));expect(await companyDirectors(f.admin,'test-only')).toMatchObject({none:1});expect(f.rows[0]?.directors_status).toBe('none');});
  it('processes five companies and qualifies own websites without creating phoneless leads',async()=>{
    const f=fakeAdmin(Array.from({length:6},(_,i)=>({company_number:String(i),company_name:'Fox River Ltd',enrichment_status:'pending'})));
    const search=vi.fn().mockResolvedValue([{url:'https://foxriver.example',title:'Fox River'}]);const scrape=vi.fn().mockResolvedValue({markdown:'Fox River Limited',links:[]});
    expect(await enrichCompanies(f.admin,{search,scrape})).toEqual({found:0,noPhone:5,notQualified:0,errors:0});expect(search).toHaveBeenCalledTimes(5);expect(f.rows[0]).toMatchObject({website:'https://foxriver.example',phone:null,email:null,qualified:true,enrichment_status:'no_phone'});expect(f.rows[5]?.enrichment_status).toBe('pending');expect(f.pushes).toEqual([]);
  });
  it('pushes an own-website phone without looking up appointments',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'Fox Ltd',enrichment_status:'pending',director_officers:[{name:'SMITH, Jane',appointments_path:'/officers/jane/appointments'}]}]);
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    await enrichCompanies(f.admin,{search:async()=>[{url:'https://fox.co.uk'}],scrape:async()=>({markdown:'Fox Ltd',links:['tel:02079460958','mailto:hello@fox.co.uk']})},'test-only');
    expect(f.rows[0]).toMatchObject({qualified:true,phone:'+442079460958',email:'hello@fox.co.uk',contact_source:'own_website',contact_company_name:'Fox Ltd',contact_company_number:'1',enrichment_status:'found'});expect(f.pushes).toEqual(['1']);expect(fetch).not.toHaveBeenCalled();
  });
  it('finds a phone from a director other company and records its provenance',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',director_officers:[{name:'SMITH, Jane',appointments_path:'/officers/jane/appointments'}]}]);
    const fetch=vi.fn().mockResolvedValue(Response.json({items:[{appointed_to:{company_number:'2',company_name:'River Ltd',company_status:'active'}}]}));vi.stubGlobal('fetch',fetch);
    const search=vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{url:'https://river.co.uk'}]);
    const scrape=vi.fn().mockResolvedValueOnce({markdown:'Home',links:['/contact']}).mockResolvedValueOnce({markdown:'River Limited hello@river.co.uk',links:['tel:02079460958']});
    expect(await enrichCompanies(f.admin,{search,scrape},'test-only')).toMatchObject({found:1});
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.company-information.service.gov.uk/officers/jane/appointments?items_per_page=50');
    expect(fetch.mock.calls[0]?.[1].headers.Authorization).toBe('Basic '+btoa('test-only:'));
    expect(scrape.mock.calls.map(c=>c[0])).toEqual(['https://river.co.uk','https://river.co.uk/contact']);
    expect(f.rows[0]).toMatchObject({qualified:true,other_company_count:1,website:'https://river.co.uk',phone:'+442079460958',email:'hello@river.co.uk',contact_source:'director_other_company',contact_company_name:'River Ltd',contact_company_number:'2',contact_director_name:'SMITH, Jane',enrichment_status:'found'});expect(f.pushes).toEqual(['1']);
  });
  it('does not qualify a company without its own website or other active appointments',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending'}]);
    expect(await enrichCompanies(f.admin,{search:async()=>[],scrape:vi.fn()})).toMatchObject({notQualified:1});expect(f.rows[0]).toMatchObject({qualified:false,enrichment_status:'not_qualified',other_company_count:0});expect(f.pushes).toEqual([]);
  });
  it('keeps qualified appointment companies and emails even when no phone is found',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',director_officers:[{name:'SMITH, Jane',appointments_path:'/officers/jane/appointments'}]}]);
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({items:[{appointed_to:{company_number:'2',company_name:'River Ltd',company_status:'active'}}]})));
    const search=vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{url:'https://river.co.uk'}]);
    await enrichCompanies(f.admin,{search,scrape:async()=>({markdown:'River Ltd hello@river.co.uk',links:[]})},'test-only');
    expect(f.rows[0]).toMatchObject({qualified:true,enrichment_status:'no_phone',website:'https://river.co.uk',email:'hello@river.co.uk',phone:null,contact_source:null});expect(f.pushes).toEqual([]);
  });
  it('looks up at most two directors, stores ten companies and searches at most three',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',director_officers:['a','b','c'].map(name=>({name,appointments_path:`/officers/${name}/appointments`}))}]);
    const fetch=vi.fn().mockImplementation(async()=>Response.json({items:Array.from({length:12},(_,i)=>({appointed_to:{company_number:String(i+2),company_name:'River Ltd',company_status:'active'}}))}));vi.stubGlobal('fetch',fetch);
    const search=vi.fn().mockResolvedValue([]);
    await enrichCompanies(f.admin,{search,scrape:vi.fn()},'test-only');
    expect(fetch).toHaveBeenCalledTimes(2);expect(search).toHaveBeenCalledTimes(4);expect(f.rows[0]?.other_company_count).toBe(12);expect(f.rows[0]?.other_companies).toHaveLength(10);
  });
  it('stops at the first other website yielding a UK phone',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',director_officers:[{name:'Jane',appointments_path:'/officers/jane/appointments'}]}]);
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({items:['2','3','4'].map(company_number=>({appointed_to:{company_number,company_name:'River Ltd',company_status:'active'}}))})));
    const search=vi.fn().mockResolvedValueOnce([]).mockResolvedValue([{url:'https://river.co.uk'}]);
    await enrichCompanies(f.admin,{search,scrape:async()=>({markdown:'River Ltd',links:['tel:02079460958']})},'test-only');expect(search).toHaveBeenCalledTimes(2);expect(f.rows[0]?.other_company_count).toBe(3);
  });
  it('puts the claim back without consuming an attempt on appointment 429 and stops the run',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',enrichment_attempts:1,director_officers:[{name:'Jane',appointments_path:'/officers/jane/appointments'}]},{company_number:'2',enrichment_status:'pending'}]);
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('',{status:429})));
    const search=vi.fn().mockResolvedValue([]);
    expect(await enrichCompanies(f.admin,{search,scrape:vi.fn()},'test-only')).toMatchObject({stopped:429});expect(f.rows[0]).toMatchObject({enrichment_status:'pending',enrichment_attempts:1,enrichment_checked_at:null});expect(search).toHaveBeenCalledTimes(1);expect(f.rows[1]?.enrichment_status).toBe('pending');
  });
  it.each([402,429])('releases a Firecrawl quota-stopped claim on %s',async status=>{
    const f=fakeAdmin([{company_number:'1',company_name:'Fox Ltd',enrichment_status:'pending',enrichment_attempts:0}]);vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('Quota exceeded',{status})));
    expect(await enrichCompanies(f.admin,firecrawlClient('test-gateway','test-connection'))).toMatchObject({stopped:status});expect(f.rows[0]).toMatchObject({enrichment_status:'pending',enrichment_attempts:0,enrichment_checked_at:null});
  });
  it('rejects unverified sites with contacts and creates no lead',async()=>{
    const f=fakeAdmin([{company_number:'01234567',company_name:'Fire Check UK Ltd',enrichment_status:'pending'}]);
    const scrape=vi.fn().mockResolvedValue({markdown:'Fire Check',links:['tel:02079460958','mailto:wrong@firecheck.co.uk']});
    const search=vi.fn().mockResolvedValue([{url:'https://firecheck.co.uk',title:'Fire Check UK'},{url:'https://firecheck2.co.uk',title:'Fire Check UK'},{url:'https://firecheck3.co.uk',title:'Fire Check UK'}]);
    await enrichCompanies(f.admin,{search,scrape});
    expect(scrape).toHaveBeenCalledTimes(2);expect(f.rows[0]).toMatchObject({qualified:false,website:null,phone:null,email:null,website_verified_by:null,enrichment_status:'not_qualified'});expect(f.pushes).toEqual([]);
  });
  it('tries the second candidate after rejecting the first and records number verification',async()=>{
    const search=vi.fn().mockResolvedValue([{url:'https://fox.co.uk'},{url:'https://foxother.co.uk'}]);
    const scrape=vi.fn().mockResolvedValueOnce({markdown:'Unrelated company',links:['tel:02011112222']}).mockResolvedValueOnce({markdown:'Company number: 0123 4567',links:['tel:02079460958']});
    expect(await verifiedCompanyWebsite({search,scrape},'01234567','Fox Ltd','Fox UK')).toMatchObject({website:'https://foxother.co.uk',phone:'+442079460958',website_verified_by:'company_number',website_verified_url:'https://foxother.co.uk'});
  });
  it('stops verification at a matching legal page and collects contact-page details too',async()=>{
    const search=vi.fn().mockResolvedValue([{url:'https://fox.co.uk'}]);
    const scrape=vi.fn().mockResolvedValueOnce({markdown:'Home',links:['/contact','/privacy','/legal','mailto:home@fox.co.uk']}).mockResolvedValueOnce({markdown:'Registered company 1234567',links:[]}).mockResolvedValueOnce({markdown:'Call us',links:['tel:02079460958']});
    expect(await verifiedCompanyWebsite({search,scrape},'01234567','Fox Ltd','Fox UK')).toMatchObject({phone:'+442079460958',email:'home@fox.co.uk',website_verified_by:'company_number',website_verified_url:'https://fox.co.uk/legal'});
    expect(scrape.mock.calls.map(call=>call[0])).toEqual(['https://fox.co.uk','https://fox.co.uk/legal','https://fox.co.uk/contact']);
  });
  it('rejects unverified director-company contacts while remaining qualified by appointments',async()=>{
    const f=fakeAdmin([{company_number:'01234567',company_name:'New Fox Ltd',enrichment_status:'pending',director_officers:[{name:'Jane',appointments_path:'/officers/jane/appointments'}]}]);
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({items:[{appointed_to:{company_number:'07654321',company_name:'River Ltd',company_status:'active'}}]})));
    const search=vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{url:'https://river.co.uk'}]);
    await enrichCompanies(f.admin,{search,scrape:async()=>({markdown:'River',links:['tel:02079460958','mailto:wrong@river.co.uk']})},'test-only');
    expect(f.rows[0]).toMatchObject({qualified:true,enrichment_status:'no_phone',phone:null,email:null,website:null});expect(f.pushes).toEqual([]);
  });
  it('includes the homepage footer in Firecrawl requests',async()=>{
    const fetch=vi.fn().mockResolvedValue(Response.json({success:true,data:{markdown:'Fox Ltd',links:[]}}));vi.stubGlobal('fetch',fetch);
    await firecrawlClient('test-gateway','test-connection').scrape('https://fox.co.uk');
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toMatchObject({onlyMainContent:false,formats:['markdown','links']});
  });
  it('captures DOB fields while retaining officers without DOB',async()=>{
    const f=fakeAdmin([{company_number:'1',directors_status:'pending'}]);
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({items:[{name:'UPPAL, Gurnaik Singh',officer_role:'director',date_of_birth:{month:4,year:1980},links:{officer:{appointments:'/officers/own/appointments'}}},{name:'SMITH, Jane',officer_role:'director',links:{officer:{appointments:'/officers/jane/appointments'}}}]})));
    await companyDirectors(f.admin,'test-only');
    expect(f.rows[0]?.director_officers).toEqual([{name:'UPPAL, Gurnaik Singh',appointments_path:'/officers/own/appointments',dob_month:4,dob_year:1980},{name:'SMITH, Jane',appointments_path:'/officers/jane/appointments'}]);
  });
  it('uses fallback contacts in the full enrichment flow and prefers the second director own record',async()=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',director_officers:[{name:'UPPAL, Gurnaik Singh',appointments_path:'/officers/own/appointments',dob_month:4,dob_year:1980},{name:'SMITH, Jane',appointments_path:'/officers/jane/appointments'}]}]);
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({items:[]})).mockResolvedValueOnce(Response.json({items:[{title:'Gurnaik Uppal',date_of_birth:{month:4,year:1980},links:{self:'/officers/alternate/appointments'}}]})).mockResolvedValueOnce(Response.json({items:[{appointed_to:{company_number:'2',company_name:'River Ltd',company_status:'active'}}]})).mockResolvedValueOnce(Response.json({items:[{appointed_to:{company_number:'3',company_name:'Other Ltd',company_status:'active'}}]}));vi.stubGlobal('fetch',fetch);
    const search=vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{url:'https://river.co.uk'}]);
    expect(await enrichCompanies(f.admin,{search,scrape:async()=>({markdown:'River Limited',links:['tel:02079460958']})},'test-only')).toMatchObject({found:1,errors:0});
    expect(search.mock.calls.map(call=>call[0])).toEqual(['"New Fox Ltd"  UK','"Other Ltd" UK','"River Ltd" UK']);
    expect(f.rows[0]).toMatchObject({contact_company_number:'2',contact_director_name:'UPPAL, Gurnaik Singh',other_company_count:2,other_companies:[{company_number:'3',matched_by:'officer_record'},{company_number:'2',matched_by:'name_and_dob'}]});expect(f.pushes).toEqual(['1']);
  });
  it('retries old enrichment errors once and leaves exhausted/recent errors untouched',async()=>{
    const old=new Date(Date.now()-31*60_000).toISOString();
    const f=fakeAdmin([{company_number:'1',company_name:'Fox Ltd',enrichment_status:'error',enrichment_attempts:2,enrichment_checked_at:old},{company_number:'2',enrichment_status:'error',enrichment_attempts:3,enrichment_checked_at:old},{company_number:'3',enrichment_status:'error',enrichment_attempts:1,enrichment_checked_at:new Date().toISOString()}]);
    expect(await enrichCompanies(f.admin,{search:async()=>[],scrape:vi.fn()})).toMatchObject({notQualified:1});expect(f.rows[0]).toMatchObject({enrichment_attempts:3,enrichment_status:'not_qualified'});expect(f.rows[1]?.enrichment_attempts).toBe(3);expect(f.rows[2]?.enrichment_attempts).toBe(1);
  });
  it('retries old director errors with a three-attempt guard and refreshes failed timestamps',async()=>{
    const old=new Date(Date.now()-31*60_000).toISOString();const f=fakeAdmin([{company_number:'1',directors_status:'error',directors_attempts:2,directors_checked_at:old},{company_number:'2',directors_status:'error',directors_attempts:3,directors_checked_at:old},{company_number:'3',directors_status:'error',directors_attempts:1,directors_checked_at:new Date().toISOString()}]);
    const fetch=vi.fn().mockResolvedValue(new Response('',{status:500}));vi.stubGlobal('fetch',fetch);
    expect(await companyDirectors(f.admin,'test-only')).toEqual({done:0,none:0,errors:1});expect(fetch).toHaveBeenCalledTimes(1);expect(f.rows[0]).toMatchObject({directors_attempts:3,directors_status:'error'});expect(f.rows[0]?.directors_checked_at).not.toBe(old);
  });
});
describe('director alternate officer record fallback',()=>{
  const director:DirectorOfficer={name:'UPPAL, Gurnaik Singh',appointments_path:'/officers/own/appointments',dob_month:4,dob_year:1980};
  const appointment=(company_number:string)=>({appointed_to:{company_number,company_name:'River Ltd',company_status:'active'}});
  const match=(id:string)=>({title:'Mr Gurnaik Uppal',date_of_birth:{month:4,year:1980},links:{self:`/officers/${id}/appointments`}});
  it('queries forenames surname, fetches only three alternate records and tags/deduplicates companies',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({items:[appointment('2')]})).mockResolvedValueOnce(Response.json({items:['own','a','b','c','d'].map(match)})).mockImplementation(async()=>Response.json({items:[appointment('2'),appointment('3')]}));vi.stubGlobal('fetch',fetch);
    expect(await directorOtherCompanies('1',director,'test-only')).toMatchObject([{company_number:'2',matched_by:'officer_record'},{company_number:'3',matched_by:'name_and_dob'}]);
    expect(fetch.mock.calls.map(call=>call[0])).toEqual(['https://api.company-information.service.gov.uk/officers/own/appointments?items_per_page=50','https://api.company-information.service.gov.uk/search/officers?q=Gurnaik%20Singh%20Uppal&items_per_page=50',...['a','b','c'].map(id=>`https://api.company-information.service.gov.uk/officers/${id}/appointments?items_per_page=50`)]);
  });
  it('does not search without DOB',async()=>{
    const fetch=vi.fn().mockResolvedValue(Response.json({items:[appointment('2')]}));vi.stubGlobal('fetch',fetch);
    expect(await directorOtherCompanies('1',{name:director.name,appointments_path:director.appointments_path},'test-only')).toMatchObject([{company_number:'2',matched_by:'officer_record'}]);expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([400,401,404,500])('skips fallback search HTTP %s without failing the company',async status=>{
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({items:[appointment('2')]})).mockResolvedValueOnce(new Response('',{status}));vi.stubGlobal('fetch',fetch);
    expect(await directorOtherCompanies('1',director,'test-only')).toMatchObject([{company_number:'2',matched_by:'officer_record'}]);
  });
  it('skips a network search failure without losing own appointments',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({items:[appointment('2')]})).mockRejectedValueOnce(new Error('Network failure')));
    expect(await directorOtherCompanies('1',director,'test-only')).toHaveLength(1);
  });
  it.each(['search','alternate'])('releases enrichment claim on 429 from %s',async step=>{
    const f=fakeAdmin([{company_number:'1',company_name:'New Fox Ltd',enrichment_status:'pending',enrichment_attempts:1,director_officers:[director]}]);
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({items:[]}));
    if(step==='alternate')fetch.mockResolvedValueOnce(Response.json({items:[match('a')]}));
    fetch.mockResolvedValueOnce(new Response('',{status:429}));vi.stubGlobal('fetch',fetch);
    expect(await enrichCompanies(f.admin,{search:async()=>[],scrape:vi.fn()},'test-only')).toMatchObject({stopped:429});expect(f.rows[0]).toMatchObject({enrichment_status:'pending',enrichment_attempts:1,enrichment_checked_at:null});
  });
  it('skips a failed alternate appointments response and retains subsequent matches',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({items:[]})).mockResolvedValueOnce(Response.json({items:[match('a'),match('b')]})).mockResolvedValueOnce(new Response('',{status:500})).mockResolvedValueOnce(Response.json({items:[appointment('3')]})));
    expect(await directorOtherCompanies('1',director,'test-only')).toMatchObject([{company_number:'3',matched_by:'name_and_dob'}]);
  });
});