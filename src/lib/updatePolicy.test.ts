import { describe, expect, it } from "vitest";
import { updateAction } from "./updatePolicy";

describe("updateAction", () => {
  it("switches the worker quietly when the screen already shows the newest build", () => {
    expect(updateAction({ latest: "b0a19c6", running: "b0a19c6", resumed: false, busy: true })).toBe("switch-quietly");
  });

  it("reloads on its own right after the app comes back, when nothing is open", () => {
    expect(updateAction({ latest: "b0a19c6", running: "99e3e23", resumed: true, busy: false })).toBe("reload");
  });

  it("offers the button when a lesson or test is open, or the learner is in the middle of using the app", () => {
    expect(updateAction({ latest: "b0a19c6", running: "99e3e23", resumed: true, busy: true })).toBe("offer");
    expect(updateAction({ latest: "b0a19c6", running: "99e3e23", resumed: false, busy: false })).toBe("offer");
  });

  it("treats an unknown server build as a real update", () => {
    expect(updateAction({ latest: null, running: "99e3e23", resumed: true, busy: false })).toBe("reload");
    expect(updateAction({ latest: null, running: "99e3e23", resumed: false, busy: false })).toBe("offer");
  });
});
