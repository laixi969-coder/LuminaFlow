import { lookup } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent } from "undici";

export class ProviderPolicyError extends Error {}

const alwaysDenied = new BlockList();
alwaysDenied.addSubnet("0.0.0.0", 8, "ipv4");
alwaysDenied.addSubnet("169.254.0.0", 16, "ipv4");
alwaysDenied.addAddress("100.100.100.200", "ipv4");
alwaysDenied.addSubnet("224.0.0.0", 4, "ipv4");
alwaysDenied.addSubnet("240.0.0.0", 4, "ipv4");
alwaysDenied.addAddress("::", "ipv6");
alwaysDenied.addSubnet("fe80::", 10, "ipv6");
alwaysDenied.addSubnet("fd00:ec2::", 32, "ipv6");
alwaysDenied.addSubnet("ff00::", 8, "ipv6");
alwaysDenied.addSubnet("64:ff9b::", 96, "ipv6");
alwaysDenied.addSubnet("64:ff9b:1::", 48, "ipv6");
alwaysDenied.addSubnet("2002::", 16, "ipv6");

const nonPublic = new BlockList();
for (const [base, bits] of [
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
] as const)
  nonPublic.addSubnet(base, bits, "ipv4");
nonPublic.addAddress("::1", "ipv6");
nonPublic.addSubnet("fc00::", 7, "ipv6");
nonPublic.addSubnet("fec0::", 10, "ipv6");
nonPublic.addSubnet("2001::", 32, "ipv6");
nonPublic.addSubnet("2001:db8::", 32, "ipv6");

export function checkAddress(value: string, localAllowed = false) {
  const family = isIP(value);
  if (!family) return;
  const type = family === 4 ? "ipv4" : "ipv6";
  if (
    alwaysDenied.check(value, type) ||
    (!localAllowed && nonPublic.check(value, type))
  )
    throw new ProviderPolicyError("通道不允许访问此网络地址");
}

export function checkedLookup(localAllowed: boolean, resolve = lookup): LookupFunction {
  return (host, options, done) => {
    resolve(host, { ...options, all: true })
      .then((entries) => {
        if (!entries.length) throw new Error("无法解析服务地址");
        for (const entry of entries) checkAddress(entry.address, localAllowed);
        if (options.all) done(null, entries);
        else done(null, entries[0].address, entries[0].family);
      })
      .catch((err) => done(err, ""));
  };
}
export const publicConnection = new Agent({ connect: { lookup: checkedLookup(false) } });
export const localConnection = new Agent({ connect: { lookup: checkedLookup(true) } });
