export function useWorkbookSequence(companyLead: boolean, selected: boolean) {
  return !companyLead && selected;
}

export function companyBankParameters() {
  return ['{client_name}', '{agent_name}', '{company}', '{company_number}'];
}

export function validBankCompanyNumber(value: string) {
  return /^[A-Z0-9]{8}$/i.test(value);
}