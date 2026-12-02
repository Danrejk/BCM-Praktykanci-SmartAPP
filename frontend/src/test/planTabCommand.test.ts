import { describe, expect, it } from "vitest";
import { detectPlanTabSwitchCommand } from "../utils/planTabCommand";

describe("detectPlanTabSwitchCommand", () => {
  it("detects Plan B / rainy-day switch commands", () => {
    expect(detectPlanTabSwitchCommand("pod dachem")).toBe("B");
    expect(detectPlanTabSwitchCommand("pada deszcz")).toBe("B");
    expect(detectPlanTabSwitchCommand("przełącz na plan B")).toBe("B");
    expect(detectPlanTabSwitchCommand("pokaż wariant na deszcz")).toBe("B");
    expect(detectPlanTabSwitchCommand("rain plan")).toBe("B");
  });

  it("detects Plan A switch-back commands", () => {
    expect(detectPlanTabSwitchCommand("plan A")).toBe("A");
    expect(detectPlanTabSwitchCommand("wróć do planu A")).toBe("A");
    expect(detectPlanTabSwitchCommand("pokaż podstawowy plan")).toBe("A");
  });

  it("ignores non-tab-switch requests", () => {
    expect(detectPlanTabSwitchCommand("coś tańszego pod dachem")).toBeNull();
    expect(detectPlanTabSwitchCommand("dodaj kawiarnię po parku")).toBeNull();
    expect(detectPlanTabSwitchCommand("zmień transport na rower")).toBeNull();
    expect(detectPlanTabSwitchCommand("")).toBeNull();
    expect(detectPlanTabSwitchCommand(null)).toBeNull();
  });
});
