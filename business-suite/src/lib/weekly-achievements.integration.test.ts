import { describe, expect, it } from 'vitest';
const url=process.env['ACHIEVEMENT_TEST_URL'];
const key=process.env['ACHIEVEMENT_TEST_KEY'];
const token=process.env['ACHIEVEMENT_TEST_TOKEN'];
const user=process.env['ACHIEVEMENT_TEST_USER'];
describe.skipIf(!url||!key||!token||!user)('stored weekly achievements',()=>{
  async function rpc(name:string,body:object){
    if(!url||!key||!token)throw Error('Authenticated test configuration required');
    return fetch(`${url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  it.each(['confirm','Confirmed, please proceed','I confirm you can proceed','Please proceed','Go ahead','Yes, go ahead','Please proceed\n> Reply confirm to start your application.'])('counts explicit agreement %s',async input=>{
    const result=await rpc('achievement_confirmation_text',{p_body:input});expect(result.status).toBe(200);expect(await result.json()).toBe(true);
  });
  it.each(['please confirm','I do not confirm','Confirm?','Can you confirm the fee?','Thanks','Yes','Stop','No, please proceed','Thanks\n> Reply confirm to start your application.'])('does not invent agreement from %s',async input=>{
    const result=await rpc('achievement_confirmation_text',{p_body:input});expect(result.status).toBe(200);expect(await result.json()).toBe(false);
  });
  it('returns 28 daily entries for four weeks',async()=>{
    const result=await rpc('weekly_achievements',{p_user:user,p_from:'2026-11-01',p_to:'2026-11-28'});expect(result.status).toBe(200);const days=await result.json() as {day:string}[];expect(days).toHaveLength(28);expect(days[0]?.day).toBe('2026-11-01');expect(days[27]?.day).toBe('2026-11-28');
  });
  it('rejects ranges beyond four weeks in the database',async()=>{const result=await rpc('weekly_achievements',{p_user:user,p_from:'2026-11-01',p_to:'2026-11-29'});expect(result.status).toBe(400);});
  it('stores all three daily targets concretely',async()=>{const result=await rpc('weekly_achievements',{p_user:user,p_from:'2026-11-25',p_to:'2026-11-25'});expect(result.status).toBe(200);const days=await result.json() as object[];expect(days[0]).toMatchObject({interested_target:5,confirmed_target:3,onboarding_target:1});});
});