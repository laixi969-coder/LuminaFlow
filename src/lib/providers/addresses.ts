import { lookup } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent } from "undici";

const alwaysDenied = new BlockList();
alwaysDenied.addSubnet("169.254.0.0", 16, "ipv4");
alwaysDenied.addAddress("100.100.100.200", "ipv4");
alwaysDenied.addSubnet("fe80::", 10, "ipv6");
alwaysDenied.addSubnet("fd00:ec2::", 32, "ipv6");

const nonPublic = new BlockList();
for (const [base, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["192.0.0.0", 24],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  nonPublic.addSubnet(base, bits, "ipv4");
nonPublic.addAddress("::", "ipv6");
nonPublic.addAddress("::1", "ipv6");
nonPublic.addSubnet("fc00::", 7, "ipv6");
nonPublic.addSubnet("ff00::", 8, "ipv6");

export function checkAddress(value: string, localAllowed = false) {
  const family = isIP(value);
  if (!family) return;
  const type = family === 4 ? "ipv4" : "ipv6";
  if (
    alwaysDenied.check(value, type) ||
    (!localAllowed && nonPublic.check(value, type))
  )
    throw new Error("通道不允许访问此网络地址");
}

function connector(localAllowed: boolean) {
  const safeLookup: LookupFunction = (host, options, done) => {
    lookup(host, { ...options, all: true })
      .then((entries) => {
        if (!entries.length) throw new Error("无法解析服务地址");
        for (const entry of entries) checkAddress(entry.address, localAllowed);
        if (options.all) done(null, entries);
        else done(null, entries[0].address, entries[0].family);
      })
      .catch((err) => done(err, ""));
  };
  return new Agent({ connect: { lookup: safeLookup } });
}
export const publicConnection = connector(false);
export const localConnection = connector(true);
