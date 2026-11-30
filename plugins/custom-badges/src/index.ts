// Ported from the LiquidGlass Vencord plugin's badge editor. Everything here
// rewrites what this client is told about a profile, so only you see it.

const KEY = "badges";
const BADGE_ID_BASE = 800_000;

// Discord's own badge art (cdn.discordapp.com/badge-icons/<hash>.png), checked
// against the CDN tier by tier.
const NITRO = {
  nitro: { label: "Nitro", months: 0, id: "premium", icon: "2ba85e8026a8614b640c2837bcdfe21b" },
  bronze: { label: "Bronze (1 month)", months: 1, id: "premium_tenure_1_month_v2", icon: "4f33c4a9c64ce221936bd256c356f91f" },
  silver: { label: "Silver (3 months)", months: 3, id: "premium_tenure_3_month_v2", icon: "4514fab914bdbfb4ad2fa23df76121a6" },
  gold: { label: "Gold (6 months)", months: 6, id: "premium_tenure_6_month_v2", icon: "2895086c18d5531d499862e41d1155a6" },
  platinum: { label: "Platinum (1 year)", months: 12, id: "premium_tenure_12_month_v2", icon: "0334688279c8359120922938dcb1d6f8" },
  diamond: { label: "Diamond (2 years)", months: 24, id: "premium_tenure_24_month_v2", icon: "0d61871f72bb9a33a7ae568c1fb4f20a" },
  emerald: { label: "Emerald (3 years)", months: 36, id: "premium_tenure_36_month_v2", icon: "11e2d339068b55d3a506cff34d3780f3" },
  ruby: { label: "Ruby (5 years)", months: 60, id: "premium_tenure_60_month_v2", icon: "cd5e2cfd9d7f27a8cdcd3e8a8d5dc9f4" },
  opal: { label: "Opal (6 years)", months: 72, id: "premium_tenure_72_month_v2", icon: "5b154df19c53dce2af92c9b61e6be5e2" },
} as const;

const BOOST = {
  m1: { label: "1 month", months: 1, id: "guild_booster_lvl1", icon: "51040c70d4f20a921ad6674ff86fc95c" },
  m2: { label: "2 months", months: 2, id: "guild_booster_lvl2", icon: "0e4080d1d333bc7ad29ef6528b6f2fb7" },
  m3: { label: "3 months", months: 3, id: "guild_booster_lvl3", icon: "72bed924410c304dbe3d00a6e593ff59" },
  m6: { label: "6 months", months: 6, id: "guild_booster_lvl4", icon: "df199d2050d3ed4ebf84d64ae83989f8" },
  m9: { label: "9 months", months: 9, id: "guild_booster_lvl5", icon: "996b3e870e8a22ce519b3a50e6bdd52f" },
  m12: { label: "1 year", months: 12, id: "guild_booster_lvl6", icon: "991c9f39ee33d7537d9f408c3e53141e" },
  m15: { label: "15 months", months: 15, id: "guild_booster_lvl7", icon: "cb3ae83c15e970e8f3d410bc62cb8b99" },
  m18: { label: "18 months", months: 18, id: "guild_booster_lvl8", icon: "7142225d31238f6387d9f09efaa02759" },
  m24: { label: "2 years", months: 24, id: "guild_booster_lvl9", icon: "ec92202290b48d0879b7413d2dde3bab" },
} as const;

type Tier = { label: string; months: number; id: string; icon: string };
type Custom = { url: string; text: string };
type ProfileBadge = { id?: unknown; description?: unknown; icon?: unknown; link?: unknown };

const choice = (tiers: Record<string, Tier>) => [
  { value: "keep", label: "Keep my real one" },
  { value: "none", label: "Hide it" },
  ...Object.entries(tiers).map(([value, t]) => ({ value, label: t.label })),
];

const settings = phoenix.settings.define({
  badges: {
    type: "text",
    title: "Custom badges",
    description: "One per line: an https image link, then | and the hover text. Example: https://i.imgur.com/abc.png | Cool person",
    multiline: true,
    default: phoenix.storage.get<string>(KEY) ?? "",
    onChange(value) {
      phoenix.storage.set(KEY, value);
    },
  },
  first: {
    type: "switch",
    title: "Custom badges first",
    description: "Show them before Discord's badges instead of after",
    default: false,
  },
  nitro: {
    type: "select",
    title: "Nitro badge",
    options: choice(NITRO),
    default: "keep",
  },
  nitroText: {
    type: "text",
    title: "Nitro hover text",
    description: "Leave empty for \"Subscriber since\" a date that fits the tier",
    default: "",
  },
  boost: {
    type: "select",
    title: "Server boost badge",
    options: choice(BOOST),
    default: "keep",
  },
  boostText: {
    type: "text",
    title: "Boost hover text",
    description: "Leave empty for \"Server boosting since\" a date that fits the tier",
    default: "",
  },
  users: {
    type: "text",
    title: "Whose profiles",
    description: "User IDs separated by commas. Leave empty for just you",
    default: "",
  },
});

function toHex(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) out += text.charCodeAt(i).toString(16).padStart(2, "0");
  return out;
}

// Phoenix caches badge details by id, so a badge's id changes with its art or text.
function badgeId(key: string): string {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return String(BADGE_ID_BASE + ((hash >>> 0) % 1_000_000_000));
}

function customBadges(): Custom[] {
  const out: Custom[] = [];
  for (const line of settings.badges.split("\n")) {
    const at = line.indexOf("|");
    const url = (at < 0 ? line : line.slice(0, at)).trim();
    if (!/^https:\/\/[^\s]+$/i.test(url)) continue;
    const text = (at < 0 ? "" : line.slice(at + 1)).trim() || "Custom badge";
    out.push({ url, text });
  }
  return out;
}

async function targets(): Promise<Set<string>> {
  const ids = settings.users.split(",").map((s) => s.trim()).filter((s) => /^\d{15,22}$/.test(s));
  if (!ids.length) {
    const me = (await phoenix.discord.me())?.id;
    if (me) ids.push(me);
  }
  return new Set(ids);
}

async function userIdFromPath(path: string): Promise<string | null> {
  const m = path.match(/^\/users\/(@me|\d+)\/(?:profile|badges)(?:[?#]|$)/);
  if (!m) return null;
  return m[1] === "@me" ? ((await phoenix.discord.me())?.id ?? null) : m[1];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

const monthsBetween = (from: Date, to: Date) =>
  (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) -
  (to.getDate() < from.getDate() ? 1 : 0);

// Keeps the real subscription month and day (today's without one) and moves
// the year back until the chosen tier would have been earned.
function since(real: unknown, months: number): Date {
  const now = new Date();
  const parsed = typeof real === "string" ? new Date(real) : null;
  // Discord's dates are UTC, so read the day in UTC or it can slip a day.
  const [month, day] = parsed && !Number.isNaN(parsed.getTime())
    ? [parsed.getUTCMonth(), parsed.getUTCDate()]
    : [now.getMonth(), now.getDate()];
  const d = new Date(now.getFullYear(), month, day);
  if (d > now) d.setFullYear(d.getFullYear() - 1);
  while (monthsBetween(d, now) < months) d.setFullYear(d.getFullYear() - 1);
  return d;
}

const isNitro = (id: string) => id === "premium" || id.startsWith("premium_tenure");
const isBoost = (id: string) => id.startsWith("guild_booster");

function swapped(kind: "nitro" | "boost", data: Record<string, unknown>): ProfileBadge | null {
  const tiers: Record<string, Tier> = kind === "nitro" ? NITRO : BOOST;
  const tier = tiers[kind === "nitro" ? settings.nitro : settings.boost];
  if (!tier) return null;
  const custom = (kind === "nitro" ? settings.nitroText : settings.boostText).trim();
  const date = shortDate(since(kind === "nitro" ? data.premium_since : data.premium_guild_since, tier.months));
  return {
    id: tier.id,
    description: custom || `${kind === "nitro" ? "Subscriber" : "Server boosting"} since ${date}`,
    icon: tier.icon,
    link: "https://discord.com/settings/premium",
  };
}

phoenix.discord.onResponse(
  { method: "GET", pathPrefix: "/users/", pathSuffix: "/profile" },
  async (res) => {
    if (res.status < 200 || res.status >= 300) return;
    const userId = await userIdFromPath(res.path);
    if (!userId || !(await targets()).has(userId)) return;
    const data = res.json<Record<string, unknown>>();
    if (!isRecord(data)) return;

    const real: ProfileBadge[] = Array.isArray(data.badges) ? data.badges.filter(isRecord) : [];
    const out: ProfileBadge[] = [];
    const placed = { nitro: false, boost: false };
    for (const badge of real) {
      const id = String(badge.id ?? "");
      const kind = isNitro(id) ? "nitro" : isBoost(id) ? "boost" : null;
      const mode = kind && (kind === "nitro" ? settings.nitro : settings.boost);
      if (!kind || mode === "keep") {
        const text = kind && (kind === "nitro" ? settings.nitroText : settings.boostText).trim();
        out.push(text ? { ...badge, description: text } : badge);
        continue;
      }
      if (mode === "none" || placed[kind]) continue;
      const swap = swapped(kind, data);
      if (swap) out.push(swap);
      placed[kind] = true;
    }
    // A tier picked for someone without the real badge goes where Discord puts it.
    for (const kind of ["nitro", "boost"] as const) {
      if (placed[kind]) continue;
      const swap = swapped(kind, data);
      if (swap) kind === "nitro" ? out.unshift(swap) : out.push(swap);
    }

    const custom = customBadges().map((b) => ({
      id: badgeId(b.url + "|" + b.text),
      description: b.text,
      icon: `phx_u_${toHex(b.url)}`,
    }));
    data.badges = settings.first ? [...custom, ...out] : [...out, ...custom];
    return { body: data };
  },
);

// The badge window. `/users/@me/badges` is where you order and hide your own
// badges and saves back to Discord, which rejects ids it never issued.
phoenix.discord.onResponse(
  { method: "GET", pathPrefix: "/users/", pathSuffix: "/badges" },
  async (res) => {
    if (res.path.startsWith("/users/@me/")) return;
    const noBadges = res.status === 404;
    if (!noBadges && (res.status < 200 || res.status >= 300)) return;
    const userId = await userIdFromPath(res.path);
    if (!userId || !(await targets()).has(userId)) return;
    const custom = customBadges();
    if (!custom.length) return;
    const data = noBadges ? {} : res.json<Record<string, unknown>>();
    if (!isRecord(data)) return;
    const art = (url: string) => `https://cdn.discordapp.com/badge-icons/phx_u_${toHex(url)}.png`;
    const injected = custom.map((b) => ({
      badge_id: Number(badgeId(b.url + "|" + b.text)),
      name: b.text,
      description: "",
      rarity: 5,
      simple_icon_url: art(b.url),
      simple_icon_raster_url: art(b.url),
      complex_icon_static_url: art(b.url),
      is_earnable: true,
      owned: true,
      hidden: false,
    }));
    const existing = Array.isArray(data.badges) ? data.badges : [];
    data.badges = settings.first ? [...injected, ...existing] : [...existing, ...injected];
    return noBadges ? { status: 200, body: data } : { body: data };
  },
);
