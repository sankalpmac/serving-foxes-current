export type PerformanceRecordKind = "real" | "assigned" | "to_call" | "called" | "connected" | "interested" | "logged" | "callbacks";

export const PERFORMANCE_RECORD_TITLES: Record<PerformanceRecordKind, string> = {
  real: "Real calls", assigned: "Assigned", to_call: "To call", called: "Called leads",
  connected: "Connected", interested: "Interested", logged: "Outcomes logged", callbacks: "Callbacks",
};

export function usesCallerHistory(kind: PerformanceRecordKind): boolean {
  return kind === "called" || kind === "connected" || kind === "interested";
}

// Assignment queues remain separate from recorded caller activity.
export function performanceLeadFilter(kind: PerformanceRecordKind) {
  switch (kind) {
    case "to_call": return { nulls: ["last_called_at", "last_call_outcome"] };
    case "called": return { or: "last_called_at.not.is.null,last_call_outcome.not.is.null" };
    case "connected": return { outcomes: ["interested", "not interested", "callback"] };
    case "interested": return { outcomes: ["interested"] };
    case "callbacks": return { outcomes: ["callback"] };
    default: return {};
  }
}