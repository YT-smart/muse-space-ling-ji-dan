# Data Plan

## Context provenance
- `专门监控各类AI相关免费福利，包括：大模型免费Token、AI会员、免费云服务器、GPU额度、邀请奖励、限时活动、内测资格` (verbatim build request; defines categories and scope)
- `看板固定字段：【福利名称｜分类（Token/会员/云服务器/GPU/其他）｜来源链接｜领取门槛｜额度/时长｜到期截止时间｜难度星级｜状态（可领/即将过期/已结束/待验证）｜备注提醒】` (verbatim; becomes DB schema exactly)
- `我也可以手动粘贴新活动链接给你，自动解析信息填入表格` (verbatim; requires parseUrl action)
- `每天做一次汇总，把【即将24小时内到期】的福利置顶预警` (verbatim; requires dailyDigest + top alert strip)
- `本空间内容禁止写入全局记忆` (verbatim; all data stays in artifact app.db only, no memory writes)
- Refresh triggers handed off: low-frequency search + daily digest (defines two cron schedules)

## Tested sources
### ctx.tool.web_search (string query)
**Used by**: discoverDeals, parseUrl
**Test command**: `bun /opt/muse/assets/spaces/ts-runtime/dist/probe-ctx.js < /tmp/probe3.ts` with `(ctx.tool.web_search as any)("AI free credits LLM API free tokens")`
**Sample output**: 4 results incl. OpenRouter free LLM APIs (https://openrouter.ai/blog/tutorials/free-llm-apis-compared/ — 20+ free models, 50/day, no credit card), KDnuggets 5 Free LLM APIs, llmlatency.dev free tiers (OpenRouter, Cohere, GroqCloud, Gemini API). Second probe for GPU: thegrantindex.com free GPU credits (Runpod $1000 Starter, Lambda $1000 via NVIDIA Inception), gmicloud.ai (Colab/Kaggle 60h/week, Lightning AI 80h/month, RunPod $10 signup). Fields returned: title, url, source, snippet, published_at, favicon_url, rank.
**Processing**: discoverDeals runs 4 queries (free LLM tokens, free GPU credits, free cloud server AI trial, AI membership free trial / invite rewards), dedupes by normalized URL, uses ctx.inference.complete with Zod schema to extract structured deal fields, filters expired (expiresAt < now) and low-quality index pages, inserts only new URLs.

### ctx.inference.complete
**Used by**: discoverDeals, parseUrl
**Test command**: probe4 showed error `requires a schema (a Zod schema)` — confirms API requires {messages, schema} with Zod; will use that shape.
**Processing**: extract name/category/requirement/quota/expiresAt/difficulty/tip from search snippet + title; fallback to 待验证 when date unknown.

## Long-term data behavior
- **Refresh policy**: discoverDeals scheduled every 6 hours (low frequency, avoids rate-limit / 风控 per request rule 5); dailyDigest daily at 09:00 Asia/Shanghai. Both also callable manually via 刷新 button. No high-frequency polling from client.
- **Growth**: deals table grows by discovery + manual adds; dedupe on normalized source_url unique index prevents duplicate activity entries.
- **Ordering**: default: high-priority first, then expiresAt ascending (soonest first), then createdAt desc. Archived/已结束 separated.
- **Time semantics**: expiresAt stored as timestamp_ms instant; UI renders in Asia/Shanghai, countdown computed client-side; status auto-derived: <now=已结束, <24h=即将过期.

## Rejected approaches
- **Tried**: web_search with object arg {query:...} and {primary_query:{...}}
  **Why rejected**: probe returned `query.trim is not a function`; string-arg form works and returns real results.
- **Tried**: hard-coding a static list of freebies as seed data
  **Why rejected**: would be stale/fabricated and violates dedupe/freshness rules; instead start empty and populate only via live discoverDeals (post-submit) + user manual adds.

Imagery not needed: data board for text deals/links; no visual subjects, card design uses typographic badges/stars/countdowns instead of photos.
