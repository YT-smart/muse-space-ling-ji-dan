import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const deals = sqliteTable("deals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  category: text("category", { enum: ["Token", "会员", "云服务器", "GPU", "其他"] }).notNull().default("其他"),
  sourceUrl: text("source_url").notNull(),
  sourceDomain: text("source_domain").notNull().default(""),
  requirement: text("requirement").notNull().default(""),
  quota: text("quota").notNull().default(""),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  difficulty: integer("difficulty").notNull().default(2),
  status: text("status", { enum: ["可领", "即将过期", "已结束", "待验证"] }).notNull().default("待验证"),
  notes: text("notes").notNull().default(""),
  tip: text("tip").notNull().default(""),
  isHighPriority: integer("is_high_priority", { mode: "boolean" }).notNull().default(false),
  isArchived: integer("is_archived", { mode: "boolean" }).notNull().default(false),
  isClaimed: integer("is_claimed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// keep legacy type export to avoid breaking anything referencing entries type name
export const entries = deals;
