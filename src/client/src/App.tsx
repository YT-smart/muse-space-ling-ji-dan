import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
const FIELDS = actionFields<typeof Actions>();

type Deal = ApiResponse<typeof api, "listDeals">["deals"][number];
const CATEGORIES = ["全部", "Token", "会员", "云服务器", "GPU", "其他"] as const;
const STATUSES = ["全部", "可领", "即将过期", "待验证", "已结束"] as const;

function stars(n: number) { return "★".repeat(n) + "☆".repeat(5 - n); }
function timeLeft(iso: string | null): string {
  if (!iso) return "长期 / 未注明";
  const diff = new Date(iso).getTime() - Date.now();
  if (diff < 0) return "已过期";
  const h = Math.floor(diff / 3600000);
  if (h < 24) return `剩 ${h} 小时`;
  const d = Math.floor(h / 24);
  return `剩 ${d} 天 ${h % 24} 小时`;
}
function fmtDate(iso: string | null) {
  if (!iso) return "未注明";
  return new Date(iso).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function statusColor(s: string) {
  if (s === "可领") return "bg-teal-700 text-white";
  if (s === "即将过期") return "bg-red-600 text-white";
  if (s === "已结束") return "bg-stone-500 text-white";
  return "bg-amber-600 text-white";
}

export function App() {
  const qc = useQueryClient();
  const [category, setCategory] = useState("全部");
  const [statusFilter, setStatusFilter] = useState("全部");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"card" | "table">("card");
  const [showArchived, setShowArchived] = useState(false);
  const [pasteUrl, setPasteUrl] = useState("");
  const [pasteError, setPasteError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Deal | null>(null);

  // form state
  const [fName, setFName] = useState(""); const [fCat, setFCat] = useState<any>("其他");
  const [fUrl, setFUrl] = useState(""); const [fReq, setFReq] = useState(""); const [fQuota, setFQuota] = useState("");
  const [fExp, setFExp] = useState(""); const [fDiff, setFDiff] = useState(2); const [fStatus, setFStatus] = useState<any>("待验证");
  const [fNotes, setFNotes] = useState(""); const [fTip, setFTip] = useState("");

  const dash = useQuery({ queryKey: ["dashboard"], queryFn: () => api.getDashboard({}) });
  const dealsQ = useQuery({ queryKey: ["deals", category, statusFilter, query, showArchived], queryFn: () => api.listDeals({ category, status: statusFilter, query: query || undefined, archived: showArchived, limit: 100 }) });

  const invalidate = () => { qc.invalidateQueries({ queryKey: ["deals"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); };

  const discover = useMutation({
    mutationFn: async () => await api.discoverDeals({}),
    onSuccess: (r) => { setNotice(r.message + "。新福利默认「待验证」，请点官网核对后再领。"); invalidate(); },
    onError: (e: any) => setNotice("检索失败：" + (e?.message || "请稍后重试")),
  });
  const digest = useMutation({
    mutationFn: async () => await api.dailyDigest({}),
    onSuccess: (r) => { setNotice(r.message + `（活跃 ${r.active} 条，已归档 ${r.archived} 条）`); invalidate(); },
    onError: (e: any) => setNotice("汇总失败：" + (e?.message || "")),
  });
  const parseMut = useMutation({
    mutationFn: async (url: string) => await api.parseUrl({ url }),
    onSuccess: (r) => {
      if (r.duplicated) { setPasteError("这个链接已经在看板里了，已自动去重，不会重复录入。"); return; }
      setPasteError("");
      const d = r.draft;
      setFName(d.name); setFCat(d.category); setFUrl(d.sourceUrl); setFReq(d.requirement); setFQuota(d.quota); setFDiff(d.difficulty); setFTip(d.tip); setFNotes(d.notes); setFExp(""); setFStatus("待验证"); setEditing(null); setShowForm(true);
      setNotice("已自动解析链接，请核对下面信息后保存。");
    },
    onError: (e: any) => setPasteError(e?.message || "解析失败，请手动填写"),
  });
  const createMut = useMutation({
    mutationFn: async () => await api.createDeal({ name: fName, category: fCat, sourceUrl: fUrl, requirement: fReq, quota: fQuota, expiresAt: fExp ? new Date(fExp).toISOString() : null, difficulty: fDiff, status: fStatus, notes: fNotes, tip: fTip }),
    onSuccess: (r) => { if (r.duplicated) setNotice("已存在相同链接，未重复录入。"); else setNotice("已新增福利：" + fName); setShowForm(false); setPasteUrl(""); invalidate(); },
    onError: (e: any) => setNotice("保存失败：" + (e?.message || "")),
  });
  const updateMut = useMutation({
    mutationFn: async (args: any) => await api.updateDeal(args),
    onSuccess: () => { setNotice("已更新"); setShowForm(false); setEditing(null); invalidate(); },
    onError: (e: any) => setNotice("更新失败：" + (e?.message || "")),
  });
  const deleteMut = useMutation({
    mutationFn: async (id: number) => await api.deleteDeal({ id }),
    onSuccess: () => { setNotice("已删除"); invalidate(); },
  });

  function openNew() { setEditing(null); setFName(""); setFCat("其他"); setFUrl(""); setFReq(""); setFQuota(""); setFExp(""); setFDiff(2); setFStatus("待验证"); setFNotes(""); setFTip(""); setShowForm(true); }
  function openEdit(d: Deal) { setEditing(d); setFName(d.name); setFCat(d.category); setFUrl(d.sourceUrl); setFReq(d.requirement); setFQuota(d.quota); setFExp(d.expiresAt ? d.expiresAt.slice(0, 16) : ""); setFDiff(d.difficulty); setFStatus(d.status); setFNotes(d.notes); setFTip(d.tip); setShowForm(true); }
  function handlePaste() {
    if (!pasteUrl.trim()) { setPasteError("先粘贴一个活动链接"); return; }
    if (!/^https?:\/\//i.test(pasteUrl.trim())) { setPasteError("链接需要以 http:// 或 https:// 开头"); return; }
    setPasteError(""); parseMut.mutate(pasteUrl.trim());
  }
  function handleSave() {
    if (!fName.trim()) { setNotice("福利名称不能为空"); return; }
    if (!fUrl.trim()) { setNotice("来源链接不能为空"); return; }
    if (editing) updateMut.mutate({ id: editing.id, name: fName, category: fCat, requirement: fReq, quota: fQuota, expiresAt: fExp ? new Date(fExp).toISOString() : null, difficulty: fDiff, status: fStatus, notes: fNotes, tip: fTip });
    else createMut.mutate();
  }

  const deals = dealsQ.data?.deals ?? [];
  const expiring = dash.data?.expiringSoon ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-4">
        {/* 24h alert */}
        {expiring.length > 0 && (
          <section aria-label="24小时内到期预警" className="mb-4 rounded-2xl bg-red-600 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold text-base">⚠️ 24 小时内到期 · {expiring.length} 条</h2>
              <span className="text-xs bg-white/20 rounded-full px-2 py-1">置顶预警</span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {expiring.map(d => (
                <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{d.name} · {d.quota || "见官网"}</span>
                  <span className="shrink-0 flex items-center gap-2"><span className="text-red-100">{timeLeft(d.expiresAt)}</span><a href={d.sourceUrl} target="_blank" rel="noreferrer" className="bg-white text-red-700 font-semibold rounded-full px-3 py-1 text-xs">去领取</a></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Stats + actions */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black tracking-tight">今天有什么羊毛？</h1>
            <p className="text-sm text-[var(--dim)] mt-1">AI 免费 Token · 会员 · 云服务器 · GPU 额度 — 只收录信息，不刷号、不批量注册。遇登录/验证码/人脸验证请人工处理。</p>
          </div>
          <div className="flex gap-2">
            <button aria-label="检索新福利" onClick={() => discover.mutate()} disabled={discover.isPending} className="rounded-full bg-[var(--accent)] text-white font-semibold px-4 py-2 text-sm disabled:opacity-50">{discover.isPending ? "检索中…" : "↻ 检索新福利"}</button>
            <button aria-label="每日汇总" onClick={() => digest.mutate()} disabled={digest.isPending} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold">每日汇总</button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 mt-4" aria-label="统计">
          {[
            { label: "活跃福利", value: dash.data?.total ?? "—" },
            { label: "可领", value: dash.data?.claimable ?? "—" },
            { label: "高优先级", value: dash.data?.highPriority ?? "—" },
            { label: "已归档", value: dash.data?.archived ?? "—" },
          ].map(s => (
            <div key={s.label} className="rounded-xl bg-[var(--surface)] border border-[var(--border)] p-3 text-center">
              <div className="text-xl font-black">{s.value}</div><div className="text-xs text-[var(--dim)]">{s.label}</div>
            </div>
          ))}
        </div>

        {notice && <div role="status" className="mt-3 rounded-xl bg-amber-100 dark:bg-amber-900/40 border border-amber-300 px-3 py-2 text-sm">{notice}<button aria-label="关闭提示" className="float-right font-bold" onClick={() => setNotice("")}>×</button></div>}

        {/* Paste link */}
        <section className="mt-4 rounded-2xl bg-[var(--surface)] border-2 border-dashed border-[var(--accent)] p-4">
          <label htmlFor="paste-url" className="font-bold text-sm">粘贴活动链接，自动解析填表</label>
          <div className="flex gap-2 mt-2 flex-col sm:flex-row">
            <input id="paste-url" aria-label="活动链接" placeholder="https://… 粘贴新活动链接" {...FIELDS.parseUrl.url} value={pasteUrl} onChange={e => setPasteUrl(e.target.value)} className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm" />
            <button aria-label="解析链接" onClick={handlePaste} disabled={parseMut.isPending} className="rounded-xl bg-stone-900 text-white dark:bg-white dark:text-stone-900 font-semibold px-5 py-2 text-sm disabled:opacity-50">{parseMut.isPending ? "解析中…" : "解析并填表"}</button>
            <button aria-label="手动添加福利" onClick={openNew} className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold">+ 手动添加</button>
          </div>
          {pasteError && <p className="text-red-600 text-sm mt-2">{pasteError}</p>}
          <p className="text-xs text-[var(--dim)] mt-2">同一链接自动去重；解析结果需你核对官网后再保存。需要登录/验证码的页面不会自动操作。</p>
        </section>

        {/* Filters */}
        <div className="mt-5 flex flex-wrap gap-2 items-center">
          {CATEGORIES.map(c => <button key={c} aria-label={`分类 ${c}`} onClick={() => setCategory(c)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${category === c ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-[var(--surface)] border border-[var(--border)]"}`}>{c}</button>)}
          <span className="w-px h-6 bg-[var(--border)] mx-1 hidden sm:block" />
          {STATUSES.map(s => <button key={s} aria-label={`状态 ${s}`} onClick={() => setStatusFilter(s)} className={`rounded-full px-3 py-1.5 text-xs ${statusFilter === s ? "bg-[var(--accent)] text-white" : "bg-[var(--surface)] border border-[var(--border)]"}`}>{s}</button>)}
        </div>
        <div className="mt-3 flex gap-2 items-center flex-wrap">
          <input aria-label="搜索福利" placeholder="搜索名称、额度、来源…" value={query} onChange={e => setQuery(e.target.value)} className="flex-1 min-w-[180px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" />
          <div className="flex rounded-xl border border-[var(--border)] overflow-hidden" role="group" aria-label="视图切换">
            <button aria-label="卡片视图" onClick={() => setView("card")} className={`px-4 py-2 text-sm font-semibold ${view === "card" ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-[var(--surface)]"}`}>卡片</button>
            <button aria-label="表格视图" onClick={() => setView("table")} className={`px-4 py-2 text-sm font-semibold ${view === "table" ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-[var(--surface)]"}`}>表格</button>
          </div>
          <button aria-label="查看归档" onClick={() => setShowArchived(v => !v)} className={`rounded-xl px-3 py-2 text-sm border ${showArchived ? "bg-stone-200 dark:bg-stone-700" : "bg-[var(--surface)] border-[var(--border)]"}`}>{showArchived ? "← 返回活跃" : `归档 (${dash.data?.archived ?? 0})`}</button>
        </div>

        {/* Content */}
        {dealsQ.isPending ? <p className="py-16 text-center text-[var(--dim)]">加载中…</p> : deals.length === 0 ? (
          <div className="py-16 text-center">
            <div className="text-5xl mb-3">🥚</div>
            <h2 className="font-bold text-lg">{showArchived ? "归档里还没有福利" : "还没有福利，先检索一轮"}</h2>
            <p className="text-sm text-[var(--dim)] mt-2 max-w-md mx-auto">点「检索新福利」从模型官网、云厂商和社区抓取最新免费额度；也可以粘贴你看到的活动链接自动解析。已结束的会自动归档，不会重复录入。</p>
            {!showArchived && <button aria-label="立即检索" onClick={() => discover.mutate()} className="mt-4 rounded-full bg-[var(--accent)] text-white font-semibold px-6 py-2.5">立即检索</button>}
          </div>
        ) : view === "card" ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
            {deals.map(d => (
              <article key={d.id} className={`rounded-2xl bg-[var(--surface)] border ${d.isHighPriority ? "border-amber-500 border-2" : "border-[var(--border)]"} p-4 flex flex-col gap-2`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold bg-[var(--surface2)] border border-[var(--border)] rounded-full px-2 py-0.5">{d.category}</span>
                  <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${statusColor(d.status)}`}>{d.status}</span>
                </div>
                <h3 className="font-bold leading-snug">{d.name}</h3>
                {d.isHighPriority && <span className="text-xs font-bold text-amber-700 dark:text-amber-400">★ 高优先级{d.difficulty <= 2 ? " · 易领取" : ""}{/无.*信用卡|no credit/i.test(d.requirement + d.quota) ? " · 无信用卡门槛" : ""}</span>}
                <dl className="text-sm space-y-1 text-[var(--dim)]">
                  <div><dt className="inline font-medium text-[var(--text)]">额度：</dt><dd className="inline">{d.quota || "见官网说明"}</dd></div>
                  <div><dt className="inline font-medium text-[var(--text)]">门槛：</dt><dd className="inline">{d.requirement || "注册即可"}</dd></div>
                  <div><dt className="inline font-medium text-[var(--text)]">截止：</dt><dd className="inline">{fmtDate(d.expiresAt)} · {timeLeft(d.expiresAt)}</dd></div>
                  <div><dt className="inline font-medium text-[var(--text)]">难度：</dt><dd className="inline text-amber-600">{stars(d.difficulty)}</dd></div>
                </dl>
                {d.tip && <p className="text-sm bg-amber-50 dark:bg-amber-950/40 rounded-lg px-2.5 py-2"><span className="font-semibold">领取要点：</span>{d.tip}</p>}
                {d.notes && <p className="text-xs text-[var(--dim)] line-clamp-2">{d.notes}</p>}
                <div className="mt-auto pt-2 flex items-center gap-2">
                  <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="flex-1 text-center rounded-xl bg-stone-900 text-white dark:bg-white dark:text-stone-900 font-semibold py-2 text-sm">去领取 →</a>
                  <button aria-label={`标记已领 ${d.name}`} onClick={() => updateMut.mutate({ id: d.id, isClaimed: !d.isClaimed })} className={`rounded-xl border px-3 py-2 text-sm ${d.isClaimed ? "bg-teal-700 text-white border-teal-700" : "border-[var(--border)]"}`}>{d.isClaimed ? "已领 ✓" : "标已领"}</button>
                  <button aria-label={`编辑 ${d.name}`} onClick={() => openEdit(d)} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm">编辑</button>
                </div>
                <div className="flex justify-between text-xs text-[var(--dim)]">
                  <span>{d.sourceDomain}</span>
                  <span className="flex gap-3">
                    <button aria-label={`归档 ${d.name}`} onClick={() => updateMut.mutate({ id: d.id, isArchived: !d.isArchived })}>{d.isArchived ? "恢复" : "归档"}</button>
                    <button aria-label={`删除 ${d.name}`} onClick={() => deleteMut.mutate(d.id)} className="text-red-600">删除</button>
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
            {/* Mobile: stacked rows; Desktop: table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left border-b border-[var(--border)] bg-[var(--surface2)]">{["福利名称", "分类", "额度/时长", "领取门槛", "截止", "难度", "状态", "操作"].map(h => <th key={h} className="px-3 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
                <tbody>{deals.map(d => (
                  <tr key={d.id} className="border-b border-[var(--border)] last:border-0 align-top">
                    <td className="px-3 py-3"><div className="font-semibold">{d.isHighPriority ? "★ " : ""}{d.name}</div><div className="text-xs text-[var(--dim)] mt-0.5">{d.tip}</div></td>
                    <td className="px-3 py-3 whitespace-nowrap">{d.category}</td>
                    <td className="px-3 py-3">{d.quota || "—"}</td>
                    <td className="px-3 py-3">{d.requirement || "—"}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{fmtDate(d.expiresAt)}<div className="text-xs text-[var(--dim)]">{timeLeft(d.expiresAt)}</div></td>
                    <td className="px-3 py-3 text-amber-600 whitespace-nowrap">{stars(d.difficulty)}</td>
                    <td className="px-3 py-3"><span className={`text-xs font-bold rounded-full px-2 py-0.5 ${statusColor(d.status)}`}>{d.status}</span></td>
                    <td className="px-3 py-3 whitespace-nowrap"><a href={d.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)]">领取</a>{" · "}<button aria-label={`编辑 ${d.name}`} onClick={() => openEdit(d)} className="underline">编辑</button></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-[var(--border)]">
              {deals.map(d => (
                <div key={d.id} className="p-3">
                  <div className="flex justify-between gap-2"><span className="font-semibold text-sm">{d.name}</span><span className={`text-xs font-bold rounded-full px-2 py-0.5 shrink-0 ${statusColor(d.status)}`}>{d.status}</span></div>
                  <p className="text-xs text-[var(--dim)] mt-1">{d.category} · {d.quota || "见官网"} · {timeLeft(d.expiresAt)} · <span className="text-amber-600">{stars(d.difficulty)}</span></p>
                  {d.tip && <p className="text-xs mt-1">要点：{d.tip}</p>}
                  <div className="flex gap-3 mt-2 text-sm"><a href={d.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--accent)]">去领取 →</a><button aria-label={`编辑 ${d.name}`} onClick={() => openEdit(d)}>编辑</button></div>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs text-[var(--dim)] mt-6 leading-relaxed">规则：低频检索（约每 6 小时）避免风控；过期自动标记「已结束」，超过 7 天自动归档；同一链接去重；高优先级 = 额度大 / 无信用卡 / 易领取 / 快到期。状态为「待验证」的请点进官网核对后再领，本页只做信息整理。</p>
      </main>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-label="福利表单">
          <div className="bg-[var(--surface)] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5">
            <div className="flex justify-between items-center"><h2 className="font-bold text-lg">{editing ? "编辑福利" : "新增福利"}</h2><button aria-label="关闭表单" onClick={() => setShowForm(false)} className="text-xl px-2">×</button></div>
            <div className="space-y-3 mt-3 text-sm">
              <div><label htmlFor="f-name" className="font-medium">福利名称 *</label><input id="f-name" aria-label="福利名称" value={fName} onChange={e => setFName(e.target.value)} {...FIELDS.createDeal.name} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="f-cat" className="font-medium">分类</label><select id="f-cat" aria-label="分类" value={fCat} onChange={e => setFCat(e.target.value)} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">{["Token", "会员", "云服务器", "GPU", "其他"].map(c => <option key={c}>{c}</option>)}</select></div>
                <div><label htmlFor="f-status" className="font-medium">状态</label><select id="f-status" aria-label="状态" value={fStatus} onChange={e => setFStatus(e.target.value)} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">{["可领", "即将过期", "已结束", "待验证"].map(c => <option key={c}>{c}</option>)}</select></div>
              </div>
              <div><label htmlFor="f-url" className="font-medium">来源链接 *</label><input id="f-url" aria-label="来源链接" value={fUrl} onChange={e => setFUrl(e.target.value)} {...FIELDS.createDeal.sourceUrl} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="f-quota" className="font-medium">额度 / 时长</label><input id="f-quota" aria-label="额度时长" placeholder="如 $10 额度 / 免费1个月" value={fQuota} onChange={e => setFQuota(e.target.value)} {...FIELDS.createDeal.quota} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
                <div><label htmlFor="f-diff" className="font-medium">难度星级 (1-5)</label><input id="f-diff" aria-label="难度星级" value={fDiff} onChange={e => setFDiff(Number(e.target.value))} {...FIELDS.createDeal.difficulty} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              </div>
              <div><label htmlFor="f-req" className="font-medium">领取门槛</label><input id="f-req" aria-label="领取门槛" placeholder="如 无需信用卡，邮箱注册" value={fReq} onChange={e => setFReq(e.target.value)} {...FIELDS.createDeal.requirement} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              <div><label htmlFor="f-exp" className="font-medium">到期截止时间</label><input id="f-exp" aria-label="到期截止时间" type="datetime-local" value={fExp} onChange={e => setFExp(e.target.value)} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              <div><label htmlFor="f-tip" className="font-medium">领取要点（一句话）</label><input id="f-tip" aria-label="领取要点" value={fTip} onChange={e => setFTip(e.target.value)} {...FIELDS.createDeal.tip} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              <div><label htmlFor="f-notes" className="font-medium">备注提醒</label><textarea id="f-notes" aria-label="备注提醒" value={fNotes} onChange={e => setFNotes(e.target.value)} {...FIELDS.createDeal.notes} rows={3} className="w-full mt-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2" /></div>
              <button aria-label="保存福利" onClick={handleSave} disabled={createMut.isPending || updateMut.isPending} className="w-full rounded-xl bg-[var(--accent)] text-white font-bold py-3 disabled:opacity-50">{createMut.isPending || updateMut.isPending ? "保存中…" : "保存到看板"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
