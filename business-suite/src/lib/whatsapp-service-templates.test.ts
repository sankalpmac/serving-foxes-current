import { describe, it, expect } from 'vitest';
import { approvedServiceTemplates, memberDefaultServiceTemplate, serviceLetterTemplates, selectedWhatsAppConfig, WHATSAPP_SERVICE_TEMPLATES, WHATSAPP_FOLLOW_UP_TEMPLATES, selectableWhatsAppTemplates, isSelectableWhatsAppTemplate, requiresFundingAmount } from './whatsapp-service-templates';
import { templateParameters, whatsappTemplateValues, type WhatsAppTemplate } from './whatsapp';

describe('service WhatsApp selection', () => {
  for (const stage of ['value', 'objection', 'urgency', 'breakup']) {
    it(`makes the ${stage} follow-up selectable with first name, company and member, without an amount`, () => {
      const name = `sf_funding_${stage}_v1`;
      const template: WhatsAppTemplate = { name, language:'en_GB', status:'APPROVED', components:[{type:'BODY',text:'Hi {{1}}, funding for {{2}}. Regards {{3}}.'}] };
      expect(isSelectableWhatsAppTemplate(name)).toBe(true);
      expect(selectableWhatsAppTemplates([template])).toEqual([template]);
      const config = selectedWhatsAppConfig({template:null,parameters:[],serviceTemplates:[template]}, {templateName:name});
      const lead = {full_name:'Darren Jones',company:'SF Ltd'};
      const rendered = templateParameters(template,whatsappTemplateValues(config?.parameters??[],{},lead,'Alex Jones'),lead,'Alex Jones');
      expect(rendered.components[0]?.parameters.map(p=>p.text)).toEqual(['Darren','SF Ltd','Alex Jones']);
      expect(requiresFundingAmount(config?.parameters??[])).toBe(false);
      expect(selectedWhatsAppConfig({template:null,parameters:[],serviceTemplates:[]},{templateName:name})?.template).toBeNull();
      expect(() => templateParameters({...template,status:'PENDING'},['Darren','SF Ltd','Alex Jones'],lead,'Alex Jones')).toThrow();
    });
  }
  it('keeps service defaults and rejects unrelated templates', () => {
    expect(WHATSAPP_FOLLOW_UP_TEMPLATES).toHaveLength(4);
    expect(isSelectableWhatsAppTemplate('unrelated_template')).toBe(false);
    expect(memberDefaultServiceTemplate(WHATSAPP_FOLLOW_UP_TEMPLATES.map(t=>({...t,language:'en_GB',status:'APPROVED',components:[]})),false)).toBeUndefined();
  });
  it('defaults members to an approved service letter, never a legacy or pending template', () => {
    const templates:WhatsAppTemplate[]=[{name:'legacy',language:'en_GB',status:'APPROVED',components:[]},{name:'sf_business_funding_letter',language:'en_GB',status:'PENDING',components:[]},{name:'sf_cash_flow_funding_letter',language:'en_GB',status:'APPROVED',components:[]}];
    expect(memberDefaultServiceTemplate(templates,false)).toBe('sf_cash_flow_funding_letter');
    expect(memberDefaultServiceTemplate(templates,true)).toBeUndefined();
    expect(memberDefaultServiceTemplate(templates.slice(0,2),false)).toBeUndefined();
  });
  it('exposes all five services only when approved on the selected account', () => {
    const templates = WHATSAPP_SERVICE_TEMPLATES.map(t => ({ name:t.name, language:'en_GB', status:'APPROVED', components:[] }));
    expect(approvedServiceTemplates(templates)).toHaveLength(5);
    expect(approvedServiceTemplates(templates.map(t=>({...t,status:'PENDING'})))).toEqual([]);
    expect(approvedServiceTemplates([])).toEqual([]);
  });
  it('uses first name and per-message amount for every service', () => {
    for (const option of WHATSAPP_SERVICE_TEMPLATES) {
    const template:WhatsAppTemplate={name:option.name,language:'en_GB',status:'APPROVED',components:[{type:'BODY',text:'Dear {{1}}, amount £{{2}}.'}]};
    const config=selectedWhatsAppConfig({template:null,parameters:[],serviceTemplates:[template]}, {templateName:template.name});
    expect(config?.template).toBe(template);
    const lead={full_name:'Darren Jones',company:'SF Ltd'};
    const values=whatsappTemplateValues(config?.parameters??[],{amount:'40000'},lead,'Admin');
    expect(values).toEqual(['Darren','40,000']);
    expect(whatsappTemplateValues(config?.parameters??[],{amount:'25000'},lead,'Admin')).toEqual(['Darren','25,000']);
    expect(() => whatsappTemplateValues(config?.parameters??[],{},lead,'Admin')).toThrow();
    expect(requiresFundingAmount(config?.parameters??[])).toBe(true);
    expect(requiresFundingAmount(['{funding_amount}'])).toBe(true);
    }
  });
  it('exposes pending letters for review without allowing template sending', () => {
    const template:WhatsAppTemplate={name:'sf_business_funding_letter',language:'en_GB',status:'PENDING',components:[]};
    expect(serviceLetterTemplates([template])).toEqual([template]);
    expect(approvedServiceTemplates([template])).toEqual([]);
    expect(() => templateParameters(template,['Darren','40,000'],{},'Admin')).toThrow();
  });
  it('does not fall back to another account or template when the selected service is absent', () => {
    expect(selectedWhatsAppConfig({template:null,parameters:[],serviceTemplates:[]},{templateName:'sf_business_energy_letter'})?.template).toBeNull();
  });
});