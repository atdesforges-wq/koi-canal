import { BlockList, isIP } from "node:net";

// Cloudflare's own addresses, from https://www.cloudflare.com/ips/
const CLOUDFLARE = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
  "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];
// Docker can show its own gateway in place of the real peer.
const PRIVATE = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"];

const trusted = new BlockList();
for (const range of [...CLOUDFLARE, ...PRIVATE]) {
  const [address, bits] = range.split("/") as [string, string];
  trusted.addSubnet(address, Number(bits), address.includes(":") ? "ipv6" : "ipv4");
}

/**
 * The address of whoever sent this. The proxy in front of the app puts its peer
 * at the end of x-forwarded-for. When that peer is Cloudflare, the visitor is in
 * cf-connecting-ip, which anyone else could make up.
 */
export function callerOf(headers: Headers): string {
  const peer = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";
  const family = isIP(peer);
  const visitor = headers.get("cf-connecting-ip")?.trim() ?? "";
  const viaCloudflare = family !== 0 && trusted.check(peer, family === 6 ? "ipv6" : "ipv4");
  return network(viaCloudflare && isIP(visitor) ? visitor : peer) || "local";
}

/** One home or phone usually holds a whole /64 of IPv6 addresses, so those count as one caller. */
function network(address: string): string {
  if (isIP(address) !== 6 || address.includes(".")) return address;
  const [head = "", tail] = address.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = tail === undefined ? start : [...start, ...Array(8 - start.length - end.length).fill("0"), ...end];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
