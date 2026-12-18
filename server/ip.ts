import { isIP, isIPv4 } from "node:net";

function expand6(v: string): number[] | null {
  let s = v.split("%")[0] ?? "";
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4?.[1]) {
    if (!isIPv4(v4[1])) return null;
    const [a, b, c, d] = v4[1].split(".").map(Number) as [number, number, number, number];
    s = `${s.slice(0, -v4[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const parts = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...tail];
  if (parts.length !== 8 || parts.some((p) => !/^[0-9a-f]{1,4}$/i.test(p))) return null;
  return parts.map((p) => parseInt(p, 16));
}

export function ipGroup(ip: string): string {
  const v = ip.trim().replace(/^\[|\]$/g, "");
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped?.[1] && isIPv4(mapped[1])) return mapped[1];
  if (isIPv4(v)) return v;
  if (isIP(v.split("%")[0] ?? "") !== 6) return "unknown";
  const parts = expand6(v);
  if (!parts) return "unknown";
  return `${parts.slice(0, 4).map((p) => p.toString(16)).join(":")}::/64`;
}

export function validIp(ip: string): boolean {
  return isIP(ip.trim().replace(/^\[|\]$/g, "").split("%")[0] ?? "") !== 0;
}
