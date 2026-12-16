import { defineAction, z } from "@hatch/space-sdk";
import type { ActionsModule } from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const CategoryEnum = z.enum(["Token", "会员", "云服务器", "GPU", "其他"]);
const StatusEnum = z.enum(["可领", "即将过期", "已结束", "待验证"]);

const DealSchema = z.object({
  id: z.number(),
  name: z.string(),
  category: CategoryEnum,
  sourceUrl: z.string(),
  sourceDomain: z.string(),
  requirement: z.string(),
  quota: z.string(),
  expiresAt: z.string().nullable(),
  difficulty: z.number(),
  status: StatusEnum,
  notes: z.string(),
  tip: z.string(),
  isHighPriority: z.boolean(),
  isArchived: z.boolean(),
  isClaimed: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type DealOut = z.infer<typeof DealSchema>;

function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    // remove utm params
    const toDelete: string[] = [];
    u.searchParams.forEach((_, k) => { if (k.startsWith("utm_") || k === "ref" || k === "source") toDelete.push(k); });
    toDelete.forEach(k => u.searchParams.delete(k));
    let s = u.toString();
    if (s.endsWith("/") && u.pathname !== "/") s = s.slice(0, -1);
    return s;
  } catch { return raw.trim(); }
}
function domainOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}
function deriveStatus(row: typeof schema.deals.$inferSelect): z.infer<typeof StatusEnum> {
  const now = Date.now();
  if (row.expiresAt) {
    const t = row.expiresAt.getTime();
    if (t < now) return "已结束";
    if (t - now < 24 * 3600 * 1000) return "即将过期";
  }
  if (row.status === "已结束" || row.status === "即将过期") {
    // if no expiry or far future, downgrade即将过期 to 可领 if applicable
    if (row.status === "即将过期" && row.expiresAt && row.expiresAt.getTime() - now >= 24*3600*1000) return "可领";
    return row.status;
  }
  return row.status;
}
function computeHighPriority(name: string, requirement: string, quota: string, difficulty: number, expiresAt: Date | null): boolean {
  const text = `${name} ${requirement} ${quota}`.toLowerCase();
  const noCard = text.includes("无信用卡") || text.includes("无需信用卡") || text.includes("免信用卡") || text.includes("no credit card") || text.includes("no card");
  const easy = difficulty <= 2;
  const expiringSoon = expiresAt ? (expiresAt.getTime() - Date.now() < 48*3600*1000 && expiresAt.getTime() > Date.now()) : false;
  const large = /\$[1-9]\d{2,}|\$[1-9]\d{3,}|1000|10,000|1m tokens|1b tokens/i.test(quota);
  return (noCard && easy) || expiringSoon || (large && easy);
}
function toDeal(row: typeof schema.deals.$inferSelect): DealOut {
  const status = deriveStatus(row);
  return {
    id: row.id,
    name: row.name,
    category: row.category as z.infer<typeof CategoryEnum>,
    sourceUrl: row.sourceUrl,
    sourceDomain: row.sourceDomain,
    requirement: row.requirement,
    quota: row.quota,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    difficulty: row.difficulty,
    status,
    notes: row.notes,
    tip: row.tip,
    isHighPriority: row.isHighPriority || computeHighPriority(row.name, row.requirement, row.quota, row.difficulty, row.expiresAt),
    isArchived: row.isArchived,
    isClaimed: row.isClaimed,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const ExtractedDeal = z.object({
  name: z.string(),
  category: CategoryEnum,
  requirement: z.string(),
  quota: z.string(),
  difficulty: z.number().min(1).max(5),
  tip: z.string(),
  notes: z.string(),
});
const ExtractedList = z.object({
  deals: z.array(z.object({
    index: z.number(),
    name: z.string(),
    category: CategoryEnum,
    requirement: z.string(),
    quota: z.string(),
    difficulty: z.number().min(1).max(5),
    tip: z.string(),
    notes: z.string(),
  })),
});

export const Actions = {
  listDeals: defineAction({
    description: "列出所有福利，看板主数据，支持分类/状态/搜索/归档筛选",
    request: z.object({
      category: z.string().optional(),
      status: z.string().optional(),
      query: z.string().optional(),
      archived: z.boolean().default(false),
      limit: z.number().int().positive().max(200).default(100),
    }),
    response: z.object({ deals: z.array(DealSchema), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals).orderBy(desc(schema.deals.createdAt)).limit(300);
      let deals = rows.map(toDeal);
      deals = deals.filter(d => d.isArchived === args.archived);
      if (args.category && args.category !== "全部") deals = deals.filter(d => d.category === args.category);
      if (args.status && args.status !== "全部") deals = deals.filter(d => d.status === args.status);
      if (args.query) {
        const q = args.query.toLowerCase();
        deals = deals.filter(d => (d.name + d.quota + d.requirement + d.notes + d.sourceDomain).toLowerCase().includes(q));
      }
      // sort: high priority first, then expiresAt asc (null last), then created desc
      deals.sort((a, b) => {
        if (a.isHighPriority !== b.isHighPriority) return a.isHighPriority ? -1 : 1;
        if (a.expiresAt && b.expiresAt) return new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime();
        if (a.expiresAt && !b.expiresAt) return -1;
        if (!a.expiresAt && b.expiresAt) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      return { deals: deals.slice(0, args.limit), total: deals.length };
    },
  }),

  getDashboard: defineAction({
    description: "获取看板统计：总数、可领、24小时内到期、高优先级、已归档",
    request: z.object({}),
    response: z.object({
      total: z.number(), claimable: z.number(), expiring24h: z.number(), highPriority: z.number(), archived: z.number(), ended: z.number(),
      expiringSoon: z.array(DealSchema),
      lastUpdated: z.string().nullable(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals).orderBy(desc(schema.deals.updatedAt));
      const deals = rows.map(toDeal);
      const active = deals.filter(d => !d.isArchived);
      const expiring = active.filter(d => d.expiresAt && new Date(d.expiresAt).getTime() - Date.now() < 24*3600*1000 && new Date(d.expiresAt).getTime() > Date.now());
      expiring.sort((a,b) => new Date(a.expiresAt!).getTime() - new Date(b.expiresAt!).getTime());
      return {
        total: active.length,
        claimable: active.filter(d => d.status === "可领").length,
        expiring24h: expiring.length,
        highPriority: active.filter(d => d.isHighPriority && d.status !== "已结束").length,
        archived: deals.filter(d => d.isArchived).length,
        ended: active.filter(d => d.status === "已结束").length,
        expiringSoon: expiring.slice(0, 10),
        lastUpdated: rows[0] ? rows[0].updatedAt.toISOString() : null,
      };
    },
  }),

  createDeal: defineAction({
    description: "手动新增一条福利，自动去重（同一来源链接不重复录入）",
    request: z.object({
      name: z.string().trim().min(1).max(120),
      category: CategoryEnum.default("其他"),
      sourceUrl: z.string().trim().min(4).max(1000),
      requirement: z.string().max(300).default(""),
      quota: z.string().max(200).default(""),
      expiresAt: z.string().nullable().optional(),
      difficulty: z.number().int().min(1).max(5).default(2),
      status: StatusEnum.default("待验证"),
      notes: z.string().max(500).default(""),
      tip: z.string().max(200).default(""),
    }),
    response: z.object({ id: z.number(), duplicated: z.boolean(), deal: DealSchema.nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const norm = normalizeUrl(args.sourceUrl);
      const existing = await db.select().from(schema.deals);
      const dup = existing.find(r => normalizeUrl(r.sourceUrl) === norm);
      if (dup) return { id: dup.id, duplicated: true, deal: toDeal(dup) };
      const expires = args.expiresAt ? new Date(args.expiresAt) : null;
      const validExpires = expires && !isNaN(expires.getTime()) ? expires : null;
      const hp = computeHighPriority(args.name, args.requirement, args.quota, args.difficulty, validExpires);
      const inserted = await db.insert(schema.deals).values({
        name: args.name, category: args.category, sourceUrl: norm, sourceDomain: domainOf(norm),
        requirement: args.requirement, quota: args.quota, expiresAt: validExpires,
        difficulty: args.difficulty, status: args.status, notes: args.notes, tip: args.tip,
        isHighPriority: hp,
      }).returning();
      ctx.invalidateQueries();
      const row = inserted[0];
      return { id: row ? row.id : 0, duplicated: false, deal: row ? toDeal(row) : null };
    },
  }),

  updateDeal: defineAction({
    description: "编辑一条福利的字段、状态或归档/已领标记",
    request: z.object({
      id: z.number(),
      name: z.string().trim().min(1).max(120).optional(),
      category: CategoryEnum.optional(),
      requirement: z.string().max(300).optional(),
      quota: z.string().max(200).optional(),
      expiresAt: z.string().nullable().optional(),
      difficulty: z.number().int().min(1).max(5).optional(),
      status: StatusEnum.optional(),
      notes: z.string().max(500).optional(),
      tip: z.string().max(200).optional(),
      isArchived: z.boolean().optional(),
      isClaimed: z.boolean().optional(),
      isHighPriority: z.boolean().optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { id, expiresAt, ...rest } = args;
      const patch: Record<string, unknown> = { ...rest, updatedAt: new Date() };
      if (expiresAt !== undefined) patch.expiresAt = expiresAt ? new Date(expiresAt) : null;
      await db.update(schema.deals).set(patch).where(eq(schema.deals.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteDeal: defineAction({
    description: "删除一条福利记录",
    request: z.object({ id: z.number() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.deals).where(eq(schema.deals.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  parseUrl: defineAction({
    description: "粘贴链接自动解析：检索该链接相关信息并用模型提取福利字段，返回可确认的草稿（不直接入库）",
    request: z.object({ url: z.string().trim().min(4).max(1000) }),
    response: z.object({
      duplicated: z.boolean(),
      existingId: z.number().nullable(),
      draft: z.object({
        name: z.string(), category: CategoryEnum, sourceUrl: z.string(), requirement: z.string(), quota: z.string(),
        difficulty: z.number(), tip: z.string(), notes: z.string(), expiresAt: z.string().nullable(),
      }),
    }),
    async handler(ctx, args) {
      const norm = normalizeUrl(args.url);
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.deals);
      const dup = all.find(r => normalizeUrl(r.sourceUrl) === norm);
      // search for context about this URL/domain
      let contextText = "";
      try {
        const res: any = await (ctx.tool as any).web_search(norm);
        const results = res?.content?.results ?? res?.results ?? [];
        contextText = results.slice(0, 3).map((r: any) => `${r.title} — ${r.snippet || ""}`).join("\n");
      } catch {}
      if (!contextText) contextText = `URL: ${norm}, domain: ${domainOf(norm)}`;
      let extracted: z.infer<typeof ExtractedDeal> | null = null;
      try {
        extracted = await ctx.inference.complete(
          `From the following web info about a possible AI free benefit / free trial page, extract the benefit details in Chinese where possible. If uncertain, keep requirement/quota short and factual, difficulty 2-3, category one of Token/会员/云服务器/GPU/其他.\nURL: ${norm}\nInfo:\n${contextText.slice(0, 3000)}`,
          { schema: ExtractedDeal }
        );
      } catch {}
      const draft = extracted ? {
        name: extracted.name.slice(0, 120), category: extracted.category, sourceUrl: norm,
        requirement: extracted.requirement, quota: extracted.quota, difficulty: extracted.difficulty,
        tip: extracted.tip, notes: extracted.notes, expiresAt: null as string | null,
      } : {
        name: domainOf(norm) ? `${domainOf(norm)} 福利` : "新福利", category: "其他" as const, sourceUrl: norm,
        requirement: "", quota: "", difficulty: 2, tip: "打开链接确认领取条件后手动领取", notes: "自动解析信息有限，请核对官网说明", expiresAt: null as string | null,
      };
      return { duplicated: !!dup, existingId: dup ? dup.id : null, draft };
    },
  }),

  discoverDeals: defineAction({
    description: "低频检索海外AI社区/官网/云厂商的新免费福利，去重后写入看板（定时刷新用）",
    request: z.object({}),
    response: z.object({ found: z.number(), added: z.number(), skippedDuplicate: z.number(), message: z.string() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existingRows = await db.select().from(schema.deals);
      const existingUrls = new Set(existingRows.map(r => normalizeUrl(r.sourceUrl)));
      const queries = [
        "free LLM API credits tokens no credit card",
        "free GPU cloud credits trial RunPod Lambda Colab",
        "free cloud server credits AI startup trial",
        "AI tool free trial membership invite bonus credits",
        "OpenRouter Groq Gemini free tier API",
      ];
      type Candidate = { title: string; url: string; snippet: string; source: string };
      const candidates: Candidate[] = [];
      const seen = new Set<string>();
      for (const q of queries) {
        try {
          const res: any = await (ctx.tool as any).web_search(q);
          const results = res?.content?.results ?? res?.results ?? [];
          for (const r of results.slice(0, 5)) {
            if (!r.url) continue;
            const norm = normalizeUrl(r.url);
            if (existingUrls.has(norm) || seen.has(norm)) continue;
            // skip obvious index/list pages that are not a provider itself? keep but mark 待验证 later; filter news-only domains low value
            seen.add(norm);
            candidates.push({ title: r.title || "", url: norm, snippet: (r.snippet || "").slice(0, 900), source: r.source || domainOf(norm) });
          }
        } catch {}
      }
      if (candidates.length === 0) return { found: 0, added: 0, skippedDuplicate: 0, message: "本次检索没有发现新的未录入福利" };
      const limited = candidates.slice(0, 12);
      let extractedList: z.infer<typeof ExtractedList> | null = null;
      try {
        const prompt = `You are curating AI free benefits. For each candidate below, extract a concise benefit entry in Chinese. Only include candidates that are an actual provider/program offering free tokens/credits/membership/GPU/cloud (not pure news articles). If a candidate is just a blog comparison, still extract the main provider it describes if the URL is the provider or a credible guide — set category accordingly and notes to mention source. Difficulty 1=easiest no card, 5=hard application.\n\n` +
          limited.map((c, i) => `[${i}] ${c.title}\nURL: ${c.url}\n${c.snippet}`).join("\n\n");
        extractedList = await ctx.inference.complete(prompt, { schema: ExtractedList });
      } catch {}
      let added = 0;
      if (extractedList && extractedList.deals.length > 0) {
        for (const d of extractedList.deals) {
          const cand = limited[d.index];
          if (!cand) continue;
          if (existingUrls.has(cand.url)) continue;
          const hp = computeHighPriority(d.name, d.requirement, d.quota, d.difficulty, null);
          try {
            await db.insert(schema.deals).values({
              name: d.name.slice(0, 120), category: d.category, sourceUrl: cand.url, sourceDomain: domainOf(cand.url),
              requirement: d.requirement.slice(0, 300), quota: d.quota.slice(0, 200), difficulty: Math.min(5, Math.max(1, Math.round(d.difficulty))),
              status: "待验证", notes: d.notes.slice(0, 500), tip: d.tip.slice(0, 200), isHighPriority: hp,
            });
            added++;
            existingUrls.add(cand.url);
          } catch {}
        }
      } else {
        // fallback: insert candidates raw as 待验证
        for (const cand of limited.slice(0, 8)) {
          try {
            await db.insert(schema.deals).values({
              name: cand.title.slice(0, 120) || cand.url, category: "其他", sourceUrl: cand.url, sourceDomain: domainOf(cand.url),
              requirement: "", quota: "", difficulty: 3, status: "待验证", notes: cand.snippet.slice(0, 300), tip: "打开官网确认免费额度与门槛", isHighPriority: false,
            });
            added++;
          } catch {}
        }
      }
      // auto-archive ended & refresh statuses timestamps
      ctx.invalidateQueries();
      return { found: candidates.length, added, skippedDuplicate: candidates.length - added, message: `检索完成：发现 ${candidates.length} 条候选，新增 ${added} 条` };
    },
  }),

  dailyDigest: defineAction({
    description: "每日汇总：更新状态、归档已结束超过7天的福利、置顶24小时内到期预警",
    request: z.object({}),
    response: z.object({ expiring24h: z.number(), ended: z.number(), archived: z.number(), active: z.number(), message: z.string(), expiringNames: z.array(z.string()) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals);
      const now = Date.now();
      let expiring = 0, ended = 0, archived = 0, active = 0;
      const names: string[] = [];
      for (const row of rows) {
        if (row.isArchived) continue;
        const st = deriveStatus(row);
        if (st === "即将过期") { expiring++; names.push(row.name); }
        if (st === "已结束") {
          ended++;
          const age = row.expiresAt ? now - row.expiresAt.getTime() : 0;
          if (age > 7 * 24 * 3600 * 1000) {
            await db.update(schema.deals).set({ isArchived: true, status: "已结束", updatedAt: new Date() }).where(eq(schema.deals.id, row.id));
            archived++;
          } else if (row.status !== "已结束") {
            await db.update(schema.deals).set({ status: "已结束", updatedAt: new Date() }).where(eq(schema.deals.id, row.id));
          }
        } else if (st === "即将过期" && row.status !== "即将过期") {
          await db.update(schema.deals).set({ status: "即将过期", isHighPriority: true, updatedAt: new Date() }).where(eq(schema.deals.id, row.id));
        }
        if (st === "可领" || st === "待验证" || st === "即将过期") active++;
      }
      ctx.invalidateQueries();
      return { expiring24h: expiring, ended, archived, active, message: expiring > 0 ? `⚠️ ${expiring} 条福利将在24小时内到期，请优先领取` : "今日无24小时内到期福利", expiringNames: names.slice(0, 10) };
    },
  }),
} satisfies ActionsModule;
