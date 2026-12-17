export const fundingAcknowledgement = {
  name: 'sf_funding_request_acknowledged', language: 'en_GB', category: 'UTILITY',
  components: [
    { type: 'BODY', text: 'Hi {{1}}, your funding request of £{{2}} is acknowledged. Kindly confirm that you would like us to proceed by tapping Confirm below.\n\nOnce you confirm, your account manager will help you with the next steps.\n\nServing Foxes', example: { body_text: [['Sarah', '25,000']] } },
    { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirm' }] },
  ],
};
export const fundingConfirmation = {
  name: 'sf_funding_confirmation_received', language: 'en_GB', category: 'UTILITY',
  components: [
    { type: 'BODY', text: "Thanks for your confirmation. I am {{1}}, assigned as your account manager — we received it.\n\nYour company needs to be registered on Companies House. Please confirm your company here and make sure you are the director or a person of authority: https://loaonecloud.netlify.app/\n\nOnce received, we'll start looking for your funding options as little as in an hour.", example: { body_text: [['James']] } },
  ],
};