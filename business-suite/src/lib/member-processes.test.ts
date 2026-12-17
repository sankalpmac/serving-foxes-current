import { describe, expect, it } from 'vitest';
import { selectedMemberProcesses, type MemberProcessRow } from './member-processes';
const rows:MemberProcessRow[]=[
  {member_id:'a',process:'energy',active:true,outbound_active:false,channel_focus:'both'},
  {member_id:'a',process:'funding',active:false,outbound_active:true,channel_focus:'both'},
  {member_id:'b',process:'card_terminals',active:true,outbound_active:true,channel_focus:'both'},
];
describe('Admin-selected member process tracks',()=>{
  it('keeps inbound and outbound process selections separate',()=>{
    expect(selectedMemberProcesses(rows,'a','inbound')).toEqual(['energy']);
    expect(selectedMemberProcesses(rows,'a','outbound')).toEqual(['funding']);
  });
  it('never includes another member’s processes',()=>expect(selectedMemberProcesses(rows,'a','outbound')).not.toContain('card_terminals'));
  it('shows no processes before Admin selects any',()=>expect(selectedMemberProcesses(rows,'c','inbound')).toEqual([]));
});