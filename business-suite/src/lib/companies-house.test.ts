import { describe, expect, it } from 'vitest';
import { CH_DIRECTORS_BATCH, CH_ENRICH_BATCH, CH_NEW_DAYS, CH_PAGE_SIZE, CH_STREAM_MS, directorContact, ownWebsite, sameDomainContact, ukPhone, websiteContacts, activeOtherCompanies, readDirectorOfficers, websiteVerification, verificationPages, matchedOfficerPaths, orderOtherCompanies, chErrorRetryable, type DirectorOfficer } from './companies-house';
import { canAccess, type AppRole } from './roles';
describe('Companies House rules', () => {
  it('non-admin feed access requires an explicit Admin grant', () => { const roles:AppRole[]=['admin','senior_consultant','hr_consultant','member'];expect(roles.map(r => canAccess(r,'new-companies'))).toEqual([true,false,false,false]);expect(roles.map(r => canAccess(r,'new-companies',true))).toEqual([true,true,true,true]); });
  it('reads the stream for 45 seconds', () => expect(CH_STREAM_MS).toBe(45000));
  it('keeps companies incorporated within seven days', () => expect(CH_NEW_DAYS).toBe(7));
  it('checks up to 40 director rows', () => expect(CH_DIRECTORS_BATCH).toBe(40));
  it('enriches at most five per run', () => expect(CH_ENRICH_BATCH).toBe(5));
  it('shows 50 rows per page', () => expect(CH_PAGE_SIZE).toBe(50));
  it('requires every significant name word and excludes directories', () => expect(ownWebsite('Fox River Services LTD', [{url:'https://endole.co.uk/a',title:'Fox River'},{url:'https://fox.com',title:'Fox'},{url:'https://foxriver.co.uk/team',title:'Welcome'}])).toBe('https://foxriver.co.uk'));
  it('rejects social and registry sites', () => expect(ownWebsite('Fox Ltd',[{url:'https://linkedin.com/fox',title:'Fox'},{url:'https://find-and-update.company-information.service.gov.uk/company/fox',title:'Fox'}])).toBeNull());
  it('normalizes UK phones to international format', () => { expect(ukPhone('020 7946 0958')).toBe('+442079460958'); expect(ukPhone('+44 (0)20 7946 0958')).toBe('+442079460958'); });
  it('prefers same-domain emails and skips image names', () => expect(websiteContacts('https://foxriver.co.uk','logo@2x.png help@example.com other@gmail.com', ['mailto:hello@foxriver.co.uk','tel:02079460958'])).toEqual({email:'hello@foxriver.co.uk',phone:'+442079460958'}));
  it('only scrapes same-domain contact links', () => expect(sameDomainContact('https://fox.co.uk',['https://other.co.uk/contact','/contact-us'])).toBe('https://fox.co.uk/contact-us'));
  it('formats surname-first director names', () => expect(directorContact('SMITH, Jane Mary')).toBe('Jane Mary Smith'));
  it('keeps only active unresigned appointments at a different company',()=>{
    const appointment=(company_number:string,company_status:string,resigned_on?:string)=>({appointed_to:{company_number,company_name:'River Ltd',company_status},...(resigned_on?{resigned_on}:{})});
    expect(activeOtherCompanies('1','SMITH, Jane',[appointment('1','active'),appointment('2','active'),appointment('3','dissolved'),appointment('4','active','2020-01-01')])).toEqual([{company_number:'2',company_name:'River Ltd',company_status:'active',director_name:'SMITH, Jane',matched_by:'officer_record'}]);
  });
  it('accepts only Companies House officer appointment paths',()=>expect(readDirectorOfficers([{name:'Jane',appointments_path:'/officers/abc-123/appointments'},{name:'Eve',appointments_path:'https://external.example/appointments'},{name:'Other',appointments_path:'/company/1'}])).toEqual([{name:'Jane',appointments_path:'/officers/abc-123/appointments'}]));
  it.each(['No. 01234567', 'Company number: 1234567', 'Registered: 0123 4567'])('verifies numeric number in %s',text=>expect(websiteVerification(text,'01234567','Fox Ltd')).toBe('company_number'));
  it.each(['901234567','012345678','£901234567.00'])('rejects a number inside longer digits: %s',text=>expect(websiteVerification(text,'01234567','Fox Ltd')).toBeNull());
  it.each(['SC123456','NI012345','OC301234'])('requires the prefix for %s',number=>{expect(websiteVerification(`Number: ${number.toLowerCase()}`,number,'Fox Ltd')).toBe('company_number');expect(websiteVerification(number.slice(2),number,'Fox Ltd')).toBeNull();});
  it('normalizes LTD/LIMITED and ampersands but requires the full legal name',()=>{expect(websiteVerification('Fire & Check UK Limited','01234567','FIRE AND CHECK UK LTD')).toBe('company_name');expect(websiteVerification('Fire and Check UK Ltd','01234567','FIRE & CHECK UK LIMITED')).toBe('company_name');});
  it.each(['Fire Check','Fire Check UK','Fire Check Ltd'])('rejects partial registered name: %s',text=>expect(websiteVerification(text,'01234567','FIRE CHECK UK LTD')).toBeNull());
  it.each([['Fox Public Limited Company','FOX PLC'],['Fox Limited Liability Partnership','FOX LLP']])('normalizes full suffix in %s',(text,name)=>expect(websiteVerification(text,'01234567',name)).toBe('company_name'));
  it('prefers legal, terms, privacy then contact discovery and keeps same-domain links only',()=>expect(verificationPages('https://fox.co.uk',['/about','/contact','/privacy','https://other.co.uk/legal','/terms','/legal'],'')).toEqual(['https://fox.co.uk/legal','https://fox.co.uk/terms','https://fox.co.uk/privacy']));
  it('finds verification pages from link text and limits them to three',()=>expect(verificationPages('https://fox.co.uk',['/about','/cookie'],'[Legal notice](/info) [Contact us](/reach) [Privacy policy](https://evil.co.uk/policy)')).toEqual(['https://fox.co.uk/info','https://fox.co.uk/reach','https://fox.co.uk/about']));
});
describe('director officer record matching', () => {
  const director: DirectorOfficer = { name: 'UPPAL, Gurnaik Singh', appointments_path: '/officers/own/appointments', dob_month: 4, dob_year: 1980 };
  const item = (title = 'Mr Gurnaik Uppal', month = 4, year = 1980, id = 'other') => ({ title, date_of_birth: { month, year }, links: { self: `/officers/${id}/appointments` } });
  it('matches missing middle names with the same first name, surname and DOB', () => expect(matchedOfficerPaths(director, [item()])).toEqual(['/officers/other/appointments']));
  it('matches additional middle names and strips titles/punctuation', () => expect(matchedOfficerPaths(director, [item('DR. UPPAL, Gurnaik Singh James')])).toEqual(['/officers/other/appointments']));
  it('rejects a different birth month', () => expect(matchedOfficerPaths(director, [item(undefined, 5)])).toEqual([]));
  it('rejects a different birth year', () => expect(matchedOfficerPaths(director, [item(undefined, 4, 1981)])).toEqual([]));
  it('rejects a different surname', () => expect(matchedOfficerPaths(director, [item('Gurnaik Singh Smith')])).toEqual([]));
  it('rejects a different first forename', () => expect(matchedOfficerPaths(director, [item('Singh Gurnaik Uppal')])).toEqual([]));
  it('rejects incompatible middle names', () => expect(matchedOfficerPaths(director, [item('Gurnaik James Uppal')])).toEqual([]));
  it('excludes the own record and external appointment links', () => expect(matchedOfficerPaths(director, [item(undefined, 4, 1980, 'own'), { ...item(), links: { self: 'https://evil.example/officers/other/appointments' } }])).toEqual([]));
  it('keeps at most three distinct matched records', () => expect(matchedOfficerPaths(director, ['a','a','b','c','d'].map(id => item(undefined, 4, 1980, id)))).toEqual(['/officers/a/appointments','/officers/b/appointments','/officers/c/appointments']));
  it('skips fallback without a complete DOB', () => { expect(matchedOfficerPaths({ name: director.name, appointments_path: director.appointments_path }, [item()])).toEqual([]); expect(matchedOfficerPaths({ name: director.name, appointments_path: director.appointments_path, dob_month: 4 }, [item()])).toEqual([]); });
  it('prefers own records before fallback and deduplicates company numbers', () => {
    const appointments = [{ appointed_to: { company_number: '2', company_name: 'River Ltd', company_status: 'active' } }];
    const own = activeOtherCompanies('1', 'Jane', appointments);
    const fallback = activeOtherCompanies('1', 'Jane', [...appointments, { appointed_to: { company_number: '3', company_name: 'Fox Ltd', company_status: 'active' } }], 'name_and_dob');
    expect(orderOtherCompanies([...fallback, ...own])).toEqual([own[0], fallback[1]]);
    expect(orderOtherCompanies([...fallback, ...own]).map(c => c.matched_by)).toEqual(['officer_record','name_and_dob']);
  });
});
describe('Companies House bounded error retry rules for both claim types', () => {
  const now = Date.parse('2026-11-14T21:16:00Z');
  it('retries errors older than 30 minutes with fewer than three attempts', () => expect(chErrorRetryable('error', 2, '2026-11-14T20:45:59Z', now)).toBe(true));
  it('does not retry at exactly 30 minutes or more recently', () => { expect(chErrorRetryable('error', 2, '2026-11-14T20:46:00Z', now)).toBe(false); expect(chErrorRetryable('error', 1, '2026-11-14T21:00:00Z', now)).toBe(false); });
  it('does not retry a third failed attempt', () => expect(chErrorRetryable('error', 3, '2026-11-14T20:00:00Z', now)).toBe(false));
  it('does not retry without a check timestamp', () => expect(chErrorRetryable('error', 1, null, now)).toBe(false));
  it('does not recheck terminal statuses through the error rule', () => { for (const status of ['not_qualified','no_phone','done','none','found']) expect(chErrorRetryable(status, 1, '2026-11-14T20:00:00Z', now)).toBe(false); });
});