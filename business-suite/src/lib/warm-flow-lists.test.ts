import { describe, expect, it } from 'vitest';
import { uniqueByLead, visibleInOutboundWarmFlow } from './warm-flow-lists';
import { concernFromButtonId } from './director-confirm';
const item=(lead:string,process:string|null,at:string)=>({lead_id:lead,process,received_at:at,source:'warm_flow_whatsapp'});
describe('Warm Flow lists', () => {
  it.each([['concern_energy','energy'],['concern_bank','account_opening'],['concern_funding','funding']])('%s lands only in the %s list', (button,process) => {
    const chosen=concernFromButtonId(button)!;expect(chosen).toBe(process);
    const list=uniqueByLead([item('L1',chosen,'2026-11-20T10:00:00Z')]);
    for(const p of ['energy','account_opening','funding'])expect(list.filter(i=>i.process===p).length).toBe(p===process?1:0);
  });
  it('never shows the same lead twice', () => {
    const rows=uniqueByLead([item('L1','account_opening','2026-11-20T10:00:00Z'),item('L1','energy','2026-11-20T10:01:00Z'),item('L2','funding','2026-11-20T10:00:00Z')]);
    expect(rows.map(r=>`${r.lead_id}:${r.process}`)).toEqual(['L1:energy','L2:funding']);
  });
  it('a converted lead leaves the outbound Warm Flow list and returns only when moved back', () => {
    expect(visibleInOutboundWarmFlow({converted_inbound_at:null})).toBe(true);
    expect(visibleInOutboundWarmFlow({converted_inbound_at:'2026-11-20T10:00:00Z'})).toBe(false);
  });
});
