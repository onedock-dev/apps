import { joinPhrases } from "@onedock/kit";
import { type SeedMcpAppSpec, createSeedAppSpec } from "@onedock/kit";
import { buildMcpAppHtml, renderAppHeader } from "@onedock/kit";

export type MeetingPreset = "workday" | "personal";
export type SlotQuality = "good" | "stretch" | "sleep";

export interface MeetingPresetCity {
  id: string;
  label: string;
  region: string;
  timeZone: string;
  aliases: readonly string[];
}

export interface MeetingCityInput {
  label: string;
  timeZone: string;
}

export interface MeetingSegment {
  startMinutes: number;
  quality: SlotQuality;
  localMinutes: number;
}

export interface MeetingCitySlot {
  label: string;
  timeZone: string;
  offsetMinutes: number;
  offsetLabel: string;
  tzAbbr: string;
  startLocalMinutes: number;
  endLocalMinutes: number;
  startTimeLabel: string;
  endTimeLabel: string;
  dateLabel: string;
  ymd: string;
  dayDelta: number;
  dayDeltaLabel: string;
  endDayDelta: number;
  quality: SlotQuality;
  dstChangesToday: boolean;
  segments: MeetingSegment[];
}

export interface MeetingSuggestion {
  startMinutes: number;
  startTimeLabel: string;
  score: number;
  goodCount: number;
  stretchCount: number;
  sleepCount: number;
}

export interface MeetingEvaluation {
  date: string;
  referenceDateLabel: string;
  durationMinutes: number;
  preset: MeetingPreset;
  startMinutes: number;
  startUtcMs: number;
  endUtcMs: number;
  referenceCity: string;
  goodCount: number;
  stretchCount: number;
  sleepCount: number;
  cities: MeetingCitySlot[];
  bestSlots: MeetingSuggestion[];
  inviteText: string;
}

export const MEETING_MIN_CITIES = 2;
export const MEETING_MAX_CITIES = 6;
export const MEETING_DURATIONS = [15, 30, 45, 60, 90] as const;
export const MEETING_DEFAULT_DURATION = 30;
export const MEETING_DEFAULT_PRESET: MeetingPreset = "workday";
const SLOT_STEP_MINUTES = 15;
const MAX_START_MINUTES = 1440 - SLOT_STEP_MINUTES;
const CITY_LABEL_MAX = 40;
const APP_TITLE = "Meeting Time Finder";

export const MEETING_PRESET_CITIES: readonly MeetingPresetCity[] = [
  { id: "san-francisco", label: "San Francisco", region: "North America", timeZone: "America/Los_Angeles", aliases: ["sf", "los angeles", "la", "seattle", "vancouver", "pacific", "pst", "pdt"] },
  { id: "denver", label: "Denver", region: "North America", timeZone: "America/Denver", aliases: ["boulder", "salt lake city", "mountain", "mst", "mdt"] },
  { id: "chicago", label: "Chicago", region: "North America", timeZone: "America/Chicago", aliases: ["austin", "dallas", "houston", "central", "cst", "cdt"] },
  { id: "new-york", label: "New York", region: "North America", timeZone: "America/New_York", aliases: ["nyc", "ny", "boston", "miami", "atlanta", "washington", "dc", "eastern", "est", "edt"] },
  { id: "toronto", label: "Toronto", region: "North America", timeZone: "America/Toronto", aliases: ["montreal", "ottawa", "canada"] },
  { id: "st-johns", label: "St. John's", region: "North America", timeZone: "America/St_Johns", aliases: ["st johns", "newfoundland", "nst", "ndt"] },
  { id: "mexico-city", label: "Mexico City", region: "North America", timeZone: "America/Mexico_City", aliases: ["cdmx", "mexico"] },
  { id: "honolulu", label: "Honolulu", region: "North America", timeZone: "Pacific/Honolulu", aliases: ["hawaii", "hst"] },
  { id: "sao-paulo", label: "São Paulo", region: "South America", timeZone: "America/Sao_Paulo", aliases: ["sao paulo", "rio", "brazil", "brt"] },
  { id: "buenos-aires", label: "Buenos Aires", region: "South America", timeZone: "America/Argentina/Buenos_Aires", aliases: ["argentina", "art"] },
  { id: "london", label: "London", region: "Europe", timeZone: "Europe/London", aliases: ["uk", "britain", "england", "manchester", "edinburgh", "gmt", "bst"] },
  { id: "dublin", label: "Dublin", region: "Europe", timeZone: "Europe/Dublin", aliases: ["ireland", "ist-ie"] },
  { id: "lisbon", label: "Lisbon", region: "Europe", timeZone: "Europe/Lisbon", aliases: ["portugal", "wet"] },
  { id: "paris", label: "Paris", region: "Europe", timeZone: "Europe/Paris", aliases: ["france", "cet", "cest"] },
  { id: "berlin", label: "Berlin", region: "Europe", timeZone: "Europe/Berlin", aliases: ["germany", "munich", "frankfurt", "hamburg"] },
  { id: "amsterdam", label: "Amsterdam", region: "Europe", timeZone: "Europe/Amsterdam", aliases: ["netherlands", "rotterdam", "holland"] },
  { id: "madrid", label: "Madrid", region: "Europe", timeZone: "Europe/Madrid", aliases: ["spain", "barcelona"] },
  { id: "zurich", label: "Zurich", region: "Europe", timeZone: "Europe/Zurich", aliases: ["switzerland", "geneva"] },
  { id: "stockholm", label: "Stockholm", region: "Europe", timeZone: "Europe/Stockholm", aliases: ["sweden", "oslo", "copenhagen"] },
  { id: "athens", label: "Athens", region: "Europe", timeZone: "Europe/Athens", aliases: ["greece", "eet", "eest"] },
  { id: "dubai", label: "Dubai", region: "Middle East & Africa", timeZone: "Asia/Dubai", aliases: ["uae", "abu dhabi", "gst"] },
  { id: "cairo", label: "Cairo", region: "Middle East & Africa", timeZone: "Africa/Cairo", aliases: ["egypt"] },
  { id: "lagos", label: "Lagos", region: "Middle East & Africa", timeZone: "Africa/Lagos", aliases: ["nigeria", "wat"] },
  { id: "johannesburg", label: "Johannesburg", region: "Middle East & Africa", timeZone: "Africa/Johannesburg", aliases: ["south africa", "cape town", "sast"] },
  { id: "nairobi", label: "Nairobi", region: "Middle East & Africa", timeZone: "Africa/Nairobi", aliases: ["kenya", "eat"] },
  { id: "mumbai", label: "Mumbai", region: "Asia", timeZone: "Asia/Kolkata", aliases: ["india", "bengaluru", "bangalore", "delhi", "new delhi", "chennai", "hyderabad", "kolkata", "pune", "ist"] },
  { id: "kathmandu", label: "Kathmandu", region: "Asia", timeZone: "Asia/Kathmandu", aliases: ["nepal", "npt"] },
  { id: "bangkok", label: "Bangkok", region: "Asia", timeZone: "Asia/Bangkok", aliases: ["thailand", "jakarta", "hanoi", "ict"] },
  { id: "singapore", label: "Singapore", region: "Asia", timeZone: "Asia/Singapore", aliases: ["sg", "kuala lumpur", "malaysia", "sgt"] },
  { id: "hong-kong", label: "Hong Kong", region: "Asia", timeZone: "Asia/Hong_Kong", aliases: ["hk", "taipei", "shanghai", "beijing", "china", "hkt"] },
  { id: "seoul", label: "Seoul", region: "Asia", timeZone: "Asia/Seoul", aliases: ["korea", "south korea", "kst"] },
  { id: "tokyo", label: "Tokyo", region: "Asia", timeZone: "Asia/Tokyo", aliases: ["japan", "osaka", "jst"] },
  { id: "perth", label: "Perth", region: "Australia & Pacific", timeZone: "Australia/Perth", aliases: ["awst"] },
  { id: "adelaide", label: "Adelaide", region: "Australia & Pacific", timeZone: "Australia/Adelaide", aliases: ["acst", "acdt"] },
  { id: "sydney", label: "Sydney", region: "Australia & Pacific", timeZone: "Australia/Sydney", aliases: ["melbourne", "canberra", "australia", "aest", "aedt"] },
  { id: "auckland", label: "Auckland", region: "Australia & Pacific", timeZone: "Pacific/Auckland", aliases: ["new zealand", "nz", "wellington", "nzst", "nzdt"] },
];

export const MEETING_DEFAULT_CITIES: readonly MeetingCityInput[] = [
  { label: "New York", timeZone: "America/New_York" },
  { label: "London", timeZone: "Europe/London" },
  { label: "Mumbai", timeZone: "Asia/Kolkata" },
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

interface DateTimeParts {
  year: number;
  month: number;
  day: number;
  weekday: string;
  hour: number;
  minute: number;
  second: number;
  ymd: string;
  minutesOfDay: number;
}

const dtfPartsCache = new Map<string, Intl.DateTimeFormat>();
const dtfAbbrCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = dtfPartsCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    dtfPartsCache.set(timeZone, fmt);
  }
  return fmt;
}

function getAbbrFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = dtfAbbrCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "short",
    });
    dtfAbbrCache.set(timeZone, fmt);
  }
  return fmt;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string" || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function getDateTimeParts(epochMs: number, timeZone: string): DateTimeParts {
  const wholeSecMs = Math.floor(epochMs / 1000) * 1000;
  const parts = getPartsFormatter(timeZone).formatToParts(new Date(wholeSecMs));
  let year = 1970;
  let month = 1;
  let day = 1;
  let weekday = "Thu";
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "weekday") weekday = p.value;
    else if (p.type === "hour") hour = Number(p.value);
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
  }
  if (hour === 24) hour = 0;
  const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    second,
    ymd,
    minutesOfDay: hour * 60 + minute,
  };
}

function getTimeZoneOffsetMinutes(epochMs: number, timeZone: string): number {
  const wholeSecMs = Math.floor(epochMs / 1000) * 1000;
  const p = getDateTimeParts(wholeSecMs, timeZone);
  const asUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtcMs - wholeSecMs) / 60000);
}

function getTimeZoneAbbr(epochMs: number, timeZone: string): string {
  const parts = getAbbrFormatter(timeZone).formatToParts(new Date(epochMs));
  for (const p of parts) {
    if (p.type === "timeZoneName" && p.value) return p.value;
  }
  return formatUtcOffset(getTimeZoneOffsetMinutes(epochMs, timeZone));
}

function localDateTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMinutes(guessUtc, timeZone);
  const pass1 = guessUtc - offset1 * 60000;
  const offset2 = getTimeZoneOffsetMinutes(pass1, timeZone);
  return guessUtc - offset2 * 60000;
}

function getTodayYmdInTimeZone(timeZone: string): string {
  return getDateTimeParts(Date.now(), timeZone).ymd;
}

function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

function getDayDelta(refYmd: string, cityYmd: string): number {
  const a = parseYmd(refYmd);
  const b = parseYmd(cityYmd);
  if (!a || !b) return 0;
  const aMs = Date.UTC(a.year, a.month - 1, a.day);
  const bMs = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((bMs - aMs) / 86400000);
}

function formatDayDeltaLabel(delta: number): string {
  if (delta === 0) return "";
  if (delta === 1) return "+1 day";
  if (delta === -1) return "-1 day";
  return delta > 0 ? `+${delta} days` : `${delta} days`;
}

function formatTime12h(minutesOfDay: number): string {
  const mod = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  const h24 = Math.floor(mod / 60);
  const min = mod % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}

function formatShortDateLabel(year: number, month: number, day: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day));
  const wd = WEEKDAYS[dt.getUTCDay()] ?? "";
  const mo = MONTHS[month - 1] ?? "";
  return `${wd}, ${mo} ${day}, ${year}`;
}

function formatCompactDateLabel(year: number, month: number, day: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day));
  const wd = WEEKDAYS[dt.getUTCDay()] ?? "";
  const mo = MONTHS[month - 1] ?? "";
  return `${wd}, ${mo} ${day}`;
}

function classifyMinute(minutesOfDay: number, preset: MeetingPreset): SlotQuality {
  const m = ((minutesOfDay % 1440) + 1440) % 1440;
  if (preset === "personal") {
    if (m >= 480 && m < 1320) return "good";
    if ((m >= 420 && m < 480) || (m >= 1320 && m < 1380)) return "stretch";
    return "sleep";
  }
  if (m >= 540 && m < 1080) return "good";
  if ((m >= 420 && m < 540) || (m >= 1080 && m < 1260)) return "stretch";
  return "sleep";
}

function worstQuality(a: SlotQuality, b: SlotQuality): SlotQuality {
  const rank: Record<SlotQuality, number> = { sleep: 0, stretch: 1, good: 2 };
  return rank[a] <= rank[b] ? a : b;
}

function classifyMeetingInterval(
  startUtcMs: number,
  durationMinutes: number,
  timeZone: string,
  preset: MeetingPreset
): SlotQuality {
  let quality: SlotQuality = "good";
  for (let offset = 0; offset < durationMinutes; offset += 15) {
    const p = getDateTimeParts(startUtcMs + offset * 60000, timeZone);
    quality = worstQuality(quality, classifyMinute(p.minutesOfDay, preset));
    if (quality === "sleep") return "sleep";
  }
  const endParts = getDateTimeParts(startUtcMs + (durationMinutes - 1) * 60000, timeZone);
  return worstQuality(quality, classifyMinute(endParts.minutesOfDay, preset));
}

function scoreCitySlot(
  cities: readonly MeetingCityInput[],
  startUtcMs: number,
  durationMinutes: number,
  preset: MeetingPreset
): { score: number; goodCount: number; stretchCount: number; sleepCount: number } {
  let goodCount = 0;
  let stretchCount = 0;
  let sleepCount = 0;
  let comfortSum = 0;
  const centerTarget = preset === "personal" ? 900 : 810;

  for (const city of cities) {
    const q = classifyMeetingInterval(startUtcMs, durationMinutes, city.timeZone, preset);
    if (q === "good") goodCount += 1;
    else if (q === "stretch") stretchCount += 1;
    else sleepCount += 1;
    const mid = getDateTimeParts(startUtcMs + Math.round(durationMinutes / 2) * 60000, city.timeZone).minutesOfDay;
    const dist = Math.abs(mid - centerTarget);
    comfortSum += Math.max(0, 1 - dist / 720);
  }

  const refMin = getDateTimeParts(startUtcMs, cities[0]!.timeZone).minutesOfDay;
  const minuteAlignBonus = refMin % 60 === 0 ? 0.12 : refMin % 30 === 0 ? 0.06 : 0;
  const score =
    goodCount * 4 +
    stretchCount * 1 -
    sleepCount * 10 +
    (comfortSum / cities.length) * 0.8 +
    minuteAlignBonus;
  return { score, goodCount, stretchCount, sleepCount };
}

function normalizeCityToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9/_\s'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCaseCityFromTz(timeZone: string): string {
  const seg = timeZone.split("/").pop() ?? timeZone;
  return seg.replace(/_/g, " ").slice(0, CITY_LABEL_MAX);
}

function resolveCityEntry(raw: unknown): MeetingCityInput | null {
  let query = "";
  let explicitTz = "";
  if (typeof raw === "string") {
    query = raw.trim();
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.label === "string" && obj.label.trim()) query = obj.label.trim();
    else if (typeof obj.name === "string" && obj.name.trim()) query = obj.name.trim();
    else if (typeof obj.city === "string" && obj.city.trim()) query = obj.city.trim();
    if (typeof obj.timeZone === "string" && obj.timeZone.trim()) explicitTz = obj.timeZone.trim();
    else if (typeof obj.tz === "string" && obj.tz.trim()) explicitTz = obj.tz.trim();
  } else {
    return null;
  }

  if (explicitTz) {
    if (!isValidTimeZone(explicitTz)) return null;
    const label = (query || titleCaseCityFromTz(explicitTz)).slice(0, CITY_LABEL_MAX);
    return { label, timeZone: explicitTz };
  }

  if (!query) return null;
  const norm = normalizeCityToken(query);
  if (!norm) return null;

  // Match exact preset id, label, or alias first so friendly names stay crisp.
  for (const preset of MEETING_PRESET_CITIES) {
    if (
      normalizeCityToken(preset.id) === norm ||
      normalizeCityToken(preset.label) === norm
    ) {
      return { label: preset.label, timeZone: preset.timeZone };
    }
    for (const alias of preset.aliases) {
      if (normalizeCityToken(alias) === norm) {
        const useTyped = alias.length >= 4 && !["india", "china", "japan", "korea", "canada", "mexico", "brazil", "france", "germany", "spain", "sweden", "greece", "egypt", "nigeria", "kenya", "nepal", "uk", "britain", "england", "ireland", "portugal", "netherlands", "holland", "switzerland", "thailand", "malaysia", "australia", "new zealand", "argentina", "south africa", "eastern", "central", "mountain", "pacific"].includes(alias);
        const formatted = query.length <= CITY_LABEL_MAX && useTyped
          ? query.charAt(0).toUpperCase() + query.slice(1)
          : preset.label;
        return { label: formatted, timeZone: preset.timeZone };
      }
    }
  }

  // Exact IANA timezone input (e.g. "Asia/Kolkata", "America/Phoenix")
  if (query.includes("/") && isValidTimeZone(query)) {
    return { label: titleCaseCityFromTz(query), timeZone: query };
  }

  // Case-insensitive match against preset IANA zone
  const tzLower = query.toLowerCase();
  for (const preset of MEETING_PRESET_CITIES) {
    if (preset.timeZone.toLowerCase() === tzLower) {
      return { label: titleCaseCityFromTz(preset.timeZone), timeZone: preset.timeZone };
    }
  }

  // Substring fallback on preset label (e.g. "San Francisco, CA" or "London, UK")
  for (const preset of MEETING_PRESET_CITIES) {
    const labelNorm = normalizeCityToken(preset.label);
    if (norm.includes(labelNorm) && labelNorm.length >= 4) {
      return { label: preset.label, timeZone: preset.timeZone };
    }
  }

  return null;
}

function snapDuration(raw: number): { value: number; snapped: boolean } {
  let best: number = MEETING_DURATIONS[0];
  let bestDist = Math.abs(raw - best);
  for (const d of MEETING_DURATIONS) {
    const dist = Math.abs(raw - d);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return { value: best, snapped: best !== raw };
}

function clampStartMinutes(v: number): number {
  const snapped = Math.round(v / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
  return Math.max(0, Math.min(MAX_START_MINUTES, snapped));
}

function buildInviteLine(
  dateLabel: string,
  durationMinutes: number,
  cities: readonly MeetingCitySlot[]
): string {
  const parts = cities.map((c) => {
    const daySuffix = c.dayDeltaLabel ? ` (${c.dayDeltaLabel})` : "";
    return `${c.label} ${c.startTimeLabel} ${c.tzAbbr}${daySuffix}`;
  });
  return `Meeting · ${dateLabel} (${durationMinutes} min): ${parts.join(" · ")}`;
}

/**
 * Pure DST- and half-hour-offset-aware meeting overlap evaluator using only
 * native `Intl.DateTimeFormat`. Zero network calls or hardcoded UTC offsets.
 */
export function calculateMeetingTimes(input: {
  cities: readonly MeetingCityInput[];
  date: string;
  durationMinutes?: number;
  preset?: MeetingPreset;
  startMinutes?: number;
}): MeetingEvaluation {
  const parsedDate = parseYmd(input.date);
  if (!parsedDate) {
    throw new Error(`Invalid date: ${input.date}`);
  }
  if (input.cities.length < MEETING_MIN_CITIES || input.cities.length > MEETING_MAX_CITIES) {
    throw new Error(`Expected ${MEETING_MIN_CITIES} to ${MEETING_MAX_CITIES} cities.`);
  }
  for (const city of input.cities) {
    if (!isValidTimeZone(city.timeZone)) {
      throw new Error(`Invalid time zone: ${city.timeZone}`);
    }
  }

  const preset: MeetingPreset = input.preset === "personal" ? "personal" : "workday";
  const rawDuration = isFiniteNumber(input.durationMinutes) ? input.durationMinutes : MEETING_DEFAULT_DURATION;
  const durationMinutes = snapDuration(Math.max(15, Math.min(90, rawDuration))).value;
  const refCity = input.cities[0]!;
  const dayStartUtcMs = localDateTimeToUtcMs(
    parsedDate.year,
    parsedDate.month,
    parsedDate.day,
    0,
    0,
    refCity.timeZone
  );

  // Rank every 15-minute slot across the 24-hour span starting at 00:00 in the base city.
  const rankedSlots: MeetingSuggestion[] = [];
  for (let m = 0; m <= MAX_START_MINUTES; m += SLOT_STEP_MINUTES) {
    const slotUtc = dayStartUtcMs + m * 60000;
    const s = scoreCitySlot(input.cities, slotUtc, durationMinutes, preset);
    const refParts = getDateTimeParts(slotUtc, refCity.timeZone);
    rankedSlots.push({
      startMinutes: m,
      startTimeLabel: formatTime12h(refParts.minutesOfDay),
      score: Number(s.score.toFixed(2)),
      goodCount: s.goodCount,
      stretchCount: s.stretchCount,
      sleepCount: s.sleepCount,
    });
  }
  rankedSlots.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.startMinutes - b.startMinutes;
  });

  const bestSlots: MeetingSuggestion[] = [];
  for (const candidate of rankedSlots) {
    if (bestSlots.length >= 3) break;
    const tooClose = bestSlots.some((chosen) => Math.abs(chosen.startMinutes - candidate.startMinutes) < 60);
    if (!tooClose) bestSlots.push(candidate);
  }

  const selectedStartMinutes = isFiniteNumber(input.startMinutes)
    ? clampStartMinutes(input.startMinutes)
    : (bestSlots[0]?.startMinutes ?? 540);
  const startUtcMs = dayStartUtcMs + selectedStartMinutes * 60000;
  const endUtcMs = startUtcMs + durationMinutes * 60000;

  let goodCount = 0;
  let stretchCount = 0;
  let sleepCount = 0;

  const cities: MeetingCitySlot[] = input.cities.map((city) => {
    const startParts = getDateTimeParts(startUtcMs, city.timeZone);
    const endParts = getDateTimeParts(endUtcMs, city.timeZone);
    const offsetMinutes = getTimeZoneOffsetMinutes(startUtcMs, city.timeZone);
    const startDayOffset = getTimeZoneOffsetMinutes(dayStartUtcMs, city.timeZone);
    const endDayOffset = getTimeZoneOffsetMinutes(dayStartUtcMs + 1439 * 60000, city.timeZone);
    const dayDelta = getDayDelta(input.date, startParts.ymd);
    const endDayDelta = getDayDelta(input.date, endParts.ymd);
    const quality = classifyMeetingInterval(startUtcMs, durationMinutes, city.timeZone, preset);
    if (quality === "good") goodCount += 1;
    else if (quality === "stretch") stretchCount += 1;
    else sleepCount += 1;

    const segments: MeetingSegment[] = [];
    for (let segMin = 0; segMin < 1440; segMin += 30) {
      const segUtc = dayStartUtcMs + segMin * 60000;
      const segParts = getDateTimeParts(segUtc, city.timeZone);
      const midParts = getDateTimeParts(segUtc + 15 * 60000, city.timeZone);
      segments.push({
        startMinutes: segMin,
        quality: worstQuality(
          classifyMinute(segParts.minutesOfDay, preset),
          classifyMinute(midParts.minutesOfDay, preset)
        ),
        localMinutes: segParts.minutesOfDay,
      });
    }

    return {
      label: city.label,
      timeZone: city.timeZone,
      offsetMinutes,
      offsetLabel: formatUtcOffset(offsetMinutes),
      tzAbbr: getTimeZoneAbbr(startUtcMs, city.timeZone),
      startLocalMinutes: startParts.minutesOfDay,
      endLocalMinutes: endParts.minutesOfDay,
      startTimeLabel: formatTime12h(startParts.minutesOfDay),
      endTimeLabel: formatTime12h(endParts.minutesOfDay),
      dateLabel: formatCompactDateLabel(startParts.year, startParts.month, startParts.day),
      ymd: startParts.ymd,
      dayDelta,
      dayDeltaLabel: formatDayDeltaLabel(dayDelta),
      endDayDelta,
      quality,
      dstChangesToday: startDayOffset !== endDayOffset,
      segments,
    };
  });

  const referenceDateLabel = formatShortDateLabel(parsedDate.year, parsedDate.month, parsedDate.day);
  const compactRefDate = formatCompactDateLabel(parsedDate.year, parsedDate.month, parsedDate.day);
  const inviteText = buildInviteLine(compactRefDate, durationMinutes, cities);

  return {
    date: input.date,
    referenceDateLabel,
    durationMinutes,
    preset,
    startMinutes: selectedStartMinutes,
    startUtcMs,
    endUtcMs,
    referenceCity: refCity.label,
    goodCount,
    stretchCount,
    sleepCount,
    cities,
    bestSlots,
    inviteText,
  };
}

const PRESET_CLIENT_DATA = MEETING_PRESET_CITIES.map((c) => ({
  id: c.id,
  label: c.label,
  region: c.region,
  timeZone: c.timeZone,
}));

const HTML = buildMcpAppHtml({
  appName: "meeting-time-finder",
  appVersion: "0.1.0",
  title: APP_TITLE,
  extraCss: `
    .app-shell {
      --slot-good: #16A56A;
      --slot-stretch: #E9A426;
      --slot-sleep: #C4BEB2;
      --slot-window: #1B1814;
    }
    [data-theme="dark"] .app-shell {
      --slot-good: #24B878;
      --slot-stretch: #D99B26;
      --slot-sleep: #3D3730;
      --slot-window: #F7F2E8;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .app-shell {
        --slot-good: #24B878;
        --slot-stretch: #D99B26;
        --slot-sleep: #3D3730;
        --slot-window: #F7F2E8;
      }
    }

    .hero-card {
      background: var(--app-tint);
      box-shadow: var(--t-shadow-raised);
    }
    .hero-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .hero-eyebrow {
      font-size: 11.5px;
      font-weight: 800;
      color: var(--app-ink);
      letter-spacing: 0.01em;
    }
    .hero-time {
      margin-top: 6px;
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.25;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }
    .invite-preview {
      margin: 8px 0 0;
      padding: 9px 11px;
      border-radius: 12px;
      background: var(--t-paper);
      color: var(--t-ink-2);
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.4;
      box-shadow: var(--t-inset-well);
      overflow-wrap: anywhere;
    }
    .best-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-top: 10px;
    }
    .best-lbl {
      font-size: 11.5px;
      font-weight: 800;
      color: var(--t-ink-2);
      margin-right: 2px;
    }
    .slider-wrap {
      margin-top: 12px;
    }
    .slider-axis {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      font-weight: 700;
      color: var(--t-ink-3);
      font-variant-numeric: tabular-nums;
      margin-top: 2px;
    }
    .actions-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
    }
    .invite-box {
      margin-top: 10px;
      min-height: 68px;
      font-family: var(--t-mono);
      font-size: 12px;
    }

    .controls-stack {
      display: grid;
      gap: 12px;
    }
    .chip-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 14px;
      padding-top: 2px;
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--t-ink-2);
      font-variant-numeric: tabular-nums;
    }
    .swatch {
      width: 11px;
      height: 11px;
      border-radius: 3px;
      flex: none;
    }
    .swatch.good { background: var(--slot-good); }
    .swatch.stretch { background: var(--slot-stretch); }
    .swatch.sleep { background: var(--slot-sleep); }

    .section-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 10px;
    }
    .section-title {
      font-size: 13px;
      font-weight: 800;
      color: var(--t-ink);
      letter-spacing: -0.01em;
      margin: 0;
    }
    .cities-list {
      display: grid;
      gap: 12px;
    }
    .city-row {
      padding: 11px 12px;
      border-radius: 14px;
      background: var(--t-panel);
      box-shadow: var(--t-inset-well);
      min-width: 0;
    }
    .city-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 8px;
    }
    .city-id {
      min-width: 0;
      flex: 1 1 160px;
    }
    .city-name-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .city-name {
      font-size: 14px;
      font-weight: 800;
      color: var(--t-ink);
      overflow-wrap: anywhere;
    }
    .city-meta {
      margin-top: 2px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--t-ink-3);
      font-variant-numeric: tabular-nums;
    }
    .city-time-wrap {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }
    .city-time {
      font-size: 13.5px;
      font-weight: 800;
      color: var(--t-ink);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .day-pill {
      display: inline-flex;
      align-items: center;
      padding: 3px 8px;
      border-radius: 999px;
      background: var(--t-ink);
      color: var(--t-on-ink);
      font-size: 11px;
      font-weight: 800;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .rm-btn {
      min-height: 30px;
      padding: 0 9px;
      font-size: 11.5px;
    }
    button:disabled {
      opacity: 0.48;
      cursor: not-allowed;
      box-shadow: none;
    }
    .timeline-track {
      position: relative;
      display: flex;
      height: 22px;
      border-radius: 8px;
      overflow: hidden;
      background: var(--slot-sleep);
      cursor: pointer;
      touch-action: manipulation;
    }
    .tl-seg {
      flex: 1 1 0;
      height: 100%;
      min-width: 0;
    }
    .tl-seg + .tl-seg {
      border-left: 1px solid rgba(255, 255, 255, 0.16);
    }
    .tl-seg.good { background: var(--slot-good); }
    .tl-seg.stretch { background: var(--slot-stretch); }
    .tl-seg.sleep { background: var(--slot-sleep); }
    .tl-window {
      position: absolute;
      top: 0;
      bottom: 0;
      border: 2px solid var(--slot-window);
      border-radius: 5px;
      background: rgba(255, 255, 255, 0.22);
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.55) inset;
      pointer-events: none;
      min-width: 6px;
    }
    .tl-axis {
      display: flex;
      justify-content: space-between;
      margin-top: 6px;
      font-size: 11px;
      font-weight: 700;
      color: var(--t-ink-3);
      font-variant-numeric: tabular-nums;
      padding: 0 12px;
    }
    .add-city-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px;
      margin-top: 12px;
      align-items: center;
    }
    @media (max-width: 420px) {
      .add-city-row { grid-template-columns: 1fr; }
      .city-time-wrap { justify-content: flex-start; }
    }
  `,
  bodyHtml: `
    ${renderAppHeader("meeting-time-finder", APP_TITLE, '<span class="pill accent">Time zones</span>')}
    <p class="od-status" id="status" role="status" aria-live="polite">Waiting for cities…</p>
    <div id="content" hidden>
      <section class="card hero-card" aria-live="polite">
        <div class="hero-top">
          <span class="hero-eyebrow" id="hero-eyebrow">—</span>
          <span class="pill ok" id="overlap-pill">—</span>
        </div>
        <div class="hero-time" id="hero-time">—</div>
        <p class="invite-preview" id="invite-preview"></p>
        <div class="best-row" id="best-row"></div>
        <div class="slider-wrap">
          <input
            type="range"
            id="time-slider"
            min="0"
            max="${MAX_START_MINUTES}"
            step="${SLOT_STEP_MINUTES}"
            value="540"
            aria-label="Meeting start time"
          />
          <div class="slider-axis" aria-hidden="true">
            <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>12 AM</span>
          </div>
        </div>
        <div class="actions-row">
          <button id="copy-btn" type="button">Copy invite line</button>
          <button id="reset-btn" class="sec" type="button">Reset</button>
          <span id="copy-status" class="muted" role="status" aria-live="polite"></span>
        </div>
        <textarea id="invite-box" class="invite-box" readonly hidden aria-label="Invite summary"></textarea>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="Meeting settings">
        <div class="controls-stack">
          <div class="grid-2">
            <label class="fld" for="date-input">
              Date (in main city)
              <input id="date-input" type="date" />
            </label>
            <div class="fld">
              <span>Duration</span>
              <div class="chip-group" id="duration-chips" role="group" aria-label="Meeting duration"></div>
            </div>
          </div>
          <div class="fld">
            <span>Hours preset</span>
            <div class="chip-group" id="preset-chips" role="group" aria-label="Hours preset"></div>
          </div>
          <div class="legend" id="legend"></div>
        </div>
      </section>

      <section class="card" style="margin-top: 12px;" aria-label="24-hour overlap bars">
        <div class="section-hdr">
          <h2 class="section-title" id="timeline-title">24-hour overlap</h2>
          <span class="muted">Tap any bar to move the slot</span>
        </div>
        <div class="cities-list" id="cities-list"></div>
        <div class="tl-axis" id="tl-axis" aria-hidden="true">
          <span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span>
        </div>
        <div class="add-city-row">
          <select id="city-select" aria-label="Choose a city to add"></select>
          <button id="add-city-btn" class="sec" type="button">+ Add city</button>
        </div>
      </section>
    </div>
  `,
  scriptJs: `
    const MIN_CITIES = ${MEETING_MIN_CITIES};
    const MAX_CITIES = ${MEETING_MAX_CITIES};
    const DURATIONS = ${JSON.stringify(MEETING_DURATIONS)};
    const STEP_MIN = ${SLOT_STEP_MINUTES};
    const MAX_START = ${MAX_START_MINUTES};
    const PRESET_CITIES = ${JSON.stringify(PRESET_CLIENT_DATA).replace(/</g, "\\u003c")};
    const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    const statusEl = document.getElementById("status");
    const contentEl = document.getElementById("content");
    const sampleBadgeEl = document.getElementById("sample-badge");
    const heroEyebrowEl = document.getElementById("hero-eyebrow");
    const overlapPillEl = document.getElementById("overlap-pill");
    const heroTimeEl = document.getElementById("hero-time");
    const invitePreviewEl = document.getElementById("invite-preview");
    const bestRowEl = document.getElementById("best-row");
    const timeSliderEl = document.getElementById("time-slider");
    const copyBtn = document.getElementById("copy-btn");
    const resetBtn = document.getElementById("reset-btn");
    const copyStatusEl = document.getElementById("copy-status");
    const inviteBoxEl = document.getElementById("invite-box");
    const dateInputEl = document.getElementById("date-input");
    const durationChipsEl = document.getElementById("duration-chips");
    const presetChipsEl = document.getElementById("preset-chips");
    const legendEl = document.getElementById("legend");
    const timelineTitleEl = document.getElementById("timeline-title");
    const citiesListEl = document.getElementById("cities-list");
    const citySelectEl = document.getElementById("city-select");
    const addCityBtn = document.getElementById("add-city-btn");

    const partsFmtCache = new Map();
    const abbrFmtCache = new Map();

    let hasData = false;
    let state = {
      cities: [],
      date: "",
      durationMinutes: 30,
      preset: "workday",
      startMinutes: 540
    };
    let initialSnapshot = null;
    let baseNotes = [];
    let currentInviteText = "";

    function getPartsFmt(tz) {
      let fmt = partsFmtCache.get(tz);
      if (!fmt) {
        fmt = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          weekday: "short",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hourCycle: "h23"
        });
        partsFmtCache.set(tz, fmt);
      }
      return fmt;
    }

    function getAbbrFmt(tz) {
      let fmt = abbrFmtCache.get(tz);
      if (!fmt) {
        fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" });
        abbrFmtCache.set(tz, fmt);
      }
      return fmt;
    }

    function isValidTz(tz) {
      if (typeof tz !== "string" || !tz) return false;
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
        return true;
      } catch {
        return false;
      }
    }

    function parseYmd(ymd) {
      const m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(ymd || "").trim());
      if (!m) return null;
      const year = Number(m[1]);
      const month = Number(m[2]);
      const day = Number(m[3]);
      if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
      const dt = new Date(Date.UTC(year, month - 1, day));
      if (dt.getUTCFullYear() !== year || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) return null;
      return { year, month, day };
    }

    function getParts(epochMs, tz) {
      const whole = Math.floor(epochMs / 1000) * 1000;
      const parts = getPartsFmt(tz).formatToParts(new Date(whole));
      let year = 1970, month = 1, day = 1, hour = 0, minute = 0, second = 0;
      for (const p of parts) {
        if (p.type === "year") year = Number(p.value);
        else if (p.type === "month") month = Number(p.value);
        else if (p.type === "day") day = Number(p.value);
        else if (p.type === "hour") hour = Number(p.value);
        else if (p.type === "minute") minute = Number(p.value);
        else if (p.type === "second") second = Number(p.value);
      }
      if (hour === 24) hour = 0;
      const ymd = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      return { year, month, day, hour, minute, second, ymd, minutesOfDay: hour * 60 + minute };
    }

    function getOffsetMin(epochMs, tz) {
      const whole = Math.floor(epochMs / 1000) * 1000;
      const p = getParts(whole, tz);
      const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      return Math.round((asUtc - whole) / 60000);
    }

    function fmtOffset(offsetMin) {
      const sign = offsetMin >= 0 ? "+" : "-";
      const abs = Math.abs(offsetMin);
      const h = Math.floor(abs / 60);
      const m = abs % 60;
      return m === 0 ? "UTC" + sign + h : "UTC" + sign + h + ":" + String(m).padStart(2, "0");
    }

    function getAbbr(epochMs, tz) {
      const parts = getAbbrFmt(tz).formatToParts(new Date(epochMs));
      for (const p of parts) {
        if (p.type === "timeZoneName" && p.value) return p.value;
      }
      return fmtOffset(getOffsetMin(epochMs, tz));
    }

    function localToUtcMs(y, m, d, h, min, tz) {
      const guess = Date.UTC(y, m - 1, d, h, min, 0);
      const o1 = getOffsetMin(guess, tz);
      const p1 = guess - o1 * 60000;
      const o2 = getOffsetMin(p1, tz);
      return guess - o2 * 60000;
    }

    function dayDelta(refYmd, cityYmd) {
      const a = parseYmd(refYmd);
      const b = parseYmd(cityYmd);
      if (!a || !b) return 0;
      return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);
    }

    function fmtDayDelta(delta) {
      if (delta === 0) return "";
      if (delta === 1) return "+1 day";
      if (delta === -1) return "-1 day";
      return delta > 0 ? "+" + delta + " days" : delta + " days";
    }

    function fmtTime(minOfDay) {
      const mod = ((Math.round(minOfDay) % 1440) + 1440) % 1440;
      const h24 = Math.floor(mod / 60);
      const min = mod % 60;
      const suffix = h24 >= 12 ? "PM" : "AM";
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return h12 + ":" + String(min).padStart(2, "0") + " " + suffix;
    }

    function fmtDateLong(y, m, d) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      return WEEKDAYS[dt.getUTCDay()] + ", " + MONTHS[m - 1] + " " + d + ", " + y;
    }

    function fmtDateCompact(y, m, d) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      return WEEKDAYS[dt.getUTCDay()] + ", " + MONTHS[m - 1] + " " + d;
    }

    function classifyMin(minOfDay, preset) {
      const m = ((minOfDay % 1440) + 1440) % 1440;
      if (preset === "personal") {
        if (m >= 480 && m < 1320) return "good";
        if ((m >= 420 && m < 480) || (m >= 1320 && m < 1380)) return "stretch";
        return "sleep";
      }
      if (m >= 540 && m < 1080) return "good";
      if ((m >= 420 && m < 540) || (m >= 1080 && m < 1260)) return "stretch";
      return "sleep";
    }

    function worstQ(a, b) {
      const r = { sleep: 0, stretch: 1, good: 2 };
      return r[a] <= r[b] ? a : b;
    }

    function classifyInterval(startUtcMs, durationMin, tz, preset) {
      let q = "good";
      for (let off = 0; off < durationMin; off += 15) {
        q = worstQ(q, classifyMin(getParts(startUtcMs + off * 60000, tz).minutesOfDay, preset));
        if (q === "sleep") return "sleep";
      }
      return worstQ(q, classifyMin(getParts(startUtcMs + (durationMin - 1) * 60000, tz).minutesOfDay, preset));
    }

    function qualityLabel(q) {
      if (q === "good") return "Good";
      if (q === "stretch") return "Stretch";
      return "Sleep";
    }

    function qualityPillClass(q) {
      if (q === "good") return "pill ok";
      if (q === "stretch") return "pill warn";
      return "pill bad";
    }

    function scoreSlot(cities, startUtcMs, durationMin, preset) {
      let good = 0, stretch = 0, sleep = 0, comfort = 0;
      const target = preset === "personal" ? 900 : 810;
      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        const q = classifyInterval(startUtcMs, durationMin, c.timeZone, preset);
        if (q === "good") good += 1;
        else if (q === "stretch") stretch += 1;
        else sleep += 1;
        const mid = getParts(startUtcMs + Math.round(durationMin / 2) * 60000, c.timeZone).minutesOfDay;
        comfort += Math.max(0, 1 - Math.abs(mid - target) / 720);
      }
      const refMin = getParts(startUtcMs, cities[0].timeZone).minutesOfDay;
      const align = refMin % 60 === 0 ? 0.12 : refMin % 30 === 0 ? 0.06 : 0;
      return {
        score: Number((good * 4 + stretch - sleep * 10 + (comfort / cities.length) * 0.8 + align).toFixed(2)),
        good,
        stretch,
        sleep
      };
    }

    function evaluate() {
      const parsed = parseYmd(state.date);
      if (!parsed || state.cities.length < MIN_CITIES) return null;
      const refCity = state.cities[0];
      const dayStartUtc = localToUtcMs(parsed.year, parsed.month, parsed.day, 0, 0, refCity.timeZone);
      const ranked = [];
      for (let m = 0; m <= MAX_START; m += STEP_MIN) {
        const u = dayStartUtc + m * 60000;
        const s = scoreSlot(state.cities, u, state.durationMinutes, state.preset);
        ranked.push({
          startMinutes: m,
          label: fmtTime(getParts(u, refCity.timeZone).minutesOfDay),
          score: s.score
        });
      }
      ranked.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.startMinutes - b.startMinutes));
      const bestSlots = [];
      for (let i = 0; i < ranked.length && bestSlots.length < 3; i++) {
        const cand = ranked[i];
        if (!bestSlots.some((x) => Math.abs(x.startMinutes - cand.startMinutes) < 60)) {
          bestSlots.push(cand);
        }
      }

      const startUtc = dayStartUtc + state.startMinutes * 60000;
      const endUtc = startUtc + state.durationMinutes * 60000;
      let goodCount = 0, stretchCount = 0, sleepCount = 0;

      const cities = state.cities.map((c) => {
        const sp = getParts(startUtc, c.timeZone);
        const ep = getParts(endUtc, c.timeZone);
        const off = getOffsetMin(startUtc, c.timeZone);
        const offStart = getOffsetMin(dayStartUtc, c.timeZone);
        const offEnd = getOffsetMin(dayStartUtc + 1439 * 60000, c.timeZone);
        const dd = dayDelta(state.date, sp.ymd);
        const q = classifyInterval(startUtc, state.durationMinutes, c.timeZone, state.preset);
        if (q === "good") goodCount += 1;
        else if (q === "stretch") stretchCount += 1;
        else sleepCount += 1;
        const segs = [];
        for (let segMin = 0; segMin < 1440; segMin += 30) {
          const su = dayStartUtc + segMin * 60000;
          const p1 = getParts(su, c.timeZone);
          const p2 = getParts(su + 15 * 60000, c.timeZone);
          segs.push(worstQ(classifyMin(p1.minutesOfDay, state.preset), classifyMin(p2.minutesOfDay, state.preset)));
        }
        return {
          label: c.label,
          timeZone: c.timeZone,
          offsetLabel: fmtOffset(off),
          tzAbbr: getAbbr(startUtc, c.timeZone),
          startTime: fmtTime(sp.minutesOfDay),
          endTime: fmtTime(ep.minutesOfDay),
          dateLabel: fmtDateCompact(sp.year, sp.month, sp.day),
          dayDelta: dd,
          dayDeltaLabel: fmtDayDelta(dd),
          quality: q,
          dstChangesToday: offStart !== offEnd,
          segs
        };
      });

      const refLong = fmtDateLong(parsed.year, parsed.month, parsed.day);
      const refCompact = fmtDateCompact(parsed.year, parsed.month, parsed.day);
      const inviteParts = cities.map((c) => {
        const ds = c.dayDeltaLabel ? " (" + c.dayDeltaLabel + ")" : "";
        return c.label + " " + c.startTime + " " + c.tzAbbr + ds;
      });
      const inviteText = "Meeting \\u00b7 " + refCompact + " (" + state.durationMinutes + " min): " + inviteParts.join(" \\u00b7 ");

      return { refLong, goodCount, stretchCount, sleepCount, cities, bestSlots, inviteText };
    }

    function renderDurationChips() {
      clearEl(durationChipsEl);
      DURATIONS.forEach((d) => {
        const btn = makeEl("button", {
          type: "button",
          className: "chip" + (state.durationMinutes === d ? " active" : ""),
          "aria-pressed": state.durationMinutes === d ? "true" : "false"
        }, d + "m");
        btn.addEventListener("click", () => {
          state.durationMinutes = d;
          render();
        });
        durationChipsEl.appendChild(btn);
      });
    }

    function renderPresetChips() {
      clearEl(presetChipsEl);
      const defs = [
        { id: "workday", label: "Workday (9\\u20136)" },
        { id: "personal", label: "Personal call (8\\u201310)" }
      ];
      defs.forEach((p) => {
        const active = state.preset === p.id;
        const btn = makeEl("button", {
          type: "button",
          className: "chip" + (active ? " active" : ""),
          "aria-pressed": active ? "true" : "false"
        }, p.label);
        btn.addEventListener("click", () => {
          state.preset = p.id;
          render();
        });
        presetChipsEl.appendChild(btn);
      });

      clearEl(legendEl);
      const items = state.preset === "personal"
        ? [
            ["good", "Good: 8 AM\\u201310 PM"],
            ["stretch", "Stretch: 7\\u20138 AM, 10\\u201311 PM"],
            ["sleep", "Sleep: 11 PM\\u20137 AM"]
          ]
        : [
            ["good", "Good: 9 AM\\u20136 PM"],
            ["stretch", "Stretch: 7\\u20139 AM, 6\\u20139 PM"],
            ["sleep", "Sleep: 9 PM\\u20137 AM"]
          ];
      items.forEach((pair) => {
        const el = makeEl("span", { className: "legend-item" });
        el.appendChild(makeEl("span", { className: "swatch " + pair[0], "aria-hidden": "true" }));
        el.appendChild(document.createTextNode(pair[1]));
        legendEl.appendChild(el);
      });
    }

    function renderCitySelect() {
      clearEl(citySelectEl);
      const used = new Set(state.cities.map((c) => c.label.toLowerCase() + "|" + c.timeZone));
      const groups = new Map();
      PRESET_CITIES.forEach((c) => {
        const key = c.label.toLowerCase() + "|" + c.timeZone;
        if (used.has(key)) return;
        if (!groups.has(c.region)) groups.set(c.region, []);
        groups.get(c.region).push(c);
      });
      groups.forEach((list, region) => {
        const og = makeEl("optgroup", { label: region });
        list.forEach((c) => {
          const opt = makeEl("option", { value: c.id }, c.label + " (" + c.timeZone.replace(/_/g, " ") + ")");
          og.appendChild(opt);
        });
        citySelectEl.appendChild(og);
      });
      const full = state.cities.length >= MAX_CITIES || citySelectEl.options.length === 0;
      citySelectEl.disabled = full;
      addCityBtn.disabled = full;
    }

    function render() {
      if (!hasData) return;
      const ev = evaluate();
      if (!ev) return;

      currentInviteText = ev.inviteText;
      const presetTitle = state.preset === "personal" ? "Personal call (8\\u201310)" : "Workday (9\\u20136)";
      heroEyebrowEl.textContent = ev.refLong + " \\u00b7 " + presetTitle;

      const total = ev.cities.length;
      if (ev.goodCount === total) {
        overlapPillEl.className = "pill ok";
        overlapPillEl.textContent = "All " + total + " good";
      } else if (ev.sleepCount > 0) {
        overlapPillEl.className = "pill bad";
        overlapPillEl.textContent = ev.goodCount + " good \\u00b7 " + ev.sleepCount + " sleep";
      } else {
        overlapPillEl.className = "pill warn";
        overlapPillEl.textContent = ev.goodCount + " good \\u00b7 " + ev.stretchCount + " stretch";
      }

      const ref = ev.cities[0];
      heroTimeEl.textContent = ref.startTime + " \\u2013 " + ref.endTime + " " + ref.tzAbbr + " \\u00b7 " + ref.label;
      invitePreviewEl.textContent = ev.inviteText;
      timelineTitleEl.textContent = "24-hour overlap (aligned to " + ref.label + ")";

      timeSliderEl.value = String(state.startMinutes);
      timeSliderEl.setAttribute("aria-valuetext", ref.startTime + " " + ref.tzAbbr + " in " + ref.label);
      dateInputEl.value = state.date;

      clearEl(bestRowEl);
      bestRowEl.appendChild(makeEl("span", { className: "best-lbl" }, "Best times:"));
      ev.bestSlots.forEach((slot) => {
        const active = slot.startMinutes === state.startMinutes;
        const btn = makeEl("button", {
          type: "button",
          className: "chip" + (active ? " active" : ""),
          "aria-pressed": active ? "true" : "false"
        }, slot.label);
        btn.addEventListener("click", () => {
          state.startMinutes = slot.startMinutes;
          render();
        });
        bestRowEl.appendChild(btn);
      });

      renderDurationChips();
      renderPresetChips();
      renderCitySelect();

      clearEl(citiesListEl);
      const canRemove = state.cities.length > MIN_CITIES;
      const winStartPct = (state.startMinutes / 1440) * 100;
      const winEndMin = state.startMinutes + state.durationMinutes;
      const primaryWidthPct = ((Math.min(1440, winEndMin) - state.startMinutes) / 1440) * 100;
      const wrapWidthPct = winEndMin > 1440 ? ((winEndMin - 1440) / 1440) * 100 : 0;

      ev.cities.forEach((city, idx) => {
        const row = makeEl("div", { className: "city-row" });
        const top = makeEl("div", { className: "city-top" });

        const idWrap = makeEl("div", { className: "city-id" });
        const nameLine = makeEl("div", { className: "city-name-line" });
        nameLine.appendChild(makeEl("span", { className: "city-name" }, city.label));
        if (idx === 0) nameLine.appendChild(makeEl("span", { className: "pill accent" }, "Main"));
        nameLine.appendChild(makeEl("span", { className: qualityPillClass(city.quality) }, qualityLabel(city.quality)));
        if (city.dstChangesToday) nameLine.appendChild(makeEl("span", { className: "pill warn" }, "DST changes today"));
        idWrap.appendChild(nameLine);
        idWrap.appendChild(makeEl("div", { className: "city-meta" }, city.offsetLabel + " \\u00b7 " + city.tzAbbr + " \\u00b7 " + city.dateLabel));
        top.appendChild(idWrap);

        const timeWrap = makeEl("div", { className: "city-time-wrap" });
        timeWrap.appendChild(makeEl("span", { className: "city-time" }, city.startTime + " \\u2013 " + city.endTime));
        if (city.dayDeltaLabel) {
          timeWrap.appendChild(makeEl("span", { className: "day-pill" }, city.dayDeltaLabel));
        }
        const rmBtn = makeEl("button", {
          type: "button",
          className: "sec rm-btn",
          "aria-label": "Remove " + city.label
        }, "Remove");
        rmBtn.disabled = !canRemove;
        rmBtn.addEventListener("click", () => {
          if (state.cities.length <= MIN_CITIES) return;
          state.cities.splice(idx, 1);
          render();
          MCP_BRIDGE.reportSize(false);
        });
        timeWrap.appendChild(rmBtn);
        top.appendChild(timeWrap);
        row.appendChild(top);

        const track = makeEl("div", {
          className: "timeline-track",
          role: "img",
          "aria-label": city.label + " " + city.startTime + " to " + city.endTime + (city.dayDeltaLabel ? " " + city.dayDeltaLabel : "") + ", " + qualityLabel(city.quality)
        });
        city.segs.forEach((q) => {
          track.appendChild(makeEl("span", { className: "tl-seg " + q }));
        });
        const win = makeEl("div", { className: "tl-window" });
        win.style.left = winStartPct.toFixed(2) + "%";
        win.style.width = Math.max(0.8, primaryWidthPct).toFixed(2) + "%";
        track.appendChild(win);
        if (wrapWidthPct > 0) {
          const wrapWin = makeEl("div", { className: "tl-window" });
          wrapWin.style.left = "0%";
          wrapWin.style.width = Math.max(0.8, wrapWidthPct).toFixed(2) + "%";
          track.appendChild(wrapWin);
        }
        track.addEventListener("click", (evClick) => {
          const rect = track.getBoundingClientRect();
          if (!rect || rect.width <= 0) return;
          const ratio = Math.max(0, Math.min(1, (evClick.clientX - rect.left) / rect.width));
          const snapped = Math.max(0, Math.min(MAX_START, Math.round((ratio * 1440) / STEP_MIN) * STEP_MIN));
          state.startMinutes = snapped;
          render();
        });
        row.appendChild(track);
        citiesListEl.appendChild(row);
      });

      copyStatusEl.textContent = "";
      if (!inviteBoxEl.hidden) {
        inviteBoxEl.value = currentInviteText;
      }
    }

    function applyData(sc, extraNote) {
      if (!sc || !Array.isArray(sc.cities) || sc.cities.length < MIN_CITIES) {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "Include 2 to 6 recognized cities or time zones.", "error");
        return;
      }
      const cleanCities = [];
      for (let i = 0; i < sc.cities.length && cleanCities.length < MAX_CITIES; i++) {
        const c = sc.cities[i];
        if (!c || typeof c !== "object") continue;
        if (typeof c.timeZone !== "string" || !isValidTz(c.timeZone)) continue;
        const label = typeof c.label === "string" && c.label.trim() ? c.label.trim().slice(0, ${CITY_LABEL_MAX}) : c.timeZone;
        cleanCities.push({ label, timeZone: c.timeZone });
      }
      if (cleanCities.length < MIN_CITIES || !parseYmd(sc.date)) {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "Include 2 to 6 valid cities and a YYYY-MM-DD date.", "error");
        return;
      }

      hasData = true;
      state = {
        cities: cleanCities,
        date: String(sc.date),
        durationMinutes: DURATIONS.includes(sc.durationMinutes) ? sc.durationMinutes : 30,
        preset: sc.preset === "personal" ? "personal" : "workday",
        startMinutes: isFiniteNum(sc.startMinutes)
          ? Math.max(0, Math.min(MAX_START, Math.round(sc.startMinutes / STEP_MIN) * STEP_MIN))
          : 540
      };
      initialSnapshot = {
        cities: state.cities.map((c) => ({ label: c.label, timeZone: c.timeZone })),
        date: state.date,
        durationMinutes: state.durationMinutes,
        preset: state.preset,
        startMinutes: state.startMinutes
      };
      baseNotes = [];
      if (sc.isSample === true) baseNotes.push("Showing a sample across New York, London, and Mumbai. Change cities below or ask in chat.");
      if (typeof sc.assumedNote === "string" && sc.assumedNote) baseNotes.push(sc.assumedNote);
      if (isFiniteNum(sc.droppedCount) && sc.droppedCount > 0) {
        baseNotes.push(sc.droppedCount + (sc.droppedCount === 1 ? " unknown city was" : " unknown cities were") + " left out.");
      }
      if (extraNote) baseNotes.push(extraNote);
      if (sampleBadgeEl) sampleBadgeEl.hidden = sc.isSample !== true;
      setBanner(statusEl, baseNotes.join(" "), baseNotes.length > 0 ? "note" : "");
      contentEl.hidden = false;
      inviteBoxEl.hidden = true;
      render();
      MCP_BRIDGE.reportSize(false);
    }

    timeSliderEl.addEventListener("input", () => {
      const v = Number(timeSliderEl.value);
      if (!Number.isFinite(v)) return;
      state.startMinutes = Math.max(0, Math.min(MAX_START, Math.round(v / STEP_MIN) * STEP_MIN));
      render();
    });

    dateInputEl.addEventListener("change", () => {
      if (parseYmd(dateInputEl.value)) {
        state.date = dateInputEl.value;
        render();
      } else {
        dateInputEl.value = state.date;
      }
    });

    addCityBtn.addEventListener("click", () => {
      if (!hasData || state.cities.length >= MAX_CITIES) return;
      const chosenId = citySelectEl.value;
      const found = PRESET_CITIES.find((c) => c.id === chosenId);
      if (!found) return;
      state.cities.push({ label: found.label, timeZone: found.timeZone });
      render();
      MCP_BRIDGE.reportSize(false);
    });

    resetBtn.addEventListener("click", () => {
      if (!initialSnapshot) return;
      state = {
        cities: initialSnapshot.cities.map((c) => ({ label: c.label, timeZone: c.timeZone })),
        date: initialSnapshot.date,
        durationMinutes: initialSnapshot.durationMinutes,
        preset: initialSnapshot.preset,
        startMinutes: initialSnapshot.startMinutes
      };
      inviteBoxEl.hidden = true;
      copyStatusEl.textContent = "";
      render();
      MCP_BRIDGE.reportSize(false);
    });

    let copyGen = 0;
    copyBtn.addEventListener("click", async () => {
      if (!hasData || !currentInviteText) return;
      const gen = ++copyGen;
      const text = currentInviteText;
      const ok = await copyText(text);
      if (gen !== copyGen || text !== currentInviteText) return;
      if (ok) {
        copyStatusEl.textContent = "Invite line copied.";
        inviteBoxEl.hidden = true;
      } else {
        copyStatusEl.textContent = "Could not copy automatically \\u2014 select the line below and copy it.";
        inviteBoxEl.value = text;
        inviteBoxEl.hidden = false;
        MCP_BRIDGE.reportSize(false);
      }
    });

    MCP_BRIDGE.onToolInput((params) => {
      if (params && params.arguments && Array.isArray(params.arguments.cities)) {
        setBanner(statusEl, "Previewing incoming cities…", "note");
      }
    });

    MCP_BRIDGE.onToolResult((res) => {
      if (res && res.isError) {
        hasData = false;
        initialSnapshot = null;
        clearEl(citiesListEl);
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, extractToolError(res), "error");
        MCP_BRIDGE.reportSize(false);
        return;
      }
      const sc = res && res.structuredContent;
      if (sc && Array.isArray(sc.cities)) {
        applyData(sc);
      } else {
        hasData = false;
        contentEl.hidden = true;
        if (sampleBadgeEl) sampleBadgeEl.hidden = true;
        setBanner(statusEl, "No cities returned by tool.", "error");
      }
    });
  `,
});

function formatSampleResult(date: string) {
  const evaluation = calculateMeetingTimes({
    cities: MEETING_DEFAULT_CITIES,
    date,
    durationMinutes: MEETING_DEFAULT_DURATION,
    preset: MEETING_DEFAULT_PRESET,
  });
  return {
    content: [
      {
        type: "text" as const,
        text: `Comparing New York, London, and Mumbai (sample data). Best slot: ${evaluation.inviteText}`,
      },
    ],
    structuredContent: {
      ...evaluation,
      isSample: true,
    },
  };
}

export const meetingTimeFinderApp: SeedMcpAppSpec = createSeedAppSpec({
  slug: "meeting-time-finder",
  name: APP_TITLE,
  version: "0.1.0",
  uiUri: "ui://meeting-time-finder/index.html",
  uiTitle: APP_TITLE,
  html: HTML,
  cspPolicy: {
    connectDomains: [],
    resourceDomains: [],
    frameDomains: [],
    baseUriDomains: [],
  },
  tools: [
    {
      name: "open_meeting_time_finder",
      title: "Meeting Time Finder",
      description:
        "Compare 2 to 6 cities across a 24-hour overlap timeline with DST and half-hour offset accuracy and copyable invite text.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          cities: {
            type: "array",
            minItems: MEETING_MIN_CITIES,
            maxItems: MEETING_MAX_CITIES,
            description:
              "2 to 6 city names or IANA time zones (e.g. 'New York', 'London', 'Asia/Kolkata'). Omit all fields to open the sample.",
            items: {
              type: "string",
              minLength: 1,
              maxLength: CITY_LABEL_MAX + 24,
              description: "City name (e.g. 'Mumbai', 'London') or IANA time zone (e.g. 'Asia/Kolkata').",
            },
          },
          date: {
            type: "string",
            pattern: "^\\d{4}-\\d{2}-\\d{2}$",
            description: "Meeting date in YYYY-MM-DD format (in the first city). Defaults to today.",
          },
          durationMinutes: {
            type: "number",
            enum: [...MEETING_DURATIONS],
            description: "Meeting length in minutes: 15, 30, 45, 60, or 90. Defaults to 30.",
          },
          preset: {
            type: "string",
            enum: ["workday", "personal"],
            description: "Hour window: 'workday' (9 AM–6 PM) or 'personal' (8 AM–10 PM). Defaults to 'workday'.",
          },
          startMinutes: {
            type: "number",
            minimum: 0,
            maximum: MAX_START_MINUTES,
            description:
              "Optional starting time as minutes past midnight in the first city (0–1425, 15-min steps). Omit to pick the best overlap.",
          },
        },
      },
      visibility: ["model", "app"],
      uiResourceUri: "ui://meeting-time-finder/index.html",
    },
  ],
  fixture: {
    mode: "fixture",
    defaultTheme: "light",
    viewportPreset: "inline",
    starterPrompts: [
      "Find a 30-minute meeting time for New York, London, and Mumbai",
      "Compare San Francisco, London, and Tokyo for a personal call",
    ],
    initialToolCall: {
      name: "open_meeting_time_finder",
      arguments: {},
    },
    responses: [
      {
        toolName: "open_meeting_time_finder",
        delayMs: 60,
        result: formatSampleResult("2026-12-27"),
      },
    ],
  },
  handleToolCall(_toolName, args) {
    const hasCities = args.cities !== undefined;
    const hasDate = args.date !== undefined;
    const hasDuration = args.durationMinutes !== undefined;
    const hasPreset = args.preset !== undefined;
    const hasStart = args.startMinutes !== undefined;

    if (!hasCities && !hasDate && !hasDuration && !hasPreset && !hasStart) {
      return formatSampleResult(getTodayYmdInTimeZone(MEETING_DEFAULT_CITIES[0]!.timeZone));
    }

    if (hasCities && !Array.isArray(args.cities)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: send a list of 2 to 6 cities or IANA time zones (for example, New York, London, Mumbai).",
          },
        ],
      };
    }

    if (hasDate && (typeof args.date !== "string" || !parseYmd(args.date))) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: date must be a valid calendar date in YYYY-MM-DD format.",
          },
        ],
      };
    }

    if (
      hasDuration &&
      (!isFiniteNumber(args.durationMinutes) || args.durationMinutes < 15 || args.durationMinutes > 90)
    ) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: durationMinutes must be a number from 15 to 90 (15, 30, 45, 60, or 90).",
          },
        ],
      };
    }

    if (hasPreset && args.preset !== "workday" && args.preset !== "personal") {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Invalid input: preset must be 'workday' or 'personal'.",
          },
        ],
      };
    }

    if (
      hasStart &&
      (!isFiniteNumber(args.startMinutes) || args.startMinutes < 0 || args.startMinutes > MAX_START_MINUTES)
    ) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: startMinutes must be a number from 0 to ${MAX_START_MINUTES} (minutes past midnight in the first city).`,
          },
        ],
      };
    }

    const assumedDefaults: string[] = [];
    const assumedPhrases = new Set<string>();
    const notes: string[] = [];
    let dropped = 0;

    let validCities: MeetingCityInput[] = [];
    if (!hasCities || (Array.isArray(args.cities) && args.cities.length === 0)) {
      validCities = MEETING_DEFAULT_CITIES.map((c) => ({ ...c }));
      assumedDefaults.push("cities=New York, London, Mumbai");
      assumedPhrases.add("New York, London, and Mumbai");
    } else {
      const seen = new Set<string>();
      const rawCities = (args.cities as unknown[]).slice(0, MEETING_MAX_CITIES);
      for (const raw of rawCities) {
        const resolved = resolveCityEntry(raw);
        if (!resolved) {
          dropped += 1;
          continue;
        }
        const key = `${resolved.label.toLowerCase()}|${resolved.timeZone}`;
        if (seen.has(key)) {
          dropped += 1;
          continue;
        }
        seen.add(key);
        validCities.push(resolved);
      }
      if ((args.cities as unknown[]).length > MEETING_MAX_CITIES) {
        assumedDefaults.push(`truncated to first ${MEETING_MAX_CITIES} of ${(args.cities as unknown[]).length} cities`);
        notes.push(`Only the first ${MEETING_MAX_CITIES} of ${(args.cities as unknown[]).length} cities are shown.`);
      }
    }

    if (validCities.length < MEETING_MIN_CITIES) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Invalid input: include ${MEETING_MIN_CITIES} to ${MEETING_MAX_CITIES} recognized cities or IANA time zones (for example, New York, London, Mumbai, or Asia/Kolkata).`,
          },
        ],
      };
    }

    const date = hasDate ? (args.date as string).trim() : getTodayYmdInTimeZone(validCities[0]!.timeZone);
    if (!hasDate) {
      assumedDefaults.push(`date=${date}`);
      assumedPhrases.add(`today (${date})`);
    }

    let durationMinutes: number = MEETING_DEFAULT_DURATION;
    if (hasDuration) {
      const snapped = snapDuration(args.durationMinutes as number);
      durationMinutes = snapped.value;
      if (snapped.snapped) {
        assumedDefaults.push(`durationMinutes=${durationMinutes} (nearest preset to ${args.durationMinutes})`);
        assumedPhrases.add(`${durationMinutes} min (nearest preset)`);
      }
    } else {
      assumedDefaults.push(`durationMinutes=${MEETING_DEFAULT_DURATION}`);
      assumedPhrases.add(`${MEETING_DEFAULT_DURATION} min`);
    }

    const preset: MeetingPreset = hasPreset ? (args.preset as MeetingPreset) : MEETING_DEFAULT_PRESET;
    if (!hasPreset) {
      assumedDefaults.push(`preset=${MEETING_DEFAULT_PRESET}`);
      assumedPhrases.add("workday hours (9 AM–6 PM)");
    }

    const evaluation = calculateMeetingTimes({
      cities: validCities,
      date,
      durationMinutes,
      preset,
      startMinutes: hasStart ? (args.startMinutes as number) : undefined,
    });

    if (assumedPhrases.size > 0) {
      notes.unshift(`We used ${joinPhrases([...assumedPhrases])}. Change them below.`);
    }

    const summaryParts = [
      `Comparing ${validCities.length} cities on ${evaluation.referenceDateLabel} (${durationMinutes} min, ${preset === "personal" ? "personal call" : "workday"} hours).`,
      evaluation.inviteText,
    ];
    if (dropped > 0) {
      summaryParts.push(`${dropped} invalid or duplicate ${dropped === 1 ? "city was" : "cities were"} left out.`);
    }
    if (assumedDefaults.length > 0) {
      summaryParts.push(`Assumed defaults: ${assumedDefaults.join("; ")}.`);
    }

    return {
      content: [{ type: "text", text: summaryParts.join(" ") }],
      structuredContent: {
        ...evaluation,
        isSample: false,
        ...(assumedDefaults.length > 0
          ? { assumedDefaults, assumedNote: notes.join(" ") }
          : {}),
        ...(dropped > 0 ? { droppedCount: dropped } : {}),
      },
    };
  },
});
