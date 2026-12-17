import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useWhatsAppConfig } from '@/hooks/useWhatsAppConfig';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { memberDefaultServiceTemplate, selectedWhatsAppConfig, requiresFundingAmount, WHATSAPP_SEND_TEMPLATES } from '@/lib/whatsapp-service-templates';
import { Label } from '@/components/ui/label';
import { templateParameters, whatsappTemplateValues, type WhatsAppSendFields } from '@/lib/whatsapp';

export function WhatsAppTemplateFields({id,value,onChange,disabled,client,agent,leadId,enabled=true}:{enabled?:boolean;leadId?:string | undefined;id:string;value:WhatsAppSendFields;onChange:(value:WhatsAppSendFields)=>void;disabled:boolean;client:string;agent:string}) {
  const saved=useWhatsAppConfig(leadId,enabled);
  const {isAdmin}=useAuth();
  const defaultService=memberDefaultServiceTemplate(saved.data?.serviceTemplates??[],isAdmin);
  useEffect(()=>{if(enabled&&!isAdmin&&!value.templateName&&defaultService)onChange({...value,templateName:defaultService});},[enabled,isAdmin,value,defaultService,onChange]);
  let preview='';
  const config=!isAdmin&&!value.templateName?undefined:selectedWhatsAppConfig(saved.data,value);
  if(config?.template){try{preview=templateParameters(config.template,whatsappTemplateValues(config.parameters,{...value,agentName:agent},{full_name:client,company:config.companyName},agent).map(p=>p==='{company_number}'?config.companyNumber:p),{full_name:client,company:config.companyName},agent).body;}catch{preview=config.template.components.find(c=>c.type==='BODY')?.text??'';if(value.templateName){preview=preview.replaceAll('{{1}}',(value.clientName??client).trim().split(/\s+/)[0]??'[first name]').replaceAll('{{2}}',value.amount?.trim()||'[amount]');}}}
  return <div className="space-y-2">
    <Label htmlFor={`${id}-template`}>WhatsApp template</Label>
    <Select value={value.templateName??(isAdmin?'configured':'')} disabled={disabled||saved.isLoading} onValueChange={name=>onChange({...value,templateName:name==='configured'?undefined:name})}>
      <SelectTrigger id={`${id}-template`}><SelectValue placeholder="Choose a template"/></SelectTrigger>
      <SelectContent>
        {isAdmin?<SelectItem value="configured">{config?.companyLead?'Company confirmation':'Funding confirmation'}</SelectItem>:null}
        {WHATSAPP_SEND_TEMPLATES.filter(option=>saved.data?.serviceTemplates.some(t=>t.name===option.name)).map(option=><SelectItem key={option.name} value={option.name}>{option.label} · {saved.data?.serviceTemplates.find(t=>t.name===option.name)?.status==='APPROVED'?'Meta approved':saved.data?.serviceTemplates.find(t=>t.name===option.name)?.status==='PENDING'?'Awaiting Meta review':'Not approved'}</SelectItem>)}
      </SelectContent>
    </Select>
    {saved.isLoading?<p className="text-sm text-muted-foreground">Loading approved templates…</p>:null}
    {!isAdmin&&!saved.isLoading&&!defaultService?<p className="text-sm text-muted-foreground">No approved service letters are available for this contact.</p>:null}
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor={`${id}-client`}>Client name</Label><Input id={`${id}-client`} value={value.clientName??client} maxLength={100} disabled={disabled} onChange={e=>onChange({...value,clientName:e.target.value})}/></div>
      <div className="space-y-1"><Label htmlFor={`${id}-agent`}>Agent name</Label><Input id={`${id}-agent`} value={agent} readOnly aria-readonly="true"/></div>
    </div>
    {requiresFundingAmount(config?.parameters??[])?<><Label htmlFor={`${id}-amount`}>{value.templateName?'Amount (£)':'Funding amount (£)'}</Label><Input id={`${id}-amount`} inputMode="decimal" value={value.amount??''} disabled={disabled} placeholder="10,000" onChange={e=>onChange({...value,amount:e.target.value})}/></>:null}
    {value.templateName&&config?.template?.status==='PENDING'?<p className="text-sm text-muted-foreground">Awaiting Meta approval · sending unavailable</p>:null}
    {config&&'templateError' in config&&config.templateError?<p role="alert" className="text-sm text-destructive">{config.templateError}</p>:null}
    {config?.companyLead&&!value.templateName&&!/^[A-Z0-9]{8}$/i.test(config.companyNumber)?<p role="alert" className="text-sm text-destructive">A registered company number is needed for this confirmation.</p>:null}
    {saved.error?<p role="alert" className="text-sm text-destructive">{saved.error.message}</p>:null}
    {preview?<p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-primary pl-3 text-sm text-muted-foreground">{preview}</p>:null}
  </div>;
}