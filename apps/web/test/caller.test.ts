import { expect, it } from "vitest";
import { callerOf } from "../lib/caller";

const from = (forwarded?: string, cloudflare?: string) =>
  callerOf(new Headers({ ...(forwarded && { "x-forwarded-for": forwarded }), ...(cloudflare && { "cf-connecting-ip": cloudflare }) }));

it("uses the visitor's address that Cloudflare gives", () => {
  expect(from("172.70.1.2", "203.0.113.9")).toBe("203.0.113.9");
  expect(from("203.0.113.9, 2606:4700::1", "203.0.113.9")).toBe("203.0.113.9");
});

it("ignores a made-up header from anyone else", () => {
  expect(from("198.51.100.7", "203.0.113.9")).toBe("198.51.100.7");
  expect(from("203.0.113.9, 198.51.100.7")).toBe("198.51.100.7");
});

it("counts an IPv6 /64 as one caller", () => {
  expect(from("172.70.1.2", "2001:db8:1:2::5")).toBe(from("172.70.1.2", "2001:0db8:1:2:aaaa:bbbb:cccc:dddd"));
  expect(from("172.70.1.2", "2001:db8:1:3::5")).not.toBe(from("172.70.1.2", "2001:db8:1:2::5"));
});

it("copes with no address at all", () => expect(from()).toBe("local"));
