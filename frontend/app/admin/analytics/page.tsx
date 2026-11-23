"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, CheckCircle2,
  Clock3, CreditCard, Database, FileText, Goal, LayoutDashboard, LockKeyhole,
  RefreshCw, ReceiptText, ShieldCheck, UserCheck, UserPlus, Users, Wallet,
  AlertTriangle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api, auth } from "../../../src/services/api";
import styles from "./admin-analytics.module.css";

type DailyPoint = { date: string; signups: number; requests: number; active_users: number };
type FeatureUsage = { feature: string; requests: number };
type ActivityItem = {
  id: string; event: string; area: string; method: string; route: string;
  status_code: number; duration_ms: number; user_email: string; created_at: string;
};
type AnalyticsData = {
  generated_at: string;
  range_days: number;
  telemetry_started_at: string | null;
  summary: {
    total_users: number; verified_users: number; disabled_users: number;
    new_users: number; previous_new_users: number; active_users_period: number;
    active_users_7d: number; active_users_30d: number; sign_ins: number;
    sign_in_failures: number; api_requests: number; api_errors: number;
    api_error_rate: number; transactions_total: number; transactions_period: number;
    budgets_total: number; goals_total: number; bills_total: number; receipts_total: number;
  };
  daily: DailyPoint[];
  feature_usage: FeatureUsage[];
  recent_activity: ActivityItem[];
};

const number = (value: number | undefined) =>
  new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(value ?? 0);

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}
function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function MetricCard({ icon: Icon, label, value, note, tone = "lime" }: {
  icon: LucideIcon; label: string; value: string | number; note: string; tone?: "lime" | "sage" | "amber";
}) {
  return (
    <article className={styles.metricCard}>
      <div className={styles.metricTop}>
        <span className={styles.metricLabel}>{label}</span>
        <span className={styles.metricIcon} data-tone={tone}><Icon size={18} /></span>
      </div>
      <strong className={styles.metricValue}>{typeof value === "number" ? number(value) : value}</strong>
      <span className={styles.metricNote}>{note}</span>
    </article>
  );
}

function TrendChart({ data }: { data: DailyPoint[] }) {
  const width = 760;
  const height = 205;
  const padX = 22;
  const padY = 18;
  const max = Math.max(1, ...data.map((item) => item.requests), ...data.map((item) => item.signups));
  const point = (value: number, index: number) => {
    const x = padX + (data.length <= 1 ? 0 : (index * (width - padX * 2)) / (data.length - 1));
    const y = height - padY - (value / max) * (height - padY * 2);
    return { x, y };
  };
  const line = (key: "requests" | "signups") =>
    data.map((item, index) => {
      const p = point(item[key], index);
      return `${index === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    }).join(" ");
  return (
    <div className={styles.chartWrap}>
      <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily API requests and new signups">
        {[0, 1, 2, 3].map((lineIndex) => {
          const y = padY + (lineIndex * (height - padY * 2)) / 3;
          return <line key={lineIndex} x1={padX} x2={width - padX} y1={y} y2={y} className={styles.gridLine} />;
        })}
        <path d={line("requests")} className={styles.requestLine} />
        <path d={line("signups")} className={styles.signupLine} />
      </svg>
      <div className={styles.chartAxis}>
        <span>{data[0] ? formatDate(data[0].date) : "—"}</span>
        <span>{data[Math.floor((data.length - 1) / 2)] ? formatDate(data[Math.floor((data.length - 1) / 2)].date) : ""}</span>
        <span>{data[data.length - 1] ? formatDate(data[data.length - 1].date) : "—"}</span>
      </div>
      <div className={styles.legend}>
        <span><i className={styles.legendRequest} /> API activity</span>
        <span><i className={styles.legendSignup} /> New signups</span>
      </div>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (range: number) => {
    setLoading(true);
    setError("");
    try {
      await auth.getUser();
      const result = await api.get(`/api/v1/admin/analytics?days=${range}`);
      setData(result.data as AnalyticsData);
    } catch (cause) {
      setData(null);
      setError(cause instanceof Error ? cause.message : "The analytics data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(30); }, [load]);

  const changeRange = (range: number) => {
    setDays(range);
    void load(range);
  };

  const s = data?.summary;
  const maxFeature = Math.max(1, ...(data?.feature_usage ?? []).map((item) => item.requests));

  return (
    <main className={styles.page}>
      <aside className={styles.sidebar}>
        <a className={styles.brand} href="/" aria-label="SabiBudget home">
          <span className={styles.brandMark}><BarChart3 size={22} /></span>
          <span>Sabi<span>Budget</span></span>
        </a>
        <div className={styles.sidebarLabel}>WORKSPACE</div>
        <div className={styles.navItem}><LayoutDashboard size={17} /> Overview</div>
        <div className={`${styles.navItem} ${styles.navActive}`}><Activity size={17} /> App analytics</div>
        <div className={styles.sidebarFoot}>
          <span className={styles.secureDot} />
          Admin workspace
          <small>Restricted access</small>
        </div>
      </aside>

      <section className={styles.main}>
        <header className={styles.header}>
          <div>
            <div className={styles.breadcrumb}>SabiBudget <span>/</span> Administration</div>
            <h1>App analytics</h1>
            <p>Monitor product usage, account growth and application activity.</p>
          </div>
          <div className={styles.headerActions}>
            <a className={styles.homeLink} href="/">Open app</a>
            <button className={styles.refreshButton} onClick={() => void load(days)} disabled={loading}>
              <RefreshCw size={16} className={loading ? styles.spinning : ""} /> Refresh
            </button>
          </div>
        </header>

        {error ? (
          <section className={styles.accessPanel}>
            <span className={styles.lockIcon}><LockKeyhole size={24} /></span>
            <h2>Analytics access unavailable</h2>
            <p>{error}</p>
            <p className={styles.accessHint}>This page requires an authenticated SabiBudget account listed in the backend <code>ADMIN_EMAILS</code> setting. Regular customer accounts cannot view these metrics.</p>
            <button className={styles.refreshButton} onClick={() => void load(days)}><RefreshCw size={16} /> Try again</button>
          </section>
        ) : (
          <>
            <div className={styles.toolbar}>
              <div className={styles.rangeLabel}><CalendarDays size={16} /> Reporting period</div>
              <div className={styles.rangeButtons}>
                {[7, 30, 90].map((range) => (
                  <button key={range} onClick={() => changeRange(range)} className={days === range ? styles.rangeActive : ""}>{range} days</button>
                ))}
              </div>
              <span className={styles.lastUpdated}>{data ? `Updated ${formatDateTime(data.generated_at)}` : "Loading metrics…"}</span>
            </div>

            <div className={styles.sectionHeading}>
              <div><h2>Growth and engagement</h2><p>Account counts are historical; active-user figures depend on recorded product activity.</p></div>
              <span className={styles.liveTag}><span /> LIVE DATA</span>
            </div>
            <div className={styles.metricGrid}>
              <MetricCard icon={Users} label="Total accounts" value={s?.total_users ?? 0} note="All registered accounts" />
              <MetricCard icon={UserPlus} label="New signups" value={s?.new_users ?? 0} note={`Previous period: ${number(s?.previous_new_users)}`} tone="sage" />
              <MetricCard icon={UserCheck} label="Active users · 7 days" value={s?.active_users_7d ?? 0} note="Distinct users with API activity" />
              <MetricCard icon={Activity} label="Active users · 30 days" value={s?.active_users_30d ?? 0} note="Distinct users with API activity" tone="sage" />
            </div>

            <div className={styles.chartGrid}>
              <section className={styles.panel}>
                <div className={styles.panelHeader}><div><h3>Usage over time</h3><p>Daily backend requests and signups</p></div><Activity size={18} /></div>
                {loading ? <div className={styles.chartLoading}>Refreshing activity…</div> : <TrendChart data={data?.daily ?? []} />}
              </section>
              <section className={styles.panel}>
                <div className={styles.panelHeader}><div><h3>Authentication</h3><p>Sign-in activity in selected period</p></div><ShieldCheck size={18} /></div>
                <div className={styles.authMetrics}>
                  <div><span>Successful sign-ins</span><strong>{number(s?.sign_ins)}</strong><small>Completed email or Google sign-in</small></div>
                  <div><span>Failed sign-ins</span><strong className={styles.warningValue}>{number(s?.sign_in_failures)}</strong><small>Unsuccessful attempts</small></div>
                  <div><span>Verified accounts</span><strong>{number(s?.verified_users)}</strong><small>Accounts with verified email / identity</small></div>
                  <div><span>Disabled accounts</span><strong>{number(s?.disabled_users)}</strong><small>Currently inactive accounts</small></div>
                </div>
              </section>
            </div>

            <div className={styles.sectionHeading}><div><h2>Product activity</h2><p>Feature usage and saved record counts, without exposing transaction amounts.</p></div></div>
            <div className={styles.activityGrid}>
              <section className={styles.panel}>
                <div className={styles.panelHeader}><div><h3>Feature usage</h3><p>API requests by app area · selected period</p></div><BarChart3 size={18} /></div>
                {data?.feature_usage.length ? (
                  <div className={styles.featureList}>
                    {data.feature_usage.map((item) => (
                      <div className={styles.featureItem} key={item.feature}>
                        <div><span>{item.feature}</span><strong>{number(item.requests)}</strong></div>
                        <div className={styles.progressTrack}><span style={{ width: `${Math.max(2, item.requests / maxFeature * 100)}%` }} /></div>
                      </div>
                    ))}
                  </div>
                ) : <div className={styles.emptyState}>Feature usage will appear when users interact with the app.</div>}
              </section>
              <section className={styles.panel}>
                <div className={styles.panelHeader}><div><h3>Saved records</h3><p>Current database totals</p></div><Database size={18} /></div>
                <div className={styles.recordGrid}>
                  <div><Wallet size={17} /><span>Transactions</span><strong>{number(s?.transactions_total)}</strong><small>{number(s?.transactions_period)} created in period</small></div>
                  <div><CreditCard size={17} /><span>Budgets</span><strong>{number(s?.budgets_total)}</strong><small>Saved budget plans</small></div>
                  <div><Goal size={17} /><span>Savings goals</span><strong>{number(s?.goals_total)}</strong><small>Saved goals</small></div>
                  <div><ReceiptText size={17} /><span>Bills</span><strong>{number(s?.bills_total)}</strong><small>Saved bill records</small></div>
                  <div><FileText size={17} /><span>Receipts</span><strong>{number(s?.receipts_total)}</strong><small>Uploaded receipts</small></div>
                </div>
              </section>
            </div>

            <div className={styles.lowerGrid}>
              <section className={styles.panel}>
                <div className={styles.panelHeader}><div><h3>Platform health</h3><p>Observed backend request outcomes</p></div><ShieldCheck size={18} /></div>
                <div className={styles.healthRow}><span>API requests</span><strong>{number(s?.api_requests)}</strong></div>
                <div className={styles.healthRow}><span>Failed responses (4xx / 5xx)</span><strong className={s?.api_errors ? styles.warningValue : ""}>{number(s?.api_errors)}</strong></div>
                <div className={styles.healthRow}><span>Error rate</span><strong>{(s?.api_error_rate ?? 0).toFixed(1)}%</strong></div>
                <div className={styles.healthNote}><CheckCircle2 size={15} /> Request outcomes are measured by the SabiBudget API telemetry.</div>
              </section>
              <section className={styles.panel}>
                <div className={styles.panelHeader}><div><h3>Measurement coverage</h3><p>When activity collection began</p></div><Clock3 size={18} /></div>
                <div className={styles.coverageDate}>{data?.telemetry_started_at ? formatDate(data.telemetry_started_at) : "Not started"}</div>
                <p className={styles.coverageText}>Account totals include existing records. Active-user, feature-usage and API metrics begin only after the activity migration and backend release are applied.</p>
                <div className={styles.coverageNote}><AlertTriangle size={15} /> Payment and subscription reporting is not included because payment processing is not enabled in the current backend.</div>
              </section>
            </div>

            <section className={styles.panel}>
              <div className={styles.panelHeader}><div><h3>Recent app activity</h3><p>Latest observed API events · route templates only</p></div><span className={styles.activityCount}>{number(data?.recent_activity.length)} events</span></div>
              <div className={styles.tableWrap}>
                <table className={styles.activityTable}>
                  <thead><tr><th>Activity</th><th>Account</th><th>Endpoint</th><th>Status</th><th>Response</th><th>Time</th></tr></thead>
                  <tbody>
                    {(data?.recent_activity ?? []).map((event) => (
                      <tr key={event.id}>
                        <td><span className={styles.eventName}>{event.event === "api.request" ? `${event.method} · ${event.area}` : event.event.replaceAll(".", " ")}</span></td>
                        <td>{event.user_email}</td>
                        <td><code>{event.route}</code></td>
                        <td><span className={event.status_code >= 400 ? styles.statusError : styles.statusOk}>{event.status_code}</span></td>
                        <td>{number(event.duration_ms)} ms</td>
                        <td>{formatDateTime(event.created_at)}</td>
                      </tr>
                    ))}
                    {!data?.recent_activity.length && <tr><td colSpan={6} className={styles.emptyTable}>No activity has been recorded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <footer className={styles.footer}>
              <span><ShieldCheck size={14} /> Admin-only analytics</span>
              <span>Financial transaction details are not displayed in this workspace.</span>
            </footer>
          </>
        )}
        {loading && !data && !error && <div className={styles.loadingOverlay}>Loading analytics from SabiBudget…</div>}
      </section>
    </main>
  );
}
