import {describe,it,expect} from 'vitest';
import {savedEmailContext,emailContextSchema} from './email-context';
describe('First email details',()=>{
 const first={first_name:'Sam',name:'Sam Smith',company:'Original Ltd',website:'example.com',caller_name:'Alex'};
 it('keeps the first company and member after lead details change',()=>expect(savedEmailContext(first,{company:'Changed Ltd',caller_name:'New member'})).toEqual(first));
 it('accepts edited company and member details',()=>expect(emailContextSchema.parse({...first,company:'Edited Ltd',caller_name:'Taylor'})).toMatchObject({company:'Edited Ltd',caller_name:'Taylor'}));
 it('rejects multiline member names',()=>expect(emailContextSchema.safeParse({...first,caller_name:'Alex\nInjected'}).success).toBe(false));
});