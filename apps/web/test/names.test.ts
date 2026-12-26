import { describe, expect, it } from "vitest";
import { cleanName, isOffensive } from "../lib/names";

describe("names", () => {
  it.each([
    "fuck", "FUCK", "fuuuck", "f.u.c.k", "f u c k", "f_u_c_k", "fück", "ｆｕｃｋ", "fvck", "phuck", "sh1t", "$hit", "b1tch", "a55hole", "asshole",
    "n1gger", "n1gg3r", "nigga", "f4ggot", "cunt", "c0ck", "d1ck", "whore", "slut", "rapist", "p0rn", "penis",
    "Hitler", "h1tler", "Nazi", "naz1", "KKK", "pedo", "p3do", "xXfuckXx", "fuckyou99", "retard",
  ])("refuses %s", (name) => expect(isOffensive(name)).toBe(true));

  it.each([
    "Test", "caleb.h", "Adam Desforg", "James", "Hannah", "Cassandra", "Scunthorpe", "Essex", "Sussex", "Bass Hits", "Hancock",
    "Peacock", "Class 5A", "Assassin", "Grape", "Matsushita", "Shiitake", "Titan", "A B C", "J.R.R.", "Nigel", "Niger", "Analyst",
    "Button", "Koi 2000", "1337", "Kazi", "Ignazio", "Mike", "Dickens", "Saturn", "山田", "Zoë", "Cumbria", "Cucumber", "Therapist", "Pedro", "Torpedo", "Speedo", "Heilbron", "Kanazawa",
  ])("allows %s", (name) => expect(isOffensive(name)).toBe(false));

  it("shows at most 12 visible characters", () => {
    expect(cleanName("  a\u200b  b\n ")).toBe("a b");
    expect(cleanName("abcdefghijklmnop")).toBe("abcdefghijkl");
  });
});
