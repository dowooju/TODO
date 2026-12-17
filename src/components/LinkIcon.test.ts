import { describe, expect, it } from "vitest";
import { isValidLinkUrl, linkKind, linkTitle } from "./LinkIcon";

describe("링크 아이콘 (F-50)", () => {
  it("주소를 보고 종류를 고른다", () => {
    expect(linkKind("https://github.com/me/ceph")).toBe("github");
    expect(linkKind("https://gist.github.com/x")).toBe("github");
    expect(linkKind("https://drive.google.com/drive/x")).toBe("drive");
    expect(linkKind("https://docs.google.com/document/d/1")).toBe("drive");
    expect(linkKind("https://www.notion.so/x")).toBe("notion");
    expect(linkKind("https://me.notion.site/x")).toBe("notion");
    expect(linkKind("https://notgithub.com/x")).toBe("link");
    expect(linkKind("https://example.com")).toBe("link");
  });

  it("이름이 없으면 주소를 보여준다", () => {
    expect(linkTitle("  ", "https://example.com/a")).toBe("example.com/a");
    expect(linkTitle("repo", "https://github.com")).toBe("repo");
  });

  it("http·https 주소만 받는다", () => {
    expect(isValidLinkUrl("https://a.com")).toBe(true);
    expect(isValidLinkUrl("HTTP://a.com")).toBe(true);
    for (const bad of ["a.com", "https://", "https:///x", "javascript:alert(1)", "https://a b"]) {
      expect(isValidLinkUrl(bad)).toBe(false);
    }
  });
});
