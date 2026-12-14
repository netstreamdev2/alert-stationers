import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  type Confirm,
  type PayfastConfig,
  centsToRands,
  checkoutForm,
  isPayfastSource,
  parseItnBody,
  pfEncode,
  randsToCents,
  readPayfastConfig,
  verifyItn,
} from "../src/payfast";

// Made-up test values. Never real credentials.
const config: PayfastConfig = { mode: "sandbox", merchantId: "10000999", merchantKey: "abcdefgh12345", passphrase: "only-for-tests-1" };
const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const ORDER = "6f1e1c1a-2b3c-4d5e-8f90-a1b2c3d4e5f6";
const SANDBOX_IP = "144.126.193.139";

describe("pfEncode (PHP urlencode)", () => {
  it("uses uppercase escapes and + for spaces", () => {
    expect(pfEncode("http://x.test/notify?a=1&b=c d")).toBe("http%3A%2F%2Fx.test%2Fnotify%3Fa%3D1%26b%3Dc+d");
  });
  it("escapes the characters encodeURIComponent leaves alone", () => {
    expect(pfEncode("~*'()!")).toBe("%7E%2A%27%28%29%21");
    expect(pfEncode("a-b_c.d")).toBe("a-b_c.d");
  });
});

describe("amounts", () => {
  it("parses rands exactly into cents", () => {
    expect(randsToCents("123.45")).toBe(12345);
    expect(randsToCents("0.99")).toBe(99);
    expect(randsToCents("5.00")).toBe(500);
  });
  it("refuses anything that isn't exactly rands and two decimals", () => {
    for (const bad of ["12.3", "12", "-1.00", "01.00", "1e3", " 1.00", "1.000", "", "99999999999.00"]) {
      expect(randsToCents(bad)).toBeNull();
    }
  });
  it("formats cents", () => {
    expect(centsToRands(12345)).toBe("123.45");
    expect(centsToRands(500)).toBe("5.00");
    expect(centsToRands(7)).toBe("0.07");
    expect(() => centsToRands(1.5)).toThrow();
  });
});

describe("config", () => {
  const env = { PAYFAST_MODE: "sandbox", PAYFAST_MERCHANT_ID: "10000999", PAYFAST_MERCHANT_KEY: "abcdefgh12345", PAYFAST_PASSPHRASE: "only-for-tests-1" };
  it("reads a complete config", () => expect(readPayfastConfig(env)).toEqual(config));
  it("requires a passphrase", () => expect(() => readPayfastConfig({ ...env, PAYFAST_PASSPHRASE: "" })).toThrow());
  it("refuses an unknown mode", () => expect(() => readPayfastConfig({ ...env, PAYFAST_MODE: "test" })).toThrow());
  it("refuses the public sandbox merchant in live mode", () =>
    expect(() => readPayfastConfig({ ...env, PAYFAST_MODE: "live", PAYFAST_MERCHANT_ID: "10000100" })).toThrow());
});

describe("checkoutForm", () => {
  const input = {
    return_url: "https://shop.test/orders/AS-100001",
    cancel_url: "https://shop.test/checkout/pay/AS-100001",
    notify_url: "https://shop.test/api/v1/payments/payfast/notify",
    name_first: "Thandi",
    name_last: "",
    email_address: "thandi@example.test",
    m_payment_id: ORDER,
    amount: "249.90",
    item_name: "Alert Stationers order AS-100001",
  };

  it("signs the fields in PayFast's order, skipping blanks, with the passphrase", () => {
    const { action, fields } = checkoutForm(config, input);
    expect(action).toBe("https://sandbox.payfast.co.za/eng/process");
    expect(fields.map(([k]) => k)).toEqual([
      "merchant_id",
      "merchant_key",
      "return_url",
      "cancel_url",
      "notify_url",
      "name_first",
      "email_address",
      "m_payment_id",
      "amount",
      "item_name",
      "signature",
    ]);
    const expected = md5(
      "merchant_id=10000999&merchant_key=abcdefgh12345" +
        "&return_url=https%3A%2F%2Fshop.test%2Forders%2FAS-100001" +
        "&cancel_url=https%3A%2F%2Fshop.test%2Fcheckout%2Fpay%2FAS-100001" +
        "&notify_url=https%3A%2F%2Fshop.test%2Fapi%2Fv1%2Fpayments%2Fpayfast%2Fnotify" +
        "&name_first=Thandi&email_address=thandi%40example.test" +
        `&m_payment_id=${ORDER}&amount=249.90&item_name=Alert+Stationers+order+AS-100001` +
        "&passphrase=only-for-tests-1",
    );
    expect(fields.at(-1)).toEqual(["signature", expected]);
  });

  it("refuses amounts under R5 and malformed amounts", () => {
    expect(() => checkoutForm(config, { ...input, amount: "4.99" })).toThrow();
    expect(() => checkoutForm(config, { ...input, amount: "249.9" })).toThrow();
  });

  it("refuses control characters and over-long values", () => {
    expect(() => checkoutForm(config, { ...input, name_first: "a\nb" })).toThrow();
    expect(() => checkoutForm(config, { ...input, item_name: "x".repeat(101) })).toThrow();
  });

  it("needs an https notify URL in live mode", () => {
    expect(() => checkoutForm({ ...config, mode: "live" }, { ...input, notify_url: "http://shop.test/n" })).toThrow();
  });
});

describe("isPayfastSource", () => {
  it("accepts PayFast's live ranges in live mode only", () => {
    expect(isPayfastSource("197.97.145.150", "live")).toBe(true);
    expect(isPayfastSource("41.74.179.223", "live")).toBe(true);
    expect(isPayfastSource("102.216.36.130", "live")).toBe(true);
    expect(isPayfastSource("197.97.145.160", "live")).toBe(false);
    expect(isPayfastSource(SANDBOX_IP, "live")).toBe(false);
  });
  it("accepts only the sandbox address in sandbox mode", () => {
    expect(isPayfastSource(SANDBOX_IP, "sandbox")).toBe(true);
    expect(isPayfastSource(`::ffff:${SANDBOX_IP}`, "sandbox")).toBe(true);
    expect(isPayfastSource("197.97.145.150", "sandbox")).toBe(false);
  });
  it("refuses missing or malformed addresses", () => {
    for (const bad of [null, "", "1.2.3", "256.1.1.1", "01.2.3.4", "::1"]) expect(isPayfastSource(bad, "sandbox")).toBe(false);
  });
});

describe("parseItnBody", () => {
  it("decodes fields in order", () => {
    expect(parseItnBody("a=1&item_name=Order+AS%2D1")).toEqual([
      ["a", "1"],
      ["item_name", "Order AS-1"],
    ]);
  });
  it("refuses repeated keys, bad keys and bad escapes", () => {
    expect(parseItnBody("a=1&a=2")).toBeNull();
    expect(parseItnBody("A=1")).toBeNull();
    expect(parseItnBody("a=%E0%A4%A")).toBeNull();
    expect(parseItnBody("novalue")).toBeNull();
    expect(parseItnBody("")).toBeNull();
  });
});

/** A notification as PayFast would send it, signed with the test passphrase. */
function itn(overrides: Record<string, string> = {}, passphrase = config.passphrase): string {
  const fields: Record<string, string> = {
    m_payment_id: ORDER,
    pf_payment_id: "1089250",
    payment_status: "COMPLETE",
    item_name: "Alert Stationers order AS-100001",
    item_description: "",
    amount_gross: "249.90",
    amount_fee: "-7.20",
    amount_net: "242.70",
    name_first: "Thandi",
    name_last: "Nkosi",
    email_address: "thandi@example.test",
    merchant_id: config.merchantId,
    ...overrides,
  };
  const body = Object.entries(fields)
    .map(([k, v]) => `${k}=${pfEncode(v)}`)
    .join("&");
  return `${body}&signature=${md5(`${body}&passphrase=${pfEncode(passphrase)}`)}`;
}

const valid: Confirm = async () => "VALID";

describe("verifyItn", () => {
  it("accepts a genuine, confirmed notification", async () => {
    let confirmedWith = "";
    const result = await verifyItn(itn(), SANDBOX_IP, config, async (url, body) => {
      confirmedWith = `${url} ${body}`;
      return "VALID\n";
    });
    expect(result).toMatchObject({ ok: true, payment: { orderId: ORDER, pfPaymentId: "1089250", amountCents: 24990, status: "COMPLETE", complete: true } });
    // Confirmed with PayFast using the signed fields, never the passphrase.
    expect(confirmedWith.startsWith("https://sandbox.payfast.co.za/eng/query/validate m_payment_id=")).toBe(true);
    expect(confirmedWith).not.toContain("passphrase");
  });

  it("keeps no personal details in the logged fields", async () => {
    const result = await verifyItn(itn(), SANDBOX_IP, config, valid);
    expect(Object.keys(result.fields)).not.toContain("email_address");
    expect(Object.keys(result.fields)).not.toContain("name_first");
    expect(result.fields.amount_gross).toBe("249.90");
  });

  it("marks anything but COMPLETE as not paid", async () => {
    const result = await verifyItn(itn({ payment_status: "CANCELLED" }), SANDBOX_IP, config, valid);
    expect(result).toMatchObject({ ok: true, payment: { complete: false } });
  });

  it("rejects a tampered amount", async () => {
    const tampered = itn().replace("amount_gross=249.90", "amount_gross=2.90");
    expect(await verifyItn(tampered, SANDBOX_IP, config, valid)).toMatchObject({ ok: false, reason: "bad_signature" });
  });

  it("rejects a notification signed without our passphrase", async () => {
    expect(await verifyItn(itn({}, "someone-elses-pass"), SANDBOX_IP, config, valid)).toMatchObject({ ok: false, reason: "bad_signature" });
  });

  it("rejects a missing signature", async () => {
    const unsigned = itn().replace(/&signature=[a-f0-9]+$/, "");
    expect(await verifyItn(unsigned, SANDBOX_IP, config, valid)).toMatchObject({ ok: false, reason: "bad_signature" });
  });

  it("rejects fields added after the signature", async () => {
    expect(await verifyItn(`${itn()}&custom_str1=x`, SANDBOX_IP, config, valid)).toMatchObject({ ok: false, reason: "unsigned_fields" });
  });

  it("rejects another merchant's notification", async () => {
    expect(await verifyItn(itn({ merchant_id: "10000100" }), SANDBOX_IP, config, valid)).toMatchObject({ ok: false, reason: "wrong_merchant" });
  });

  it("rejects a notification from outside PayFast", async () => {
    expect(await verifyItn(itn(), "203.0.113.9", config, valid)).toMatchObject({ ok: false, reason: "unknown_source" });
    expect(await verifyItn(itn(), null, config, valid)).toMatchObject({ ok: false, reason: "unknown_source" });
  });

  it("rejects malformed references and amounts", async () => {
    expect(await verifyItn(itn({ m_payment_id: "AS-100001" }), SANDBOX_IP, config, valid)).toMatchObject({ reason: "bad_reference" });
    expect(await verifyItn(itn({ pf_payment_id: "12a" }), SANDBOX_IP, config, valid)).toMatchObject({ reason: "bad_reference" });
    expect(await verifyItn(itn({ amount_gross: "249.9" }), SANDBOX_IP, config, valid)).toMatchObject({ reason: "bad_amount" });
  });

  it("rejects what PayFast doesn't confirm, and never asks PayFast about forgeries", async () => {
    expect(await verifyItn(itn(), SANDBOX_IP, config, async () => "INVALID")).toMatchObject({ ok: false, reason: "not_confirmed", retry: false });
    let asked = false;
    await verifyItn(itn({}, "wrong-passphrase-x"), SANDBOX_IP, config, async () => {
      asked = true;
      return "VALID";
    });
    expect(asked).toBe(false);
  });

  it("asks PayFast to retry when confirmation is unavailable", async () => {
    const down: Confirm = async () => {
      throw new Error("timeout");
    };
    expect(await verifyItn(itn(), SANDBOX_IP, config, down)).toMatchObject({ ok: false, reason: "confirm_unavailable", retry: true });
  });
});
