"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, ChevronDown, CircleHelp, FileUp, LayoutDashboard, Lightbulb, RefreshCw, Settings2, Tags, TrendingUp, WalletCards } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { API_BASE, apiGet, CategoryTotal, MonthlyPoint, money, Overview, Transaction } from "@/lib/api";
import { Button } from "@/components/ui/button";

const colors = ["#376d52", "#bb7650", "#667d9b", "#af9361", "#765f86", "#5d8a87", "#8d705e", "#7e8980"];
const categoryOptions = ["Food & Dining", "Shopping", "Transport", "Healthcare", "Entertainment", "Bills & Utilities", "Education", "Others"];
const navigation = [
  { label: "Overview", icon: LayoutDashboard, href: "#overview", active: true },
  { label: "Transactions", icon: Activity, href: "#transactions" },
  { label: "Budgets", icon: WalletCards, href: "#budgets" },
  { label: "Insights", icon: TrendingUp, href: "#insights" },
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
  const [showResetConfirmation, setShowResetConfirmation] = useState(false);
  const [resettingTransactions, setResettingTransactions] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const initialAutoCategorize = useRef(false);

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
        setNotice(`Categorized ${result.categorized} transactions · ${result.model_categorized} model suggestions · ${result.rule_categorized} rule matches`);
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
      await refresh();
      setNotice(result.accepted_rows > 0
        ? `Imported ${result.accepted_rows} new transactions · ${result.duplicate_rows} duplicates skipped · ${result.rejected_rows} invalid rows${rowIssues ? ` — ${rowIssues}` : ""}`
        : result.duplicate_rows > 0 && result.rejected_rows === 0
          ? `No new transactions were added: all ${result.duplicate_rows} rows already exist. The overview totals are unchanged.`
          : `No transactions were imported · ${result.duplicate_rows} duplicates · ${result.rejected_rows} invalid rows${rowIssues ? ` — ${rowIssues}` : ""}`);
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

  async function clearTransactionData() {
    setResettingTransactions(true);
    try {
      const response = await fetch(`${API_BASE}/transactions`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail ?? "Could not clear imported data");
      setShowResetConfirmation(false);
      setDraftSearch(""); setSearchTerm(""); setTypeFilter(""); setCategoryFilter("");
      setNotice(`Removed ${result.deleted_transactions} transactions and ${result.deleted_import_batches} CSV import records.`);
      await refresh();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Could not clear imported data");
    } finally {
      setResettingTransactions(false);
    }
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
  const currentMonthPoint = monthly.find(point => point.month === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`);
  const monthIncome = Number(currentMonthPoint?.income ?? 0);
  const monthSpend = Number(currentMonthPoint?.expenditure ?? 0);
  const monthNet = monthIncome - monthSpend;
  const suggestions = [
    ...overBudgetItems.map(item => ({ key: `over-${item.category}`, tone: "over", title: `${item.category} is over its monthly limit`, body: `${money(item.spent)} spent against ${money(item.limit)}. Reduce spending by ${money(item.excess)} to return within this limit.`, amount: `+${money(item.excess)}`, href: "#budgets", action: "Adjust budget" })),
    ...budgets.map(budget => {
      const spent = Number(monthlyCategories.find(row => row.category === budget.category)?.expenditure ?? 0);
      const limit = Number(budget.monthly_limit);
      return { budget, spent, limit };
    }).filter(item => item.spent > 0 && item.spent < item.limit && item.spent / item.limit >= 0.8).map(item => ({ key: `near-${item.budget.category}`, tone: "near", title: `${item.budget.category} is close to its limit`, body: `${money(item.spent)} of ${money(item.limit)} used this month; ${money(item.limit - item.spent)} remains.`, amount: `${Math.round(item.spent / item.limit * 100)}%`, href: "#budgets", action: "Review budget" })),
    ...insights.filter(item => item.kind === "month_over_month" && Number(item.change_percent) > 0).slice(0, 1).map(item => ({ key: "spend-rise", tone: "trend", title: "Spending is higher than last month", body: `${money(String(item.current))} this month vs ${money(String(item.previous))} last month. Review category activity to find what changed.`, amount: `+${Number(item.change_percent)}%`, href: "#insights", action: "View insights" })),
  ].slice(0, 4);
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
    <aside className="sidebar">
      <a className="brand" href="#overview"><span className="brand-mark"><Activity size={19} /></span><span>fin<span className="brand-light">sight</span></span></a>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="nav-list">{navigation.map(({ label, icon: Icon, href, active }) => <a key={label} className={`nav-item ${active ? "active" : ""}`} href={href}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{label === "Insights" && <span className="nav-dot" />}</a>)}</nav>
      <div className="sidebar-bottom"><a className="nav-item" href="#settings"><Settings2 size={18} /><span>Settings</span></a><a className="nav-item" href="#help"><CircleHelp size={18} /><span>Help & support</span></a></div>
      <div className="profile"><div className="avatar">F</div><div><strong>My FinSight</strong><span>Personal workspace</span></div><ChevronDown size={15} /></div>
    </aside>

    <section className="main-area" id="overview">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Overview</strong></div><div className="top-actions"><span className="date-chip">Personal finance</span><button className="icon-button" aria-label="Notifications"><Bell size={18} /><i /></button><div className="top-avatar">F</div></div></header>
      <div className="content">
        <section className="hero-panel">
          <div className="hero-copy">
            <div className="eyebrow">YOUR FINANCES</div>
            <h1>Know where your money goes.</h1>
            <p className="subtitle">A clear view of income, spending, and the limits you set for yourself.</p>
            <div className="hero-actions"><Button className="primary-button" onClick={() => fileInput.current?.click()}><FileUp size={17} /> Import transactions</Button><a className="hero-secondary" href="#insights">Discover your insights <span>↓</span></a></div>
            <input ref={fileInput} type="file" accept=".csv,text/csv" hidden onChange={e => { void upload(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          </div>
        </section>

        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
        {error && <div className="error-banner" role="alert"><span>{error}. Make sure the FastAPI service is running.</span><button onClick={() => void refresh()}>Retry</button></div>}

        <div className="section-heading"><div><h2>Overview</h2><span className="muted">All imported activity</span></div><div className="overview-actions"><button className="overview-refresh" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={13} className={loading ? "refresh-spinning" : ""} />{loading ? "Updating…" : "Refresh totals"}</button><span className="live-label"><span /> Imported data</span></div></div>
        <section className="month-brief" aria-label="This month at a glance"><div><span className="brief-label">THIS MONTH</span><strong>{money(monthSpend)}</strong><small>spent from recorded transactions</small></div><div className="brief-divider"/><div><span className="brief-label">INCOME</span><strong>{money(monthIncome)}</strong><small>recorded this month</small></div><div className="brief-divider"/><div><span className="brief-label">NET CASH FLOW</span><strong className={monthNet < 0 ? "negative" : "positive"}>{monthNet < 0 ? "−" : "+"}{money(Math.abs(monthNet))}</strong><small>income less spending</small></div><div className="brief-mark"><Activity size={18}/><span>Live from your imports</span></div></section>
        <div className="stats-grid">{cards.map(({ title, value, icon: Icon, tint, note }) => <article className="stat-card" key={title}><div className="stat-top"><span>{title}</span><i className={`stat-icon ${tint}`}><Icon size={17} /></i></div>{loading ? <Skeleton /> : <strong className="stat-value">{value}</strong>}<span className="stat-note">{note}</span></article>)}</div>

        <div className="chart-grid">
          <article className="panel trend-panel"><div className="panel-heading"><div><h3>Income and spending</h3><p>Recorded totals by month. Months without transactions are shown as zero.</p></div><span className="panel-pill">{chartRange}</span></div>
            {loading ? <div className="chart-loading"><Skeleton /><Skeleton /><Skeleton /></div> : chartMonths.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartMonths} margin={{ top: 16, right: 8, left: 8, bottom: 0 }} barGap={7}><CartesianGrid stroke="#e5e9e4" vertical={false} /><XAxis dataKey="month" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} tick={{ fill: "#77817a", fontSize: 10 }} tickFormatter={v => monthLabel(String(v))} /><YAxis tickLine={false} axisLine={false} width={54} tick={{ fill: "#77817a", fontSize: 10 }} tickFormatter={v => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(Number(v))} /><Tooltip content={<CashFlowTooltip />} cursor={{ fill: "rgba(54,91,68,.06)" }} /><Bar dataKey="income" name="Income" fill="#397451" radius={[3, 3, 0, 0]} maxBarSize={27} animationDuration={650} animationEasing="ease-out" /><Bar dataKey="expenditure" name="Spending" fill="#bd795d" radius={[3, 3, 0, 0]} maxBarSize={27} animationDuration={650} animationEasing="ease-out" /></BarChart></ResponsiveContainer></div> : <div className="empty-chart"><span className="empty-illustration"><Activity size={22} /></span><strong>No monthly activity yet</strong><p>Import a CSV to see your cash flow over time.</p><button onClick={() => fileInput.current?.click()}>Import a CSV</button></div>}
            <div className="legend"><span><i className="legend-income" />Income</span><span><i className="legend-spending" />Spending</span><span className="chart-note">Hover a month for exact totals and net</span></div>
          </article>
          <article className="panel category-panel"><div className="panel-heading"><div><h3>Spending by category</h3><p>Expense distribution</p></div><span className="panel-pill">All time</span></div>
            {loading ? <div className="donut-loading"><Skeleton /></div> : categories.length ? <><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories.map(item => ({ ...item, expenditure: Number(item.expenditure) }))} dataKey="expenditure" nameKey="category" innerRadius="66%" outerRadius="88%" paddingAngle={3} stroke="none" animationDuration={650} animationEasing="ease-out">{categories.map((entry, index) => <Cell key={entry.category} fill={colors[index % colors.length]} />)}</Pie><Tooltip formatter={(v) => money(Number(v))} contentStyle={{ background: "#fff", border: "1px solid #e2e7df", borderRadius: 7, color: "#29332c" }} /></PieChart></ResponsiveContainer><div className="donut-center"><span>Total spend</span><strong>{overview ? money(overview.expenditure) : "—"}</strong></div></div><div className="category-legend">{categories.slice(0, 4).map((item, index) => <div key={item.category}><span><i style={{ background: colors[index % colors.length] }} />{item.category}</span><strong>{money(item.expenditure)}</strong></div>)}</div></> : <div className="empty-chart"><span className="empty-illustration"><WalletCards size={22} /></span><strong>Nothing to break down</strong><p>Category totals will appear after you import activity.</p></div>}
          </article>
        </div>

        <div className="lower-grid">
          <article className="panel insight-panel" id="insights"><div className="panel-heading"><div><h3>Financial insights</h3><p>Based on the transactions you’ve imported</p></div><TrendingUp size={17} color="#537863" /></div>
            {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : insights.length ? <div className="insight-list">{insights.map((item, index) => <div className="insight-row" key={`${String(item.kind)}-${index}`}><span className="insight-symbol"><Activity size={14} /></span><div><strong>{item.kind === "highest_spending_category" ? `Top spending category: ${String(item.category)}` : item.kind === "month_over_month" ? `Spending changed ${Number(item.change_percent) > 0 ? "up" : "down"} ${Math.abs(Number(item.change_percent))}% month over month` : `Budget exceeded: ${String(item.category)}`}</strong><p>{item.kind === "highest_spending_category" ? `${money(String(item.amount))} in recorded expenses` : item.kind === "month_over_month" ? `${money(String(item.current))} this month vs ${money(String(item.previous))} last month` : `${money(String(item.spent))} spent against ${money(String(item.budget))}`}</p></div></div>)}</div> : <div className="panel-empty">Insights will appear here when there’s enough transaction history.</div>}
          </article>
          <article className="panel budget-panel" id="budgets"><div className="panel-heading"><div><h3>Monthly budgets</h3><p>Choose a monthly limit for a category</p></div><WalletCards size={17} color="#537863" /></div>
            {budgets.length > 0 && <div className="budget-list">{budgets.map(budget => { const spent = monthlyCategories.find(row => row.category === budget.category)?.expenditure ?? "0"; const progress = Number(spent) / Number(budget.monthly_limit) * 100; return <div className="budget-item" key={budget.id}>{editingBudgetId === budget.id ? <form className="budget-edit-row" onSubmit={event => { event.preventDefault(); void updateBudget(budget.category); }}><span>{budget.category}</span><input type="number" min="0.01" step="0.01" required aria-label={`New monthly limit for ${budget.category}`} value={editingBudgetAmount} onChange={event => setEditingBudgetAmount(event.target.value)} /><button type="submit">Save</button><button type="button" className="cancel-edit" onClick={() => setEditingBudgetId(null)}>Cancel</button></form> : <div className="budget-line"><span>{budget.category}</span><strong>{money(spent)} <i>/ {money(budget.monthly_limit)}</i></strong><button className="budget-edit-button" type="button" aria-label={`Edit ${budget.category} monthly limit`} onClick={() => { setEditingBudgetId(budget.id); setEditingBudgetAmount(String(budget.monthly_limit)); }}>Edit</button></div>}<div className="budget-track"><span style={{ width: `${Math.min(100, progress)}%`, background: progress > 100 ? "#e8798b" : "#7773ed" }} /></div></div>; })}</div>}
            <form className="budget-form" onSubmit={event => void saveBudget(event)}><select value={budgetCategory} onChange={event => setBudgetCategory(event.target.value)} aria-label="Budget category">{categoryOptions.map(category => <option key={category}>{category}</option>)}</select><input type="number" min="0.01" step="0.01" required placeholder="Monthly limit" value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} aria-label="Monthly budget limit"/><button type="submit">Save</button></form>
            {!budgets.length && <div className="budget-help">Set your first monthly limit to track category spending.</div>}
          </article>
        </div>

        <article className="panel suggestions-panel" id="suggestions">
          <div className="panel-heading"><div><h3>Suggestions</h3><p>Practical next steps based on your budgets and recorded spending</p></div><Lightbulb size={18} color="#b47c43" /></div>
          {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : suggestions.length ? <div className="suggestion-cards">{suggestions.map(item => <article className={`suggestion-card ${item.tone}`} key={item.key}><div className="suggestion-card-top"><span className="suggestion-badge">{item.tone === "over" ? "OVER LIMIT" : item.tone === "near" ? "NEAR LIMIT" : "MONTHLY TREND"}</span><strong>{item.amount}</strong></div><h4>{item.title}</h4><p>{item.body}</p><a href={item.href}>{item.action}<span>→</span></a></article>)}</div> : <div className="suggestion-calm"><span><Lightbulb size={17}/></span><div><strong>{budgets.length ? "You’re within your tracked limits" : "Start with a monthly budget"}</strong><p>{budgets.length ? "No budget warnings or spending increases are visible in the imported data for this month." : "Set a category limit and FinSight will surface warnings here when recorded spending approaches it."}</p></div><a href="#budgets">{budgets.length ? "Review budgets" : "Set a limit"}<span>→</span></a></div>}
        </article>

        <div className="ml-grid">
          <article className="panel model-panel"><div className="panel-heading"><div><h3>Next month forecast</h3><p>Linear regression baseline</p></div><Activity size={17} color="#63cad1" /></div>
            {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : forecastResult?.status === "available" ? <div className="forecast-value"><strong>{money(String(forecastResult.forecast))}</strong><span>Estimated expenditure · {String(forecastResult.month)}</span>{Boolean(forecastResult.metrics) && <small>Recent holdout error: MAE {money(String((forecastResult.metrics as Record<string, unknown>).mae))} · RMSE {money(String((forecastResult.metrics as Record<string, unknown>).rmse))}</small>}{Array.isArray(forecastResult.evaluation) && forecastResult.evaluation.length > 0 && <div className="evaluation-table"><div><span>Holdout month</span><span>Actual</span><span>Predicted</span></div>{forecastResult.evaluation.map((raw, index) => { const row = raw as Record<string, unknown>; return <div key={`${String(row.month)}-${index}`}><span>{String(row.month)}</span><span>{money(String(row.actual))}</span><span>{money(String(row.predicted))}</span></div>; })}</div>}</div> : <div className="panel-empty">{String(forecastResult?.message ?? "Forecast is unavailable until there is enough history and a trained model.")}</div>}
          </article>
          <article className="panel model-panel"><div className="panel-heading"><div><h3>Unusual spending</h3><p>Transactions flagged for your review</p></div><Activity size={17} color="#e8aa67" /></div>
            {loading ? <div className="table-loading"><Skeleton /><Skeleton /></div> : anomalyResult?.status === "model_unavailable" ? <div className="panel-empty">{anomalyResult.message}</div> : (anomalyResult?.items ?? []).filter(item => item.flagged_for_review === true).length ? <><div className="anomaly-list">{(anomalyResult?.items ?? []).filter(item => item.flagged_for_review === true).slice(0, 4).map(item => <div className="anomaly-row" key={String(item.transaction_id)}><span><strong>{String(item.description)}</strong><small>{String(item.date)} · {String(item.category)} · score {Number(item.anomaly_score).toFixed(3)}</small></span><b>{money(String(item.amount))}</b></div>)}</div><p className="model-notice">{anomalyResult?.notice}</p></> : <div className="panel-empty">No transactions were flagged for review by the available model.</div>}
          </article>
        </div>

        <article className="panel transactions-panel" id="transactions"><div className="panel-heading"><div><h3>Transactions</h3><p>Review, search, filter, and change transaction categories.</p></div><div className="transaction-tools"><button className="auto-category-button" type="button" disabled={autoCategorizing} onClick={() => void autoCategorize()}><Tags size={14} />{autoCategorizing ? "Categorizing…" : "Categorize uncategorized"}</button><button className="clear-data-button" type="button" onClick={() => setShowResetConfirmation(true)}>Clear imported data</button><form className="transaction-filters" onSubmit={event => { event.preventDefault(); setSearchTerm(draftSearch.trim()); }}><input type="search" aria-label="Search transactions" placeholder="Search description" value={draftSearch} onChange={event => setDraftSearch(event.target.value)} /><select aria-label="Filter by type" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}><option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option></select><select aria-label="Filter by category" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="">All categories</option><option value="Uncategorized">Uncategorized</option>{categoryOptions.map(category => <option key={category}>{category}</option>)}</select><button type="submit">Search</button></form></div></div>
          {loading ? <div className="table-loading"><Skeleton /><Skeleton /><Skeleton /></div> : transactions.length ? <div className="table-scroll"><table><thead><tr><th>DESCRIPTION</th><th>DATE</th><th>CATEGORY</th><th>TYPE</th><th className="amount-col">AMOUNT</th></tr></thead><tbody>{transactions.map(tx => <tr key={tx.id}><td><span className={`tx-icon ${tx.type}`}>{tx.type === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span><span className="description-stack"><span className="description-cell">{tx.description}</span>{tx.category_source === "model" ? <small className="source-label model">Model suggestion</small> : tx.category_source === "rule" ? <small className="source-label rule">Suggested match</small> : tx.category_source === "manual" ? <small className="source-label manual">You changed this</small> : null}</span></td><td className="table-muted">{new Date(`${tx.date}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</td><td><select aria-label={`Category for ${tx.description}`} className="category-select" value={tx.category ?? ""} onChange={e => void correctCategory(tx.id, e.target.value)}><option value="">Uncategorized</option>{categoryOptions.map(category => <option key={category} value={category}>{category}</option>)}</select></td><td><span className={`type-label ${tx.type}`}>{tx.type}</span></td><td className={`amount-col ${tx.type}`}>{tx.type === "income" ? "+" : "−"}{money(tx.amount)}</td></tr>)}</tbody></table></div> : <div className="empty-table"><div className="empty-illustration"><FileUp size={21} /></div><div><strong>Your transactions will appear here</strong><p>Upload a CSV with Date, Description, Amount and Type columns.</p></div><button className="secondary-button" onClick={() => fileInput.current?.click()}>Choose CSV</button></div>}
        </article>
        {showResetConfirmation && <div className="reset-backdrop" role="presentation"><section className="reset-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-description" onKeyDown={event => { if (event.key === "Escape" && !resettingTransactions) setShowResetConfirmation(false); }}><span className="reset-dialog-mark"><Activity size={17} /></span><h2 id="reset-title">Clear imported transaction data?</h2><p id="reset-description">This permanently removes every transaction and CSV import record from this workspace. Your monthly budget limits will stay.</p><div className="reset-actions"><button type="button" autoFocus className="reset-cancel" disabled={resettingTransactions} onClick={() => setShowResetConfirmation(false)}>Keep data</button><button type="button" className="reset-confirm" disabled={resettingTransactions} onClick={() => void clearTransactionData()}>{resettingTransactions ? "Clearing…" : "Clear all transactions"}</button></div></section></div>}
        <footer className="footer"><span>FinSight <span className="footer-dot">·</span> Personal finance, in focus</span><span>Built around your data</span></footer>
      </div>
    </section>
  </main>;
}
