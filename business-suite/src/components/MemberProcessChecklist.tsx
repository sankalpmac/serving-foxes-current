import { Checkbox } from '@/components/ui/checkbox';
import { PRODUCTS,PRODUCT_LABEL,type Process } from '@/lib/follow-up-engine';
import { selectedMemberProcesses,type MemberProcessRow } from '@/lib/member-processes';

export function MemberProcessChecklist({member,name,direction,rows,disabled,onChange}:{member:string;name:string;direction:'inbound'|'outbound';rows:readonly MemberProcessRow[];disabled:boolean;onChange:(process:Process,active:boolean)=>void}) {
 const selected=selectedMemberProcesses(rows,member,direction);
 return <fieldset className="grid min-w-44 gap-2 py-2"><legend className="sr-only">{direction==='inbound'?'Inbound':'Outbound'} processes for {name}</legend>{PRODUCTS.map(process=><label key={process} className="flex items-center gap-2 whitespace-normal text-xs"><Checkbox aria-label={`${direction==='inbound'?'Inbound':'Outbound'} ${PRODUCT_LABEL[process].replace(' process','')} for ${name}`} checked={selected.includes(process)} disabled={disabled} onCheckedChange={value=>onChange(process,value===true)}/><span>{PRODUCT_LABEL[process].replace(' process','')}</span></label>)}</fieldset>;
}