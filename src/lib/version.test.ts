import { beforeEach, describe, expect, it, vi } from "vitest";
import { startedOnNewVersion, versionLabel } from "./version";

describe("version label", () => {
  it("shows the short sha and the commit's date and time", () => {
    const label = versionLabel("0123456789abcdef", "2026-12-05T14:02:00Z");
    expect(label).toMatch(/^0123456 · 5 Dec 2026, \d\d:02$/);
  });

  it("shows the sha alone when the build had no git date", () => {
    expect(versionLabel("0123456789abcdef", undefined)).toBe("0123456");
  });
});

describe("started on a new version", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });

  it("is said once, on the first start after an update", () => {
    expect(startedOnNewVersion("aaa")).toBe(false); // first install: nothing to compare with
    expect(startedOnNewVersion("aaa")).toBe(false);
    expect(startedOnNewVersion("bbb")).toBe(true);
    expect(startedOnNewVersion("bbb")).toBe(false);
  });

  it("is never said for a local build", () => {
    startedOnNewVersion("aaa");
    expect(startedOnNewVersion("dev")).toBe(false);
  });
});
