import { describe, expect, it } from 'vitest';
const url=process.env['FOLLOWUP_TEST_URL'];
const key=process.env['FOLLOWUP_TEST_KEY'];
const token=process.env['FOLLOWUP_TEST_TOKEN'];
const lead=process.env['FOLLOWUP_TEST_LEAD'];
describe.skipIf(!url||!key||!token||!lead)('follow-up date engagement rule',()=>{
  async function rest(path:string,init:RequestInit){
    if(!url||!key||!token)throw Error('Authenticated test configuration required');
    return fetch(`${url}/rest/v1/${path}`,{...init,headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json',...(init.headers??{})}});
  }
  const inHours=(h:number)=>new Date(Date.now()+h*3600_000).toISOString();
  it('blocks a member moving a follow-up beyond 24 hours without engagement',async()=>{
    const result=await rest(`leads?id=eq.${lead}`,{method:'PATCH',body:JSON.stringify({follow_up_at:inHours(72)})});
    expect(result.status).toBe(400);
    expect(await result.text()).toContain('next 24 hours');
  });
  it('allows a member moving a follow-up within the next 24 hours',async()=>{
    const result=await rest(`leads?id=eq.${lead}`,{method:'PATCH',body:JSON.stringify({follow_up_at:inHours(12)})});
    expect(result.status).toBeLessThan(300);
  });
  it('engagement check answers false for a lead without talks',async()=>{
    const result=await rest('rpc/lead_follow_up_engaged',{method:'POST',body:JSON.stringify({p_lead:lead})});
    expect(result.status).toBe(200);
    expect(await result.json()).toBe(false);
  });
});
