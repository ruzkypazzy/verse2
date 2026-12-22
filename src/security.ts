import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { config } from "./config.js";

const ALLOWED_EXT = new Set([".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".opus", ".webm", ".mp4"]);

export function allowedAudioExt(ext: string): boolean {
  return ALLOWED_EXT.has(ext.toLowerCase());
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
}

function isPrivateIp(ip: string): boolean {
  if (ip === "::1" || ip === "0.0.0.0") return true;
  if (ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) return true;
  if (ip.includes(":")) {
    // IPv4-mapped IPv6
    const mapped = ip.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  const n = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt("0.0.0.0"), ipv4ToInt("0.255.255.255")],
    [ipv4ToInt("10.0.0.0"), ipv4ToInt("10.255.255.255")],
    [ipv4ToInt("127.0.0.0"), ipv4ToInt("127.255.255.255")],
    [ipv4ToInt("169.254.0.0"), ipv4ToInt("169.254.255.255")],
    [ipv4ToInt("172.16.0.0"), ipv4ToInt("172.31.255.255")],
    [ipv4ToInt("192.168.0.0"), ipv4ToInt("192.168.255.255")],
  ];
  return ranges.some(([a, b]) => n >= a && n <= b);
}

export async function assertSafeAudioUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That audio URL is not valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Audio URLs must start with http or https.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("That audio URL points at a private address.");
  }
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateIp)) {
    throw new Error("That audio URL points at a private address.");
  }
  return url;
}

export function assertAudioSize(bytes: number): void {
  if (bytes < 1024) throw new Error("That file is too small to be a song.");
  if (bytes > config.maxAudioBytes) {
    throw new Error(`That file is too large. Maximum is ${Math.round(config.maxAudioBytes / (1024 * 1024))} MB.`);
  }
}

interface Bucket {
  hour: number[];
  day: number[];
}

const buckets = new Map<string, Bucket>();

export function checkRateLimit(key: string, now = Date.now()): { ok: true } | { ok: false; retryAfterSec: number; message: string } {
  const hourMs = 60 * 60 * 1000;
  const dayMs = 24 * hourMs;
  const bucket = buckets.get(key) ?? { hour: [], day: [] };
  bucket.hour = bucket.hour.filter((t) => now - t < hourMs);
  bucket.day = bucket.day.filter((t) => now - t < dayMs);
  if (bucket.hour.length >= config.rateLimitPerHour) {
    const retryAfterSec = Math.ceil((hourMs - (now - bucket.hour[0])) / 1000);
    buckets.set(key, bucket);
    return {
      ok: false,
      retryAfterSec,
      message: `Too many songs this hour. Try again in about ${Math.max(1, Math.ceil(retryAfterSec / 60))} minutes.`,
    };
  }
  if (bucket.day.length >= config.rateLimitPerDay) {
    const retryAfterSec = Math.ceil((dayMs - (now - bucket.day[0])) / 1000);
    buckets.set(key, bucket);
    return {
      ok: false,
      retryAfterSec,
      message: "Too many songs today. Try again tomorrow.",
    };
  }
  bucket.hour.push(now);
  bucket.day.push(now);
  buckets.set(key, bucket);
  return { ok: true };
}

export function resetRateLimits(): void {
  buckets.clear();
}
