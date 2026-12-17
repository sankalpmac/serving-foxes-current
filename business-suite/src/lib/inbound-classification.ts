export type ReplyClass = 'negative' | 'positive' | 'amber' | 'ignore';
export type Classification = { classification: ReplyClass; confidence: number; method: 'rules' | 'ai' | 'fallback' };
export function hasNegativePhrase(text: string) {
  return /\b(unsubscribe|remove me|stop|not interested|no thanks|no thank you|wrong person|wrong contact|do not contact|don't contact|dont contact|do not send|don't send|dont send|don't email|do not email|leave me alone)\b/i.test(text.replace(/[’‘]/g,"'")) || /^\s*(no|nope)\s*[.!]?\s*$/i.test(text);
}
export function classifyRules(text: string): Classification | null {
  if(hasNegativePhrase(text))return {classification:'negative',confidence:1,method:'rules'};
  if(!text.trim()||/out of (the )?office|automatic reply|auto.?reply|delivery (failed|failure)|undeliverable|mailer.daemon|on (annual )?leave|away from (the )?office/i.test(text))return {classification:'ignore',confidence:1,method:'rules'};
  if(/not sure|tried earlier|maybe|later|help me|will appreciate|how do i|\?/i.test(text))return {classification:'amber',confidence:.9,method:'rules'};
  if(/\b(interested|yes|tell me more|i need it|please call|send (me )?(details|information))\b/i.test(text))return {classification:'positive',confidence:.95,method:'rules'};
  return null;
}
export function resolveClassification(text: string, result: unknown): Classification {
  const rules=classifyRules(text);if(rules)return rules;
  if(result&&typeof result==='object'&&'classification' in result&&'confidence' in result&&['negative','positive','amber','ignore'].includes(String(result.classification))&&typeof result.confidence==='number'&&result.confidence>=.6&&result.confidence<=1)return {classification:result.classification as ReplyClass,confidence:result.confidence,method:'ai'};
  return {classification:'amber',confidence:0,method:'fallback'};
}
export const visibleReply=(classification:string,dismissed=false)=>!dismissed&&['positive','amber'].includes(classification);