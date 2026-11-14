"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, ChevronDown, CircleHelp, FileUp, LayoutDashboard, Lightbulb, Settings2, Sparkles, WalletCards } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { API_BASE, apiGet, CategoryTotal, MonthlyPoint, money, Overview, Transaction } from "@/lib/api";
import { Button } from "@/components/ui/button";

const colors = ["#7c78f6", "#34c6a1", "#6597ff", "#d589eb", "#e8aa67", "#58bdcf", "#a3a9bb", "#72839a"];
const categoryOptions = ["Food & Dining", "Shopping", "Transport", "Healthcare", "Entertainment", "Bills & Utilities", "Education", "Others"];
const navigation = [
  { label: "Overview", icon: LayoutDashboard, href: "#overview", active: true },
  { label: "Transactions", icon: Activity, href: "#transactions" },
  { label: "Budgets", icon: WalletCards, href: "#budgets" },
  { label: "Insights", icon: Sparkles, href: "#insights" },
  { label: "Suggestions", icon: Lightbulb, href: "#suggestions" },
];

function Skeleton() { return <div className="skeleton" />; }

function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
}

function CashFlowTooltip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number | string; color?: string }[]; label?: string }) {
  if (!active || !payload?.length || !label) return null;
  const income = Number(payload.find(item => item.name === "Income")?.value ?? 0);
  const spending = Number(payload.find(item => item.name === "Spending")?.value ?? 0);
  return <div className="cashflow-tooltip"><strong>{monthLabel(label)}</strong><div><i className="legend-income" />Income <b>{money(income)}</b></div><div><i className="legend-spending" />Spending <b>{money(spending)}</b></div><div className="cashflow-net">Net <b>{money(income - spending)}</b></div></div>;
}

export default function Home() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [monthly, setMonthly] = useState<MonthlyPoint[]>([]);
  const [categories, setCategories] = useState<CategoryTotal[]>([]);
  const [monthlyCategories, setMonthlyCategories] = useState<CategoryTotal[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<{ id: number; category: string; monthly_limit: string }[]>([]);
  const [insights, setInsights] = useState<Record<string, unknown>[]>([]);
  const [forecastResult, setForecastResult] = useState<Record<string, unknown> | null>(null);
  const [anomalyResult, setAnomalyResult] = useState<{ status: string; items: Record<string, unknown>[]; message?: string; notice?: string } | null>(null);
  const [budgetCategory, setBudgetCategory] = useState(categoryOptions[0]);
  const [budgetAmount, setBudgetAmount] = useState("");
  const [editingBudgetId, setEditingBudgetId] = useState<number | null>(null);
  const [editingBudgetAmount, setEditingBudgetAmount] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [autoCategorizing, setAutoCategorizing] = useState(false);
  const [introPhase, setIntroPhase] = useState<"hidden" | "entering" | "exiting">("hidden");
  const fileInput = useRef<HTMLInputElement>(null);
  const initialAutoCategorize = useRef(false);
  const introStarted = useRef(false);
  const introTimers = useRef<number[]>([]);

  useEffect(() => {
    if (introStarted.current) return;
    introStarted.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (window.sessionStorage.getItem("finsight-intro-seen")) return;
      window.sessionStorage.setItem("finsight-intro-seen", "1");
    } catch { /* The intro still works when browser storage is unavailable. */ }
    setIntroPhase("entering");
    introTimers.current.push(window.setTimeout(() => setIntroPhase("exiting"), 1850));
    introTimers.current.push(window.setTimeout(() => setIntroPhase("hidden"), 2500));
  }, []);

  function skipIntro() {
    introTimers.current.forEach(window.clearTimeout);
    introTimers.current = [];
    setIntroPhase("exiting");
    introTimers.current.push(window.setTimeout(() => setIntroPhase("hidden"), 700));
  }

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const transactionQuery = new URLSearchParams({ limit: "50" });
      if (searchTerm) transactionQuery.set("search", searchTerm);
      if (typeFilter) transactionQuery.set("type", typeFilter);
      if (categoryFilter) transactionQuery.set("category", categoryFilter);
      const [summary, trend, byCategory, currentCategories, recent, budgetRows, insightRows, nextForecast, anomalyRows] = await Promise.all([
        apiGet<Overview>("/analytics/overview"), apiGet<MonthlyPoint[]>("/analytics/monthly"),
        apiGet<CategoryTotal[]>("/analytics/categories"), apiGet<CategoryTotal[]>(`/analytics/categories?month=${currentMonth}`), apiGet<{ items: Transaction[] }>(`/transactions?${transactionQuery.toString()}`),
        apiGet<{ id: number; category: string; monthly_limit: string }[]>("/budgets"),
        apiGet<{ items: Record<string, unknown>[] }>("/insights"),
        apiGet<Record<string, unknown>>("/ml/forecast"), apiGet<{ status: string; items: Record<string, unknown>[]; message?: string; notice?: string }>("/ml/anomalies"),
      ]);
      setOverview(summary); setMonthly(trend); setCategories(byCategory); setMonthlyCategories(currentCategories); setTransactions(recent.items);
      setBudgets(budgetRows); setInsights(insightRows.items);
      setForecastResult(nextForecast); setAnomalyResult(anomalyRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect to FinSight.");
    } finally { setLoading(false); }
  }, [searchTerm, typeFilter, categoryFilter]);

  async function autoCategorize(silent = false) {
    setAutoCategorizing(true);
    try {
      const response = await fetch(`${API_BASE}/transactions/auto-categorize`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail ?? "Automatic categorization failed");
      if (!silent && result.categorized > 0) {
        setNotice(`Categorized ${result.categorized} transactions · ${result.model_categorized} AI model · ${result.rule_categorized} local matches`);
      } else if (!silent && result.categorized === 0) {
        setNotice("No uncategorized transactions matched. You can still assign a category manually.");
      }
    } catch (cause) {
      if (!silent) setNotice(cause instanceof Error ? cause.message : "Automatic categorization failed");
    } finally {
      setAutoCategorizing(false);
      await refresh();
    }
  }

  useEffect(() => {
    if (initialAutoCategorize.current) return;
    initialAutoCategorize.current = true;
    void autoCategorize(true);
  }, []);

  async function upload(file?: File) {
    if (!file) return;
    const body = new FormData(); body.append("file", file);
    try {
      const response = await fetch(`${API_BASE}/transactions/import`, { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail ?? "Import failed");
      const rowIssues = (result.errors ?? []).slice(0, 3).map((issue: { row: number; reason: string }) => `row ${issue.row}: ${issue.reason}`).join(" · ");
      setNotice(`Imported ${result.accepted_rows} transactions · ${result.duplicate_rows} duplicates · ${result.rejected_rows} invalid rows${rowIssues ? ` — ${rowIssues}` : ""}`);
      await refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Import failed"); }
  }

  async function correctCategory(id: number, category: string) {
    try {
      const response = await fetch(`${API_BASE}/transactions/${id}/category`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: category || null }),
      });
      if (!response.ok) throw new Error("Could not update category");
      setNotice("Category updated.");
      await refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not update category"); }
  }

  async function saveBudget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const response = await fetch(`${API_BASE}/budgets/${encodeURIComponent(budgetCategory)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: budgetCategory, monthly_limit: budgetAmount }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail ?? "Could not save budget");
      setBudgetAmount(""); setNotice(`Monthly budget saved for ${budgetCategory}.`);
      await refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not save budget"); }
  }

  async function updateBudget(category: string) {
    try {
      const response = await fetch(`${API_BASE}/budgets/${encodeURIComponent(category)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, monthly_limit: editingBudgetAmount }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail ?? "Could not update budget limit");
      setEditingBudgetId(null); setEditingBudgetAmount("");
      setNotice(`Monthly limit updated for ${category}.`);
      await refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not update budget limit"); }
  }

  const hasTransactions = (overview?.transaction_count ?? 0) > 0;
  const cards = [
    { title: "Total income", value: overview ? money(overview.income) : "—", icon: ArrowDownLeft, tint: "green", note: "Across imported transactions" },
    { title: "Total spending", value: overview ? money(overview.expenditure) : "—", icon: ArrowUpRight, tint: "purple", note: "Across imported transactions" },
    { title: "Net savings", value: overview ? money(overview.net_savings) : "—", icon: WalletCards, tint: "blue", note: "Income minus spending" },
    { title: "Savings rate", value: overview?.savings_rate == null ? "—" : `${overview.savings_rate.toFixed(1)}%`, icon: Activity, tint: "teal", note: "Net savings ÷ income" },
  ];
  const overBudgetItems = budgets.map(budget => {
    const spent = Number(monthlyCategories.find(row => row.category === budget.category)?.expenditure ?? 0);
    const limit = Number(budget.monthly_limit);
    return { category: budget.category, spent, limit, excess: spent - limit };
  }).filter(item => item.excess > 0);
  const chartMonths = (() => {
    if (!monthly.length) return [];
    const points = new Map(monthly.map(point => [point.month, { income: Number(point.income), expenditure: Number(point.expenditure) }]));
    const firstRecorded = [...points.keys()].sort()[0];
    const lastRecorded = [...points.keys()].sort().at(-1)!;
    const lastDate = new Date(`${lastRecorded}-01T00:00:00Z`);
    const earliestVisible = new Date(Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth() - 11, 1));
    const firstDate = new Date(`${firstRecorded}-01T00:00:00Z`);
    const cursor = firstDate > earliestVisible ? firstDate : earliestVisible;
    const visible = [];
    while (cursor <= lastDate) {
      const key = cursor.toISOString().slice(0, 7);
      visible.push({ month: key, income: points.get(key)?.income ?? 0, expenditure: points.get(key)?.expenditure ?? 0 });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return visible;
  })();
  const chartRange = chartMonths.length ? `${monthLabel(chartMonths[0].month)} – ${monthLabel(chartMonths.at(-1)!.month)}` : "Monthly";

  return <main className="app-shell">
    {introPhase !== "hidden" && <div className={`intro-overlay ${introPhase}`} aria-hidden={introPhase === "exiting"}>
      <div className="intro-grid" />
      <div className="intro-light-sweep" />
      <div className="intro-content">
        <div className="intro-emblem" aria-hidden="true"><div className="intro-ring ring-a" /><div className="intro-ring ring-b" /><div className="intro-ring ring-c" /><div className="intro-core"><Activity size={30} strokeWidth={1.4} /></div><i className="intro-orbit-dot dot-a" /><i className="intro-orbit-dot dot-b" /></div>
        <div className="intro-brand"><span className="brand-mark"><Activity size={18} /></span><span>fin<span className="brand-light">sight</span></span></div>
        <p className="intro-kicker">PERSONAL FINANCE INTELLIGENCE</p>
        <h2><span>See your money</span><strong>in a new light.</strong></h2>
        <div className="intro-progress"><i /></div>
      </div>
      <button className="intro-skip" onClick={skipIntro} type="button">Skip intro <span>↗</span></button>
    </div>}
    <aside className="sidebar">
      <a className="brand" href="#overview"><span className="brand-mark"><Activity size={19} /></span><span>fin<span className="brand-light">sight</span></span></a>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="nav-list">{navigation.map(({ label, icon: Icon, href, active }) => <a key={label} className={`nav-item ${active ? "active" : ""}`} href={href}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{label === "Insights" && <span className="nav-dot" />}</a>)}</nav>
      <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={16} /></div><strong>Your money, made clearer</strong><p>Import transactions to unlock your personal overview.</p><button onClick={() => fileInput.current?.click()}>Get started <span>↗</span></button></div><a className="nav-item" href="#settings"><Settings2 size={18} /><span>Settings</span></a><a className="nav-item" href="#help"><CircleHelp size={18} /><span>Help & support</span></a></div>
      <div className="profile"><div className="avatar">F</div><div><strong>My FinSight</strong><span>Personal workspace</span></div><ChevronDown size={15} /></div>
    </aside>

    <section className="main-area" id="overview">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Overview</strong></div><div className="top-actions"><span className="date-chip">Personal finance</span><button className="icon-button" aria-label="Notifications"><Bell size={18} /><i /></button><div className="top-avatar">F</div></div></header>
      <div className="content">
        <section className="hero-panel">
          <div className="hero-copy">
            <div className="eyebrow"><span className="status-pulse" />AI-POWERED PERSONAL FINANCE</div>
            <h1>The future of your <span>finances.</span></h1>
            <p className="subtitle">Understand your spending, plan ahead, and make your next money move with clarity.</p>
            <div className="hero-actions"><Button className="primary-button" onClick={() => fileInput.current?.click()}><FileUp size={17} /> Import transactions</Button><a className="hero-secondary" href="#insights">Discover your insights <span>↓</span></a></div>
            <input ref={fileInput} type="file" accept=".csv,text/csv" hidden onChange={e => { void upload(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          </div>
          <div className="hero-art" aria-hidden="true"><div className="hero-halo halo-one" /><div className="hero-halo halo-two" /><div className="hero-orbit"><span /><span /><span /></div><div className="hero-core"><Activity size={35} strokeWidth={1.2} /><small>FINANCIAL CLARITY</small></div><div className="hero-art-caption"><span>YOUR MONEY</span><i /> IN FOCUS</div></div>
        </section>

        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
        {error && <div className="error-banner" role="alert"><span>{error}. Make sure the FastAPI service is running.</span><button onClick={() => void refresh()}>Retry</button></div>}

        <div className="section-heading"><div><h2>Overview</h2><span className="muted">All imported activity</span></div><span className="live-label"><span /> Imported data</span></div>
        <div className="stats-grid">{cards.map(({ title, value, icon: Icon, tint, note }) => <article className="stat-card" key={title}><div className="stat-top"><span>{title}</span><i className={`stat-icon ${tint}`}><Icon size={17} /></i></div>{loading ? <Skeleton /> : <strong className="stat-value">{value}</strong>}<span className="stat-note">{note}</span></article>)}</div>

        <div className="chart-grid">
          <article className="panel trend-panel"><div className="panel-heading"><div><h3>Income vs. spending</h3><p>Recorded amounts by calendar month · gaps shown as zero</p></div><span className="panel-pill">{chartRange}</span></div>
            {loading ? <div className="chart-loading"><Skeleton /><Skeleton /><Skeleton /></div> : chartMonths.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartMonths} margin={{ top: 16, right: 8, left: 8, bottom: 0 }} barGap={7}><CartesianGrid stroke="#252c3d" vertical={false} /><XAxis dataKey="month" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} tick={{ fill: "#858da3", fontSize: 10 }} tickFormatter={v => monthLabel(String(v))} /><YAxis tickLine={false} axisLine={false} width={54} tick={{ fill: "#858da3", fontSize: 10 }} tickFormatter={v => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(Number(v))} /><Tooltip content={<CashFlowTooltip />} cursor={{ fill: "rgba(151,168,205,.08)" }} /><Bar dataKey="income" name="Income" fill="#35c69f" radius={[5, 5, 0, 0]} maxBarSize={27} /><Bar dataKey="expenditure" name="Spending" fill="#9286ff" radius={[5, 5, 0, 0]} maxBarSize={27} /></BarChart></ResponsiveContainer></div> : <div className="empty-chart"><span className="empty-illustration"><Activity size={22} /></span><strong>No monthly activity yet</strong><p>Import a CSV to see your cash flow over time.</p><button onClick={() => fileInput.current?.click()}>Import a CSV</button></div>}
            <div className="legend"><span><i className="legend-income" />Income</span><span><i className="legend-spending" />Spending</span><span className="chart-note">Hover a month for exact totals and net</span></div>
          </article>
          <article className="panel category-panel"><div className="panel-heading"><div><h3>Spending by category</h3><p>Expense distribution</p></div><span className="panel-pill">All time</span></div>
            {loading ? <div className="donut-loading"><Skeleton /></div> : categories.length ? <><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories.map(item => ({ ...item, expenditure: Number(item.expenditure) }))} dataKey="expenditure" nameKey="category" innerRadius="66%" outerRadius="88%" paddingAngle={3} stroke="none">{categories.map((entry, index) => <Cell key={entry.category} fill={colors[index % colors.length]} />)}</Pie><Tooltip formatter={(v) => money(Number(v))} contentStyle={{ background: "#171c29", border: "1px solid #30384b", borderRadius: 10, color: "#f3f4fa" }} /></PieChart></ResponsiveContainer><div className="donut-center"><span>Total spend</span><strong>{overview ? money(overview.expenditure) : "—"}</strong></div></div><div className="category-legend">{categories.slice(0, 4).map((item, index) => <div key={item.category}><span><i style={{ background: colors[index % colors.length] }} />{item.category}</span><strong>{money(item.expenditure)}</strong></div>)}</div></> : <div className="empty-chart"><span className="empty-illustration"><WalletCards size={22} /></span><strong>Nothing to break down</strong><p>Category totals will appear after you import activity.</p></div>}
          </article>
        </div>

        <div className="lower-grid">
          <article className="panel insight-panel" id="insights"><div className="panel-heading"><div><h3>Financial insights</h3><p>Observations based on imported activity</p></div><Sparkles size={17} color="#9d93ff" /></div>
            {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : insights.length ? <div className="insight-list">{insights.map((item, index) => <div className="insight-row" key={`${String(item.kind)}-${index}`}><span className="insight-symbol"><Sparkles size={14} /></span><div><strong>{item.kind === "highest_spending_category" ? `Top spending category: ${String(item.category)}` : item.kind === "month_over_month" ? `Spending changed ${Number(item.change_percent) > 0 ? "up" : "down"} ${Math.abs(Number(item.change_percent))}% month over month` : `Budget exceeded: ${String(item.category)}`}</strong><p>{item.kind === "highest_spending_category" ? `${money(String(item.amount))} in recorded expenses` : item.kind === "month_over_month" ? `${money(String(item.current))} this month vs ${money(String(item.previous))} last month` : `${money(String(item.spent))} spent against ${money(String(item.budget))}`}</p></div></div>)}</div> : <div className="panel-empty">More history will create useful insights. Import activity to get started.</div>}
          </article>
          <article className="panel budget-panel" id="budgets"><div className="panel-heading"><div><h3>Monthly budgets</h3><p>Set a spending limit by category</p></div><WalletCards size={17} color="#69b6f1" /></div>
            {budgets.length > 0 && <div className="budget-list">{budgets.map(budget => { const spent = monthlyCategories.find(row => row.category === budget.category)?.expenditure ?? "0"; const progress = Number(spent) / Number(budget.monthly_limit) * 100; return <div className="budget-item" key={budget.id}>{editingBudgetId === budget.id ? <form className="budget-edit-row" onSubmit={event => { event.preventDefault(); void updateBudget(budget.category); }}><span>{budget.category}</span><input type="number" min="0.01" step="0.01" required aria-label={`New monthly limit for ${budget.category}`} value={editingBudgetAmount} onChange={event => setEditingBudgetAmount(event.target.value)} /><button type="submit">Save</button><button type="button" className="cancel-edit" onClick={() => setEditingBudgetId(null)}>Cancel</button></form> : <div className="budget-line"><span>{budget.category}</span><strong>{money(spent)} <i>/ {money(budget.monthly_limit)}</i></strong><button className="budget-edit-button" type="button" aria-label={`Edit ${budget.category} monthly limit`} onClick={() => { setEditingBudgetId(budget.id); setEditingBudgetAmount(String(budget.monthly_limit)); }}>Edit</button></div>}<div className="budget-track"><span style={{ width: `${Math.min(100, progress)}%`, background: progress > 100 ? "#e8798b" : "#7773ed" }} /></div></div>; })}</div>}
            <form className="budget-form" onSubmit={event => void saveBudget(event)}><select value={budgetCategory} onChange={event => setBudgetCategory(event.target.value)} aria-label="Budget category">{categoryOptions.map(category => <option key={category}>{category}</option>)}</select><input type="number" min="0.01" step="0.01" required placeholder="Monthly limit" value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} aria-label="Monthly budget limit"/><button type="submit">Save</button></form>
            {!budgets.length && <div className="budget-help">Set your first monthly limit to track category spending.</div>}
          </article>
        </div>

        <article className="panel suggestions-panel" id="suggestions">
          <div className="panel-heading"><div><h3>Suggestions</h3><p>Categories where this month’s spending is above your limit</p></div><Lightbulb size={18} color="#f0c875" /></div>
          {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : !budgets.length ? <div className="suggestion-empty">Set a monthly category limit in <a href="#budgets">Budgets</a> to see how your spending compares.</div> : overBudgetItems.length ? <div className="suggestion-list">{overBudgetItems.map(item => <div className="suggestion-row" key={item.category}><span className="suggestion-icon"><ArrowUpRight size={16} /></span><div className="suggestion-copy"><strong>{item.category} is over its limit by {money(item.excess)}.</strong><span>This month: {money(item.spent)} spent against a {money(item.limit)} limit.</span></div><span className="overage-amount">+{money(item.excess)}</span></div>)}</div> : <div className="suggestion-empty">No category is above its monthly limit based on the transactions recorded this month.</div>}
        </article>

        <div className="ml-grid">
          <article className="panel model-panel"><div className="panel-heading"><div><h3>Next month forecast</h3><p>Linear regression baseline</p></div><Activity size={17} color="#63cad1" /></div>
            {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : forecastResult?.status === "available" ? <div className="forecast-value"><strong>{money(String(forecastResult.forecast))}</strong><span>Estimated expenditure · {String(forecastResult.month)}</span>{Boolean(forecastResult.metrics) && <small>Recent holdout error: MAE {money(String((forecastResult.metrics as Record<string, unknown>).mae))} · RMSE {money(String((forecastResult.metrics as Record<string, unknown>).rmse))}</small>}{Array.isArray(forecastResult.evaluation) && forecastResult.evaluation.length > 0 && <div className="evaluation-table"><div><span>Holdout month</span><span>Actual</span><span>Predicted</span></div>{forecastResult.evaluation.map((raw, index) => { const row = raw as Record<string, unknown>; return <div key={`${String(row.month)}-${index}`}><span>{String(row.month)}</span><span>{money(String(row.actual))}</span><span>{money(String(row.predicted))}</span></div>; })}</div>}</div> : <div className="panel-empty">{String(forecastResult?.message ?? "Forecast is unavailable until there is enough history and a trained model.")}</div>}
          </article>
          <article className="panel model-panel"><div className="panel-heading"><div><h3>Unusual spending</h3><p>Transactions flagged for your review</p></div><Activity size={17} color="#e8aa67" /></div>
            {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : anomalyResult?.status === "model_unavailable" ? <div className="panel-empty">{anomalyResult.message}</div> : (anomalyResult?.items ?? []).filter(item => item.flagged_for_review === true).length ? <><div className="anomaly-list">{(anomalyResult?.items ?? []).filter(item => item.flagged_for_review === true).slice(0, 4).map(item => <div className="anomaly-row" key={String(item.transaction_id)}><span><strong>{String(item.description)}</strong><small>{String(item.date)} · {String(item.category)} · score {Number(item.anomaly_score).toFixed(3)}</small></span><b>{money(String(item.amount))}</b></div>)}</div><p className="model-notice">{anomalyResult?.notice}</p></> : <div className="panel-empty">No transactions were flagged for review by the available model.</div>}
          </article>
        </div>

        <article className="panel transactions-panel" id="transactions"><div className="panel-heading"><div><h3>Transactions</h3><p>AI predictions first, with transparent local matches when no model is installed.</p></div><div className="transaction-tools"><button className="auto-category-button" type="button" disabled={autoCategorizing} onClick={() => void autoCategorize()}><Sparkles size={14} />{autoCategorizing ? "Categorizing…" : "Auto-categorize"}</button><form className="transaction-filters" onSubmit={event => { event.preventDefault(); setSearchTerm(draftSearch.trim()); }}><input type="search" aria-label="Search transactions" placeholder="Search description" value={draftSearch} onChange={event => setDraftSearch(event.target.value)} /><select aria-label="Filter by type" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}><option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option></select><select aria-label="Filter by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="">All categories</option><option value="Uncategorized">Uncategorized</option>{categoryOptions.map(category => <option key={category}>{category}</option>)}</select><button type="submit">Search</button></form></div></div>
          {loading ? <div className="table-loading"><Skeleton /><Skeleton /><Skeleton /></div> : transactions.length ? <div className="table-scroll"><table><thead><tr><th>DESCRIPTION</th><th>DATE</th><th>CATEGORY</th><th>TYPE</th><th className="amount-col">AMOUNT</th></tr></thead><tbody>{transactions.map(tx => <tr key={tx.id}><td><span className={`tx-icon ${tx.type}`}>{tx.type === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span><span className="description-stack"><span className="description-cell">{tx.description}</span>{tx.category_source === "model" ? <small className="source-label model">AI model</small> : tx.category_source === "rule" ? <small className="source-label rule">Local match</small> : tx.category_source === "manual" ? <small className="source-label manual">Manually set</small> : null}</span></td><td className="table-muted">{new Date(`${tx.date}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</td><td><select aria-label={`Category for ${tx.description}`} className="category-select" value={tx.category ?? ""} onChange={e => void correctCategory(tx.id, e.target.value)}><option value="">Uncategorized</option>{categoryOptions.map(category => <option key={category} value={category}>{category}</option>)}</select></td><td><span className={`type-label ${tx.type}`}>{tx.type}</span></td><td className={`amount-col ${tx.type}`}>{tx.type === "income" ? "+" : "−"}{money(tx.amount)}</td></tr>)}</tbody></table></div> : <div className="empty-table"><div className="empty-illustration"><FileUp size={21} /></div><div><strong>Your transactions will appear here</strong><p>Upload a CSV with Date, Description, Amount and Type columns.</p></div><button className="secondary-button" onClick={() => fileInput.current?.click()}>Choose CSV</button></div>}
        </article>
        <footer className="footer"><span>FinSight <span className="footer-dot">·</span> Personal finance, in focus</span><span>Built around your data</span></footer>
      </div>
    </section>
  </main>;
}
