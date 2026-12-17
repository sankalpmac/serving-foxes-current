import { describe, expect, it } from "vitest";
import { performanceLeadFilter, usesCallerHistory } from "./performance-records";

describe("Performance lead drilldowns match their counters", () => {
  it("routes called, connected and interested activity to original caller history", () => {
    expect(["called", "connected", "interested"].map(kind => usesCallerHistory(kind as "called" | "connected" | "interested"))).toEqual([true, true, true]);
    expect(usesCallerHistory("assigned")).toBe(false);
    expect(usesCallerHistory("callbacks")).toBe(false);
  });
  it("To call excludes both dated calls and recorded outcomes", () => {
    expect(performanceLeadFilter("to_call").nulls).toEqual(["last_called_at", "last_call_outcome"]);
  });
  it("Called includes a call date OR an outcome", () => {
    expect(performanceLeadFilter("called").or).toBe("last_called_at.not.is.null,last_call_outcome.not.is.null");
  });
  it("Connected includes the three connected outcomes", () => {
    expect(performanceLeadFilter("connected").outcomes).toEqual(["interested", "not interested", "callback"]);
  });
  it("Interested excludes other outcomes", () => {
    expect(performanceLeadFilter("interested").outcomes).toEqual(["interested"]);
  });
  it("Assigned does not impose an outcome filter", () => {
    expect(performanceLeadFilter("assigned")).toEqual({});
  });
  it("Callbacks shows only current callback prospects", () => {
    expect(performanceLeadFilter("callbacks").outcomes).toEqual(["callback"]);
  });
});