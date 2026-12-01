import { beforeAll, describe, expect, it } from "vitest";
import { signToken, verifyToken } from "../src/signing";

beforeAll(() => {
  process.env.CMS_SHARED_SECRET = "test-secret-that-is-at-least-32-characters-long";
});

describe("signed CMS tokens", () => {
  it("round-trips", () => {
    const token = signToken({ purpose: "preview", key: "page:home", revision: 4 }, 60);
    expect(verifyToken(token, "preview")).toMatchObject({ key: "page:home", revision: 4 });
  });

  it("refuses a token signed for another purpose", () => {
    const token = signToken({ purpose: "preview", key: "page:home", revision: 4 }, 60);
    expect(verifyToken(token, "revalidate")).toBeNull();
  });

  it("refuses a tampered token", () => {
    const token = signToken({ purpose: "preview", key: "page:home", revision: 4 }, 60);
    const [body, sig] = token.split(".") as [string, string];
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), revision: 99 }),
    ).toString("base64url");
    expect(verifyToken(`${forged}.${sig}`, "preview")).toBeNull();
  });

  it("refuses an expired token", () => {
    const token = signToken({ purpose: "preview", key: "page:home", revision: 4 }, -1);
    expect(verifyToken(token, "preview")).toBeNull();
  });

  it("refuses a token signed with another secret", () => {
    const token = signToken({ purpose: "preview", key: "page:home", revision: 4 }, 60);
    process.env.CMS_SHARED_SECRET = "a-different-secret-that-is-also-32-chars-plus";
    expect(verifyToken(token, "preview")).toBeNull();
    process.env.CMS_SHARED_SECRET = "test-secret-that-is-at-least-32-characters-long";
  });

  it("refuses garbage", () => {
    expect(verifyToken("not-a-token", "preview")).toBeNull();
    expect(verifyToken("a.b.c", "preview")).toBeNull();
  });
});
