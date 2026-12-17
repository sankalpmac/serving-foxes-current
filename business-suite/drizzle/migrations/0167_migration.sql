insert into public.email_templates (kind, name, subject, body, owner_id, attachments, outreach_scope)
select kind, 'Funding follow-up 01 (previous)', subject, body, owner_id, attachments, outreach_scope from public.email_templates where id='737c95c5-87ac-46c0-898e-c648f32d252c'
and not exists (select 1 from public.email_templates where name='Funding follow-up 01 (previous)');
update public.email_templates set subject='Your business funding application – Serving Foxes', body='Dear {first_name},

Thank you for choosing Serving Foxes to assist with your business funding application. As discussed on call with our adviser, we will be applying for funding for working capital.

Depending on your business profile and the funding provider''s requirements, additional information may be requested during the assessment process.

Reply confirm to get started for your application.

We look forward to assisting you with your current business requirements.

Kind regards,

Business Funding Team

Serving Foxes

https://servingfoxes.co.uk/

Please see our funding options proposal attached here: https://servingfoxes.blankedge.co/__l5e/assets-v1/81dcdc7b-855c-481d-b71b-71c2ee482217/Serving_Foxes_-_Funding_Options_Proposal.pdf'
where id='737c95c5-87ac-46c0-898e-c648f32d252c';