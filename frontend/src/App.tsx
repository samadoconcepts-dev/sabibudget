'use client';

import { useEffect, useMemo, useState } from 'react';
import { auth, api } from './services/api';
import PrivyGoogleButton from './components/PrivyGoogleButton';

type Tx = { id: number; name: string; cat: string; amount: number; type: 'income' | 'expense'; date: string; source?: string };
type Tab = 'Home' | 'Activity' | 'Insights' | 'Reports' | 'Plan' | 'Goals' | 'Bills' | 'Connect' | 'Team' | 'Profile' | 'Help';
type Goal = { id: number; name: string; target: number; saved: number };
type Bill = { id: number; name: string; amount: number; dueDate: string; frequency: 'Weekly' | 'Monthly' | 'Yearly' };
const currency = 'NGN';
const categories = ['Food', 'Transport', 'Shopping', 'Bills', 'Health', 'Housing', 'Income', 'Other'];
const formatAmountInput = (raw: string) => { const cleaned = raw.replace(/[^0-9.]/g, ''); const parts = cleaned.split('.'); const whole = (parts[0] || '').replace(/^0+(?=\\d)/, ''); const grouped = whole.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ','); return parts.length > 1 ? grouped + '.' + parts.slice(1).join('').slice(0, 2) : grouped; };
const parseAmountInput = (raw: string) => Number(raw.replace(/,/g, ''));

const faqGroups = [
  { title: 'Getting started', icon: 'spark', items: [
    { q: 'What is SabiBudget?', a: 'SabiBudget is a personal money companion that helps you record income and expenses, plan spending, track savings goals, manage upcoming bills and understand your money through insights.' },
    { q: 'How do I get started?', a: 'Create an account or sign in, add your first income or expense in Naira (₦) in Home or Activity, then set your monthly spending limit in Profile and build a plan.' },
    { q: 'Does SabiBudget start with a balance?', a: 'Yes, your recorded balance starts at zero. It changes as you add income and expense transactions. SabiBudget does not add sample transactions or pretend to know your bank balance.' },
  ]},
  { title: 'Home & Activity', icon: 'activity', items: [
    { q: 'What does Home show?', a: 'Home gives you a snapshot of your recorded balance, income, expenses, spending activity and recent transactions. The figures are based on entries you add or import.' },
    { q: 'How do I add income or an expense?', a: 'On Home, choose Add income or Add expense. Enter a description, amount and category, then save. You can also add and review transactions from Activity.' },
    { q: 'Can I edit or delete a transaction?', a: 'Activity currently lets you search, review and delete recorded transactions. To correct an entry, delete it and add the corrected transaction.' },
    { q: 'Can I export my transactions?', a: 'Yes. Open Activity and select Export CSV to download your recorded transactions as a spreadsheet-friendly CSV file.' },
  ]},
  { title: 'Insights & AI Coach', icon: 'chart', items: [
    { q: 'What are Insights for?', a: 'Insights shows spending by category, offers an AI money coach and can analyse your recorded income, expenses and budget to help you spot patterns.' },
    { q: 'What information does the AI Coach use?', a: 'The coach receives the transaction records, currency, budget, payday, expected income plan, goals and bills that you submit through SabiBudget to answer your question. Do not enter passwords, PINs or other secrets.' },
    { q: 'Why do I see a message asking me to add transactions?', a: 'SabiBudget analyses your actual records. If you have not added or imported transactions, there is not enough personal spending data to produce a meaningful review.' },
    { q: 'Are AI insights financial advice?', a: 'No. They are informational suggestions based on the records you provide. Check important decisions independently and remember that incomplete records can produce incomplete insights.' },
  ]},
  { title: 'Plan & Goals', icon: 'plan', items: [
    { q: 'What does Safe to Spend mean?', a: 'It is an estimate calculated from your recorded balance, listed upcoming bills and the days until your selected payday. It is not a live bank balance or a guarantee that money is available.' },
    { q: 'How is my monthly budget calculated?', a: 'Your monthly spending limit is set in Profile. SabiBudget subtracts expenses recorded for the current month to estimate the remaining budget.' },
    { q: 'How do I set my payday?', a: 'Open Plan and enter the usual day of the month you expect to be paid. You can also enter an optional expected income amount. These are planning inputs, not confirmed salary deposits.' },
    { q: 'How do savings goals work?', a: 'Open Goals, enter a goal name and target amount, optionally add what you have already saved, then create the goal. Use Add savings to record contributions and track progress.' },
  ]},
  { title: 'Bills & Connect', icon: 'bank', items: [
    { q: 'How do I track a bill?', a: 'Open Bills and enter the bill name, amount, next due date and frequency. SabiBudget lists bills you entered that are due within the next 30 days and uses them in planning estimates.' },
    { q: 'Will SabiBudget remind me automatically before a bill is due?', a: 'Bills currently help you record and review due dates inside the app. Do not rely on push notifications or automatic payment reminders unless a reminder feature is explicitly enabled in your app.' },
    { q: 'Can SabiBudget connect directly to my bank?', a: 'A live bank-data provider is not currently configured. The Connect page explains this and does not claim that your bank is connected. A future connection would require a supported provider and your explicit authorisation.' },
    { q: 'How can I import a bank statement?', a: 'Open Connect and choose a CSV statement exported from your bank. SabiBudget reads supported columns such as description or name and amount, then adds valid rows to Activity. Review imported entries and categories.' },
    { q: 'Can SabiBudget read activity inside another banking app?', a: 'No. A normal web app cannot silently read another app’s private activity or notifications. Bank data access requires a supported, authorised provider connection or a statement you choose to import.' },
  ]},
  { title: 'SabiBudget Team', icon: 'user', items: [
    { q: 'What is a Team workspace?', a: 'A Team workspace lets a family or small business manage selected shared budgets and expenses together. It is separate from your personal SabiBudget finances.' },
    { q: 'How many people can join a workspace?', a: 'A workspace supports up to 10 seats in total, including the owner. The owner creates the workspace and can invite other people using the workspace invitation code.' },
    { q: 'How do I create or join a workspace?', a: 'Open More → Team. To create one, enter a workspace name and choose Family or Business. To join an existing workspace, enter the invitation code shared by its owner.' },
    { q: 'What do the Team roles mean?', a: 'Owner controls the workspace and membership. Admin helps manage workspace operations. Accountant handles financial review and expense approvals. Manager oversees operations and submits expenses but cannot approve them. Members can submit expenses and view information shared with them.' },
    { q: 'Can workspace members see my personal transactions?', a: 'No. Your personal transactions remain in your personal account. Only information you add to the shared workspace is available to workspace members according to their permissions.' },
    { q: 'How do shared budgets work?', a: 'An owner, admin or accountant can set a monthly limit for a category such as Food, Transport, Bills or Operations. The workspace compares that limit with approved expenses in the same category and month.' },
    { q: 'Do pending or rejected expenses count toward a shared budget?', a: 'No. The shared budget progress counts approved expenses only. Pending claims are awaiting review, while rejected claims are excluded.' },
    { q: 'Who can approve Team expenses?', a: 'The Accountant role is responsible for reviewing and approving or rejecting submitted expenses. Managers and members can submit claims but do not have approval authority.' },
    { q: 'Can I download a Team financial report?', a: 'Yes. In the Team workspace, use Export CSV in the financial report section. The report includes the selected month’s shared category budgets, approved spending and remaining amounts.' },
    { q: 'Does Team include live bank syncing?', a: 'No live bank-data provider is currently configured. Team budgets and expenses can be managed in the workspace, but bank connections and automatic syncing are not yet available.' },
  ]},
  { title: 'Plans, pricing & payments', icon: 'wallet', items: [
    { q: 'What SabiBudget plans are available?', a: 'SabiBudget currently displays Free, Plus, Pro and Team plans. Free is ₦0. Plus is ₦999 per month or ₦9,990 per year. Pro is ₦1,999 per month or ₦19,990 per year. Team is ₦4,999 per month or ₦49,990 per year for up to 10 seats.' },
    { q: 'What is the difference between monthly and yearly billing?', a: 'Monthly shows the amount charged for one month. Yearly shows the full annual amount charged for a year; the smaller monthly equivalent is an illustration, not the amount charged each month.' },
    { q: 'Can I upgrade to Plus, Pro or Team right now?', a: 'Not yet. Subscription payments are not connected to a payment provider. Plan prices are displayed for review only, and paid access is not activated by selecting a plan. Your account remains on Free until a payment is verified and billing is enabled.' },
    { q: 'Will I be charged when I view a paid plan?', a: 'No. Viewing the plan page does not charge you. Upgrade buttons are currently disabled while payment integration is being prepared.' },
    { q: 'Who pays for a Team workspace?', a: 'The planned Team model is owner-paid for up to 10 seats, including the owner. Subscription checkout and recurring billing are not enabled yet.' },
  ]},
  { title: 'Profile, privacy & account', icon: 'user', items: [
    { q: 'Which currency does SabiBudget use?', a: 'SabiBudget currently focuses on Nigeria and uses Nigerian Naira (₦) for every amount. Currency selection is disabled in this Nigeria-first release. Support for other countries may be introduced later.' },
    { q: 'Where is my information stored?', a: 'When you sign in, SabiBudget saves your budget records in authenticated cloud storage linked to your account. The server checks your signed-in user identity and uses it as the record key so one user’s records are not intentionally shared with another. Keep a separate CSV backup. No online service can guarantee zero security risk.' },
    { q: 'Does SabiBudget connect to my bank or store bank passwords?', a: 'Live bank connections are not currently enabled. CSV import is available. Never enter bank passwords, card PINs, one-time passcodes or security answers into SabiBudget. A future bank connection must use a supported provider and an explicit bank authorisation flow.' },
    { q: 'How do I sign out?', a: 'Open Profile or use the sign-out control in the desktop sidebar, then choose Sign out.' },
    { q: 'Is SabiBudget a bank or payment app?', a: 'No. SabiBudget is a money tracking and planning tool. It does not hold deposits, move money, pay bills or replace your bank.' },
  ]},
];

function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-7h6v7"/></>,
    activity: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
    chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
    bank: <><path d="m3 9 9-6 9 6"/><path d="M5 10v8m4-8v8m6-8v8m4-8v8M3 21h18"/></>,
    user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    'arrow-down': <><path d="M12 4v16"/><path d="m5 13 7 7 7-7"/></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    wallet: <><rect x="3" y="6" width="18" height="15" rx="3"/><path d="M3 9V6a3 3 0 0 1 3-3h12M16 14h5"/></>,
    swap: <><path d="m7 7 3-3 3 3M10 4v12m7 1-3 3-3-3m3 3V8"/></>,
    dots: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    plan: <><path d="M4 18h16"/><path d="M6 15V9m6 6V5m6 10v-4"/><path d="m4 7 5-3 5 3 6-4"/></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></>,
    help: <><circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-1.1 1-2 1.3-2 3M12 17h.01"/></>,
    team: <><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M15 15a5 5 0 0 1 6.5 4"/></>
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.dots}</svg>;
}
function Brand() {
  return <div className="brand"><span className="brand-logo"><img src="/resources/sabibudget-icon.png" alt="" /></span><b>Sabi<span>Budget</span></b></div>;
}

type PlanTier = 'free' | 'plus' | 'pro' | 'team';
const PLAN_LABELS: Record<PlanTier, string> = { free: 'Free', plus: 'Plus', pro: 'Pro', team: 'Team' };
function PlanAvatar({ plan = 'free', size = 'normal' }: { plan?: PlanTier; size?: 'normal' | 'large' }) {
  const ids = { free: 'avatarFree', plus: 'avatarPlus', pro: 'avatarPro', team: 'avatarTeam' };
  const id = ids[plan];
  return <span className={`plan-avatar plan-avatar-${plan} ${size === 'large' ? 'plan-avatar-large' : ''}`} title={PLAN_LABELS[plan] + ' plan'} aria-label={PLAN_LABELS[plan] + ' plan profile icon'}>
    <svg viewBox="0 0 64 64" role="img" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'Bg'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity=".34"/><stop offset="1" stopColor="#000000" stopOpacity=".2"/></linearGradient>
        <linearGradient id={id + 'Face'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe0b7"/><stop offset="1" stopColor="#b96e45"/></linearGradient>
        <linearGradient id={id + 'Body'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f8ffe0"/><stop offset="1" stopColor="#9bbd37"/></linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={plan === 'free' ? '#667b37' : plan === 'plus' ? '#277f70' : plan === 'pro' ? '#5546a5' : '#9b6b2d'}/>
      <circle cx="32" cy="32" r="30" fill={`url(#${id}Bg)`}/>
      <ellipse cx="32" cy="54" rx="21" ry="14" fill={`url(#${id}Body)`}/>
      <path d="M17 53c1-10 7-15 15-15s14 5 15 15" fill={`url(#${id}Body)`}/>
      <ellipse cx="32" cy="27" rx="13" ry="15" fill={`url(#${id}Face)`}/>
      <path d="M19 26c-1-13 7-19 15-18 9 1 14 8 12 18-3-4-7-7-12-8-5 4-10 6-15 8Z" fill="#392b25"/>
      <circle cx="27" cy="28" r="1.5" fill="#30241e"/><circle cx="37" cy="28" r="1.5" fill="#30241e"/>
      <path d="M28 34q4 3 8 0" stroke="#824b35" strokeWidth="1.6" fill="none" strokeLinecap="round"/>
      {plan === 'free' && <path d="M45 10c5-5 11-2 10 3-1 4-7 6-10 8-3-4-5-8 0-11Z" fill="#d8ff72" stroke="#f3ffb8" strokeWidth="1"/>}
      {plan === 'plus' && <path d="m49 7 2.5 5 5.5.8-4 3.8.9 5.4-4.9-2.6-4.9 2.6.9-5.4-4-3.8 5.5-.8Z" fill="#b7fff0" stroke="#eafffa" strokeWidth="1"/>}
      {plan === 'pro' && <path d="m50 6 7 7-7 9-7-9Z" fill="#d7caff" stroke="#ffffff" strokeWidth="1.2"/ >}
      {plan === 'team' && <><circle cx="48" cy="10" r="4" fill="#ffe4a6"/><circle cx="55" cy="15" r="3" fill="#fff0c9"/><path d="M42 22q1-7 7-7t7 7" fill="#ffe4a6"/></>}
    </svg>
    <i>{PLAN_LABELS[plan]}</i>
  </span>;
}
function money(n: number, c: string) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(n); }
  catch { return c + ' ' + Math.round(n).toLocaleString(); }
}
function dateLabel(d: string) { const parsed = parseLocalDate(d); return (parsed || new Date(d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); }
function parseLocalDate(value: string) {
  const text = String(value || '').trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const slash = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (slash) {
    const first = Number(slash[1]), second = Number(slash[2]), year = Number(slash[3]);
    const usOrder = typeof navigator !== 'undefined' && /^en-US/i.test(navigator.language);
    const month = first > 12 ? second : second > 12 ? first : usOrder ? first : second;
    const day = first > 12 ? first : second > 12 ? second : usOrder ? second : first;
    return new Date(year, month - 1, day);
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}


export default function App() {
  const [user, setUser] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(() => window.location.hash.startsWith('#/reset-password') ? 'reset' : 'login');
  const [authFormOpen, setAuthFormOpen] = useState(() => window.location.hash.startsWith('#/reset-password'));
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [cloudReady, setCloudReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState('Connecting securely…');
  const [cloudConflict, setCloudConflict] = useState(false);
  const [tab, setTab] = useState<Tab>('Home');
  const [moreOpen, setMoreOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readNotifications, setReadNotifications] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem('pb-read-notifications') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } });
  useEffect(() => { if (['Home', 'Activity', 'Insights', 'Reports', 'Plan'].includes(tab)) setMoreOpen(false); }, [tab]);
  useEffect(() => {
    if (!user) return;
    void api.post('/api/v1/analytics/events', { event_name: 'ui.tab_view', area: tab }).catch(() => {});
  }, [tab, user]);
  useEffect(() => { localStorage.setItem('pb-read-notifications', JSON.stringify(readNotifications)); }, [readNotifications]);
  const [faqSearch, setFaqSearch] = useState('');
  const [openFaq, setOpenFaq] = useState('What is SabiBudget?');

  const [items, setItems] = useState<Tx[]>(() => {
    try { const v = JSON.parse(localStorage.getItem('pocketbudget') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  const [budget, setBudget] = useState(Number(localStorage.getItem('pb-budget') || 250000));
  const [categoryBudgets, setCategoryBudgets] = useState<Record<string, number>>(() => { try { const v = JSON.parse(localStorage.getItem('pb-category-budgets') || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } });
  const [budgetCategory, setBudgetCategory] = useState('Food');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [cat, setCat] = useState('Food');
  const [search, setSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [txCategoryFilter, setTxCategoryFilter] = useState('all');
  const [txDateFrom, setTxDateFrom] = useState('');
  const [txDateTo, setTxDateTo] = useState('');
  const [editingTxId, setEditingTxId] = useState<number | null>(null);
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0,10));
  const [period, setPeriod] = useState('November');
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [bankNotice, setBankNotice] = useState('');
  const [csvName, setCsvName] = useState('');
  const [chartMode, setChartMode] = useState('Week');
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7));
  const [goals, setGoals] = useState<Goal[]>(() => { try { const v = JSON.parse(localStorage.getItem('pb-goals') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } });
  const [bills, setBills] = useState<Bill[]>(() => { try { const v = JSON.parse(localStorage.getItem('pb-bills') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } });
  const [payday, setPayday] = useState(localStorage.getItem('pb-payday') || '25');
  const [incomePlan, setIncomePlan] = useState(Number(localStorage.getItem('pb-income-plan') || 0));
  const [goalName, setGoalName] = useState(''); const [goalTarget, setGoalTarget] = useState(''); const [goalSaved, setGoalSaved] = useState('');
  const [billName, setBillName] = useState(''); const [billAmount, setBillAmount] = useState(''); const [billDue, setBillDue] = useState(new Date().toISOString().slice(0, 10)); const [billFrequency, setBillFrequency] = useState<Bill['frequency']>('Monthly');
  const [coachQuestion, setCoachQuestion] = useState(''); const [coachAnswer, setCoachAnswer] = useState(''); const [coachBusy, setCoachBusy] = useState(false);
  const [, setTeamWorkspaces] = useState<any[]>([]);
  const [billingCycle, setBillingCycle] = useState<'monthly'|'annual'>('monthly');
  const currentPlan = 'free' as PlanTier; // Paid access remains locked until verified billing is connected.
  const [activeWorkspace, setActiveWorkspace] = useState<any>(null);
  const [teamExpenses, setTeamExpenses] = useState<any[]>([]);
  const [teamName, setTeamName] = useState('');
  const [teamKind, setTeamKind] = useState<'family'|'business'>('family');
  const [teamInviteCode, setTeamInviteCode] = useState('');
  const [teamInviteRole, setTeamInviteRole] = useState('member');
  const [teamGeneratedCode, setTeamGeneratedCode] = useState('');
  const [teamExpenseName, setTeamExpenseName] = useState('');
  const [teamExpenseAmount, setTeamExpenseAmount] = useState('');
  const [teamNotice, setTeamNotice] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamBudgetCategory, setTeamBudgetCategory] = useState('Food');
  const [teamBudgetAmount, setTeamBudgetAmount] = useState('');
  const [teamBudgetMonth, setTeamBudgetMonth] = useState(new Date().toISOString().slice(0,7));
  const [teamExpenseCategory, setTeamExpenseCategory] = useState('Other');

  useEffect(() => {
    let live = true;
    const restore = async () => {
      try {
        const currentUser = await auth.getUser();
        if (!live) return;
        setUser(currentUser);
        setAuthReady(true);
        if (!currentUser) {
          setCloudReady(false);
          return;
        }
        setSyncStatus('Loading your secure cloud data…');
        const response = await api.get('/api/data');
        if (!live) return;
        const cloud = response?.data?.data;
        if (cloud) {
          setItems(Array.isArray(cloud.transactions) ? cloud.transactions : []);
          setGoals(Array.isArray(cloud.goals) ? cloud.goals : []);
          setBills(Array.isArray(cloud.bills) ? cloud.bills : []);

          setBudget(Number(cloud.budget ?? 250000));
          setCategoryBudgets(cloud.categoryBudgets && typeof cloud.categoryBudgets === 'object' ? cloud.categoryBudgets : {});
          setPayday(String(cloud.payday || '25'));
          setIncomePlan(Number(cloud.incomePlan || 0));
          setSyncStatus('Cloud data loaded');
        } else {
          // Never silently copy browser-wide financial data into a newly authenticated account.
          // Keep a local recovery copy separate until the account holder explicitly imports it.
          const backupKey = 'sabibudget-pre-migration-device-backup';
          if (!localStorage.getItem(backupKey)) {
            const readDeviceValue = (key: string, fallback: any) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
            const deviceBackup = {
              transactions: readDeviceValue('pocketbudget', []),
              goals: readDeviceValue('pb-goals', []),
              bills: readDeviceValue('pb-bills', []),
              budget: Number(localStorage.getItem('pb-budget') || 250000),
              categoryBudgets: readDeviceValue('pb-category-budgets', {}),
              payday: localStorage.getItem('pb-payday') || '25',
              incomePlan: Number(localStorage.getItem('pb-income-plan') || 0),
              savedAt: new Date().toISOString(),
            };
            localStorage.setItem(backupKey, JSON.stringify(deviceBackup));
          }
          setItems([]);
          setGoals([]);
          setBills([]);
          setBudget(250000);
          setCategoryBudgets({});
          setPayday('25');
          setIncomePlan(0);
          setSyncStatus('Secure account ready. Existing device-only data was kept separate for review.');
        }
        setCloudReady(true);
      } catch (e) {
        console.error('SabiBudget cloud restore failed', e);
        if (live) {
          setSyncStatus('Cloud sync unavailable — your device data is still here');
          setCloudReady(false);
          setAuthError('Could not load or back up your cloud data. Check your connection and reload before making important changes.');
        }
      }
    };
    restore();
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!cloudReady || !user || cloudConflict) return;
    localStorage.setItem('pocketbudget', JSON.stringify(items));

    localStorage.setItem('pb-budget', String(budget));
    localStorage.setItem('pb-category-budgets', JSON.stringify(categoryBudgets));
    localStorage.setItem('pb-goals', JSON.stringify(goals));
    localStorage.setItem('pb-bills', JSON.stringify(bills));
    localStorage.setItem('pb-payday', payday);
    localStorage.setItem('pb-income-plan', String(incomePlan));
    setSyncStatus('Saving securely…');
    const timer = window.setTimeout(async () => {
      try {
        const result = await api.put('/api/data', { transactions: items, goals, bills, currency: 'NGN', budget, categoryBudgets, payday, incomePlan });
        setSyncStatus(result?.data?.ok ? 'All changes saved to your cloud account' : 'Cloud save needs attention');
      } catch (e) {
        console.error('SabiBudget cloud save failed', e);
        const failure = e && typeof e === 'object' ? e as { status?: number; statusCode?: number; response?: { status?: number; data?: { error?: string; message?: string } } } : {};
        const details = [e instanceof Error ? e.message : '', failure.response?.data?.error || '', failure.response?.data?.message || ''].join(' ');
        const conflict = failure.status === 409 || failure.statusCode === 409 || failure.response?.status === 409 || /409|changed in another session|created in another session/i.test(details);
        if (conflict) {
          setCloudConflict(true);
          setSyncStatus('Cloud data conflict — export a CSV backup, then reload before editing');
        } else {
          setSyncStatus('Cloud save failed — your device backup is still available');
        }
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [items, goals, bills, budget, categoryBudgets, payday, incomePlan, cloudReady, user, cloudConflict]);

  useEffect(() => {
    if (tab !== 'Team' || !user) return;
    let live = true;
    (async () => {
      setTeamBusy(true); setTeamNotice('');
      try {
        const result = await api.get('/api/team/workspaces');
        if (!live) return;
        const workspaces = result?.data?.workspaces || [];
        setTeamWorkspaces(workspaces);
        if (activeWorkspace?.id) {
          const detail = await api.get('/api/team/workspaces/' + activeWorkspace.id);
          if (live) { setActiveWorkspace(detail.data.workspace); setTeamExpenses(detail.data.expenses || []); }
        } else if (workspaces.length) {
          const detail = await api.get('/api/team/workspaces/' + workspaces[0].id);
          if (live) { setActiveWorkspace(detail.data.workspace); setTeamExpenses(detail.data.expenses || []); }
        }
      } catch (e) { if (live) setTeamNotice('Team workspace could not be loaded. Please refresh and try again.'); }
      finally { if (live) setTeamBusy(false); }
    })();
    return () => { live = false; };
  }, [tab, user]);
  const exportMigrationBackup = async () => {
    setBusy(true);
    setTeamNotice('');
    try {
      const response = await api.get('/api/migration/export');
      const payload = response?.data;
      if (payload?.format !== 'sabibudget-migration' || payload?.schemaVersion !== 1) throw new Error('Backup format could not be verified.');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sabibudget-migration-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click();
      URL.revokeObjectURL(url);
      setTeamNotice('Private migration backup downloaded. Keep this file secure.');
    } catch (err) {
      setTeamNotice(err instanceof Error ? err.message : 'Could not create your migration backup.');
    } finally {
      setBusy(false);
    }
  };

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault(); setTeamBusy(true); setTeamNotice('');
    try { const r = await api.post('/api/team/workspaces', { name: teamName, kind: teamKind }); setTeamName(''); setActiveWorkspace(r.data.workspace); setTeamWorkspaces(v => [...v, r.data.workspace]); setTeamExpenses([]); setTeamNotice('Workspace created. You are the owner.'); }
    catch (e) { setTeamNotice('Could not create workspace. Check the name and try again.'); }
    finally { setTeamBusy(false); }
  };
  const joinWorkspace = async (e: React.FormEvent) => {
    e.preventDefault(); setTeamBusy(true); setTeamNotice('');
    try { const r = await api.post('/api/team/join', { code: teamInviteCode }); setTeamInviteCode(''); setActiveWorkspace(r.data.workspace); setTeamNotice('You joined ' + r.data.workspace.name + '.'); const d = await api.get('/api/team/workspaces/' + r.data.workspace.id); setActiveWorkspace(d.data.workspace); setTeamExpenses(d.data.expenses || []); }
    catch (e) { setTeamNotice('Could not join. Check the invitation code and try again.'); }
    finally { setTeamBusy(false); }
  };
  const createTeamInvite = async () => {
    if (!activeWorkspace) return; setTeamBusy(true); setTeamNotice('');
    try { const r = await api.post('/api/team/workspaces/' + activeWorkspace.id + '/invites', { role: teamInviteRole }); setTeamGeneratedCode(r.data.code); setTeamNotice('Invitation code created. Share it with your teammate.'); }
    catch (e) { setTeamNotice('Only the owner can create invitations, and the workspace must have an available seat.'); }
    finally { setTeamBusy(false); }
  };
  const submitTeamExpense = async (e: React.FormEvent) => {
    e.preventDefault(); if (!activeWorkspace) return; setTeamBusy(true); setTeamNotice('');
    try { await api.post('/api/team/workspaces/' + activeWorkspace.id + '/expenses', { description: teamExpenseName, amount: parseAmountInput(teamExpenseAmount), category: teamExpenseCategory }); setTeamExpenseName(''); setTeamExpenseAmount(''); setTeamExpenseCategory('Other'); const d = await api.get('/api/team/workspaces/' + activeWorkspace.id); setActiveWorkspace(d.data.workspace); setTeamExpenses(d.data.expenses || []); setTeamNotice('Expense submitted for review.'); }
    catch (e) { setTeamNotice('Could not submit expense. Check the description and amount.'); }
    finally { setTeamBusy(false); }
  };
  const saveTeamBudget = async (e: React.FormEvent) => {
    e.preventDefault(); if (!activeWorkspace) return; setTeamBusy(true); setTeamNotice('');
    try {
      const result = await api.post('/api/team/workspaces/' + activeWorkspace.id + '/budgets', { category: teamBudgetCategory, amount: parseAmountInput(teamBudgetAmount), month: teamBudgetMonth });
      setActiveWorkspace((current:any) => ({ ...current, budgets: result.data.budgets || [] }));
      setTeamBudgetAmount(''); setTeamNotice('Shared monthly budget saved.');
    } catch { setTeamNotice('Could not save this shared budget. Check your role, month and amount.'); }
    finally { setTeamBusy(false); }
  };
  const removeTeamBudget = async (budgetId: string) => {
    if (!activeWorkspace) return; setTeamBusy(true);
    try {
      const result = await api.delete('/api/team/workspaces/' + activeWorkspace.id + '/budgets/' + budgetId);
      setActiveWorkspace((current:any) => ({ ...current, budgets: result.data.budgets || [] }));
      setTeamNotice('Shared budget removed.');
    } catch { setTeamNotice('Could not remove this shared budget.'); }
    finally { setTeamBusy(false); }
  };
  const decideTeamExpense = async (expenseId: string, decision: 'approved'|'rejected') => {
    if (!activeWorkspace) return; setTeamBusy(true);
    try { await api.post('/api/team/workspaces/' + activeWorkspace.id + '/expenses/' + expenseId + '/decision', { decision }); const d = await api.get('/api/team/workspaces/' + activeWorkspace.id); setTeamExpenses(d.data.expenses || []); setTeamNotice('Expense ' + decision + '.'); }
    catch (e) { setTeamNotice('You do not have permission to review this expense, or it has already been reviewed.'); }
    finally { setTeamBusy(false); }
  };

  const changeTeamRole = async (memberId: string, role: string) => {
    if (!activeWorkspace || activeWorkspace.role !== 'owner') return;
    setTeamBusy(true); setTeamNotice('');
    try {
      await api.post('/api/team/workspaces/' + activeWorkspace.id + '/members/' + memberId + '/role', { role });
      const d = await api.get('/api/team/workspaces/' + activeWorkspace.id);
      setActiveWorkspace(d.data.workspace); setTeamExpenses(d.data.expenses || []);
      setTeamNotice('Member role updated.');
    } catch { setTeamNotice('Could not update this member role.'); }
    finally { setTeamBusy(false); }
  };
  const removeTeamMember = async (memberId: string) => {
    if (!activeWorkspace || activeWorkspace.role !== 'owner' || !window.confirm('Remove this member from the workspace?')) return;
    setTeamBusy(true); setTeamNotice('');
    try {
      await api.post('/api/team/workspaces/' + activeWorkspace.id + '/members/' + memberId + '/remove', {});
      const d = await api.get('/api/team/workspaces/' + activeWorkspace.id);
      setActiveWorkspace(d.data.workspace); setTeamExpenses(d.data.expenses || []);
      setTeamNotice('Member removed from workspace.');
    } catch { setTeamNotice('Could not remove this member.'); }
    finally { setTeamBusy(false); }
  };

  const totalIn = items.filter(x => x.type === 'income').reduce((s, x) => s + x.amount, 0);
  const totalOut = items.filter(x => x.type === 'expense').reduce((s, x) => s + x.amount, 0);
  const balance = totalIn - totalOut;
  const recent = [...items].slice(0, 5);
  const filtered = items.filter(x => {
    const textMatch = (x.name + ' ' + x.cat + ' ' + (x.source || '')).toLowerCase().includes(search.toLowerCase());
    const typeMatch = txTypeFilter === 'all' || x.type === txTypeFilter;
    const categoryMatch = txCategoryFilter === 'all' || x.cat === txCategoryFilter;
    const parsed = parseLocalDate(x.date);
    const dateKey = parsed ? [parsed.getFullYear(), String(parsed.getMonth()+1).padStart(2,'0'), String(parsed.getDate()).padStart(2,'0')].join('-') : '';
    return textMatch && typeMatch && categoryMatch && (!txDateFrom || dateKey >= txDateFrom) && (!txDateTo || dateKey <= txDateTo);
  }).sort((a,b) => (parseLocalDate(b.date)?.getTime() || 0) - (parseLocalDate(a.date)?.getTime() || 0));
  const spendByCategory = useMemo(() => categories.filter(c => c !== 'Income').map(c => ({ name: c, value: items.filter(x => x.type === 'expense' && x.cat === c && (() => { const d=parseLocalDate(x.date); const n=new Date(); return !!d && d.getMonth()===n.getMonth() && d.getFullYear()===n.getFullYear(); })()).reduce((s, x) => s + x.amount, 0), limit: Number(categoryBudgets[c] || 0) })).filter(x => x.value > 0 || x.limit > 0).sort((a, b) => b.value - a.value), [items, categoryBudgets]);
  const saveCategoryBudget = (e: React.FormEvent) => { e.preventDefault(); const value=Number(budgetLimit.replace(/,/g,'')); if (!Number.isFinite(value) || value <= 0) return; setCategoryBudgets(prev => ({...prev,[budgetCategory]:value})); setBudgetLimit(''); };
  const removeCategoryBudget = (category: string) => setCategoryBudgets(prev => { const next={...prev}; delete next[category]; return next; });
  const maxCategory = Math.max(1, ...spendByCategory.map(x => x.value));
  const reportDate = new Date(reportMonth + '-01T00:00:00');
  const previousReportDate = new Date(reportDate.getFullYear(), reportDate.getMonth() - 1, 1);
  const reportTransactions = items.filter(item => {
    const date = parseLocalDate(item.date);
    return !!date && date.getFullYear() === reportDate.getFullYear() && date.getMonth() === reportDate.getMonth();
  });
  const previousReportTransactions = items.filter(item => {
    const date = parseLocalDate(item.date);
    return !!date && date.getFullYear() === previousReportDate.getFullYear() && date.getMonth() === previousReportDate.getMonth();
  });
  const reportIncome = reportTransactions.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
  const reportExpenses = reportTransactions.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
  const previousReportIncome = previousReportTransactions.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
  const previousReportExpenses = previousReportTransactions.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
  const reportNet = reportIncome - reportExpenses;
  const reportCategories = categories.filter(category => category !== 'Income').map(category => ({
    name: category,
    total: reportTransactions.filter(item => item.type === 'expense' && item.cat === category).reduce((sum, item) => sum + item.amount, 0)
  })).filter(category => category.total > 0).sort((a, b) => b.total - a.total);
  const reportCategoryMax = Math.max(1, ...reportCategories.map(category => category.total));
  const reportGoalTarget = goals.reduce((sum, goal) => sum + Math.max(0, goal.target), 0);
  const reportGoalSaved = goals.reduce((sum, goal) => sum + Math.max(0, goal.saved), 0);
  const reportMonthLabel = reportDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const previousReportLabel = previousReportDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const percentChange = (current: number, previous: number) => previous > 0 ? ((current - previous) / previous) * 100 : null;
  const exportMonthlyReport = () => {
    const rows = [
      ['SabiBudget monthly report', reportMonthLabel],
      ['Metric', 'Amount (NGN)'],
      ['Income', reportIncome],
      ['Expenses', reportExpenses],
      ['Net cash flow', reportNet],
      [],
      ['Category', 'Expense (NGN)'],
      ...reportCategories.map(category => [category.name, category.total]),
      [],
      ['Savings goal', 'Saved (NGN)', 'Target (NGN)', 'Progress (%)'],
      ...goals.map(goal => [goal.name, goal.saved, goal.target, goal.target > 0 ? Math.round(goal.saved / goal.target * 100) : 0])
    ];
    const csv = rows.map(row => row.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'sabibudget-report-' + reportMonth + '.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const series = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const useWeek = chartMode === 'Week';
    const start = useWeek ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6) : new Date(today.getFullYear(), today.getMonth(), 1);
    const days = Math.floor((today.getTime() - start.getTime()) / 86400000) + 1;
    const totals = new Map<string, number>();
    items.forEach(item => {
      if (item.type !== 'expense') return;
      const date = parseLocalDate(item.date);
      if (!date) return;
      date.setHours(0, 0, 0, 0);
      if (date < start || date > today) return;
      const key = date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
      totals.set(key, (totals.get(key) || 0) + Number(item.amount || 0));
    });
    return Array.from({ length: days }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const key = date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
      return { day: date.getDate(), date, label: String(date.getDate()), value: totals.get(key) || 0 };
    });
  }, [items, chartMode]);
  const peak = Math.max(1, ...series.map(x => x.value));
  const paydayNumber = Math.min(31, Math.max(1, Number(payday) || 25));
  const nextPayday = (() => { const d = new Date(); const p = new Date(d.getFullYear(), d.getMonth(), paydayNumber); if (p <= d) p.setMonth(p.getMonth() + 1); return p; })();
  const daysToPayday = Math.max(1, Math.ceil((nextPayday.getTime() - Date.now()) / 86400000));
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const upcomingBills = bills.map(b => {
    const due = new Date(b.dueDate + 'T00:00:00');
    const days = Math.ceil((due.getTime() - todayStart.getTime()) / 86400000);
    const multiplier = b.frequency === 'Weekly' ? 4 : b.frequency === 'Monthly' ? 1 : 1 / 12;
    return { ...b, days, projectedAmount: b.amount * multiplier };
  }).filter(b => b.days >= 0 && b.days <= 30).sort((a,b) => a.dueDate.localeCompare(b.dueDate));
  const billReserve = upcomingBills.reduce((sum, b) => sum + b.amount, 0);
  const safeDaily = Math.max(0, (balance - billReserve) / daysToPayday);
  const safeWeekly = safeDaily * Math.min(7, daysToPayday);
  const dailyBillReserve = billReserve / daysToPayday;
  const paydayShortfall = Math.max(0, billReserve - Math.max(0, balance));
  const dailyReserveNeeded = paydayShortfall / daysToPayday;
  const currentMonthExpenses = items.filter(x => x.type === 'expense' && (() => { const d = parseLocalDate(x.date); const n = new Date(); return !!d && d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); })()).reduce((sum, x) => sum + x.amount, 0);
  const remainingBudget = Math.max(0, budget - currentMonthExpenses);
  const ratio = budget > 0 ? Math.min(100, currentMonthExpenses / budget * 100) : 0;
  const notificationItems = [
    ...spendByCategory.filter(item => item.limit > 0 && item.value / item.limit >= 0.8).map(item => ({ id: 'budget-' + item.name, title: item.name + ' budget ' + (item.value >= item.limit ? 'exceeded' : 'nearly reached'), detail: money(item.value, currency) + ' spent of ' + money(item.limit, currency) + ' this month', level: item.value >= item.limit ? 'danger' : 'warning', tab: 'Plan' as Tab })),
    ...bills.map(b => { const due = parseLocalDate(b.dueDate); const days = due ? Math.ceil((due.getTime() - todayStart.getTime()) / 86400000) : 9999; return { id: 'bill-' + b.id, title: days < 0 ? b.name + ' is overdue' : days === 0 ? b.name + ' is due today' : b.name + ' is due soon', detail: money(b.amount, currency) + ' · ' + (days < 0 ? Math.abs(days) + ' day(s) overdue' : days === 0 ? 'Due today' : 'Due in ' + days + ' day(s)'), level: days < 0 ? 'danger' : 'warning', tab: 'Bills' as Tab, days }; }).filter(item => item.days <= 7)
  ];
  const unreadNotifications = notificationItems.filter(item => !readNotifications.includes(item.id));
  const markAllNotificationsRead = () => setReadNotifications(notificationItems.map(item => item.id));

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setAuthError(''); setAuthNotice('');
    try {
      if (authMode === 'register') {
        const result = await auth.register(authFullName, authEmail, authPassword);
        if (result?.development_token) {
          await auth.verifyEmail(result.development_token);
          await auth.signInWithPassword(authEmail, authPassword);
          window.location.reload();
          return;
        }
        setAuthNotice('Your account has been created. Check your email for the verification link before signing in.');
        setAuthMode('login'); setAuthPassword('');
      } else if (authMode === 'forgot') {
        const result = await auth.forgotPassword(authEmail);
        setAuthNotice(result?.message || 'If an account exists for that email, a reset link will be sent.');
        if (result?.development_token) { window.location.hash = '/reset-password?token=' + encodeURIComponent(result.development_token); setAuthMode('reset'); setAuthFormOpen(true); setAuthNotice('Development reset link is ready. Enter a new password below.'); }
        else setAuthMode('login');
      } else if (authMode === 'reset') {
        const hashQuery = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '';
        const token = new URLSearchParams(hashQuery).get('token') || '';
        if (!token) throw new Error('This password reset link is invalid. Request another reset link.');
        await auth.resetPassword(token, authPassword);
        window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/');
        setAuthNotice('Your password has been updated. Sign in with your new password.');
        setAuthMode('login'); setAuthPassword('');
      } else {
        await auth.signInWithPassword(authEmail, authPassword);
        window.location.reload();
        return;
      }
    } catch (e) { setAuthError(e instanceof Error ? e.message : 'Authentication could not be completed.'); }
    finally { setBusy(false); }
  };
  const signOut = async () => {
    await auth.signOut();
    if (process.env.NEXT_PUBLIC_PRIVY_APP_ID) {
      await new Promise<void>((resolve) => {
        const complete = () => {
          window.removeEventListener('sabibudget:privy-logout-complete', complete);
          resolve();
        };
        window.addEventListener('sabibudget:privy-logout-complete', complete, { once: true });
        window.dispatchEvent(new Event('sabibudget:privy-logout'));
      });
    }
    setUser(null);
  };
  const addTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(amount.replace(/,/g, ''));
    if (!name.trim() || !Number.isFinite(value) || value <= 0 || !txDate) return;
    const [y,m,d] = txDate.split('-').map(Number);
    const displayDate = new Date(y,m-1,d).toLocaleDateString();
    if (editingTxId !== null) setItems(prev => prev.map(item => item.id === editingTxId ? { ...item, name: name.trim(), cat, amount: value, type: kind, date: displayDate } : item));
    else setItems(prev => [{ id: Date.now(), name: name.trim(), cat, amount: value, type: kind, date: displayDate, source: 'Manual' }, ...prev]);
    setName(''); setAmount(''); setTxDate(new Date().toISOString().slice(0,10)); setEditingTxId(null); setShowAdd(false);
  };
  const editTransaction = (item: Tx) => {
    const parsed = parseLocalDate(item.date) || new Date();
    setEditingTxId(item.id); setName(item.name); setAmount(formatAmountInput(String(item.amount))); setKind(item.type); setCat(item.cat);
    setTxDate([parsed.getFullYear(),String(parsed.getMonth()+1).padStart(2,'0'),String(parsed.getDate()).padStart(2,'0')].join('-')); setShowAdd(true);
  };
  const removeTransaction = (id: number) => { if (window.confirm('Delete this transaction? This will update your balance and reports.')) setItems(prev => prev.filter(item => item.id !== id)); };
  const exportCsv = () => {
    const rows = [['Name', 'Type', 'Category', 'Amount', 'Currency', 'Date'], ...items.map(x => [x.name, x.type, x.cat, String(x.amount), currency, x.date])];
    const csv = rows.map(row => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'sabibudget-transactions.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  const saveGoal = (e: React.FormEvent) => { e.preventDefault(); const target = parseAmountInput(goalTarget); const saved = parseAmountInput(goalSaved) || 0; if (!goalName.trim() || target <= 0 || saved < 0) return; setGoals(prev => [{ id: Date.now(), name: goalName.trim(), target, saved }, ...prev]); setGoalName(''); setGoalTarget(''); setGoalSaved(''); };
  const contributeGoal = (id: number) => { const raw = window.prompt('Contribution amount'); if (raw === null) return; const amount = Number(raw.replace(/,/g, '')); if (Number.isFinite(amount) && amount > 0) setGoals(prev => prev.map(g => g.id === id ? { ...g, saved: g.saved + amount } : g)); };
  const addBill = (e: React.FormEvent) => { e.preventDefault(); const amount = parseAmountInput(billAmount); if (!billName.trim() || amount <= 0 || !billDue) return; setBills(prev => [{ id: Date.now(), name: billName.trim(), amount, dueDate: billDue, frequency: billFrequency }, ...prev]); setBillName(''); setBillAmount(''); };
  const cleanAiText = (value: string) => value
    .replace(/```[a-z]*\s*/gi, '')
    .replace(/```/g, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1$2')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const completeAiText = (value: string) => {
    const cleaned = cleanAiText(value);
    if (!cleaned) return '';
    const last = cleaned.trim().slice(-1);
    return /[.!?…:]/.test(last) ? cleaned : cleaned.replace(/[,;:\s]+$/, '') + '.';
  };

  const askCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coachQuestion.trim()) return;
    setCoachBusy(true);
    setCoachAnswer('');
    try {
      const result = await api.post('/api/coach', {
        question: coachQuestion.trim(), currency, budget, payday, incomePlan,
        transactions: items.slice(0, 100).map(x => ({ name: x.name, type: x.type, category: x.cat, amount: x.amount, date: x.date })),
        goals, bills
      });
      const answer = result?.data?.answer;
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('The coach returned an empty answer.');
      setCoachAnswer(completeAiText(answer));
    } catch (err) {
      console.error('Coach request failed', err);
      setCoachAnswer('The AI coach is temporarily unavailable. Please try again.');
    } finally {
      setCoachBusy(false);
    }
  };

  const runAnalytics = async () => {
    if (!items.length) {
      setAiText('');
      setAiError('Add or import transactions first. SabiBudget AI only analyses your actual records.');
      return;
    }

    setAiBusy(true);
    setAiError('');
    setAiText('');

    try {
      const result = await api.post('/api/analytics', {
        currency,
        budget,
        payday, incomePlan, categoryBudgets, goals, bills,
        transactions: [...items].sort((a, b) => (parseLocalDate(b.date)?.getTime() || 0) - (parseLocalDate(a.date)?.getTime() || 0)).slice(0, 500).map((item) => ({
          name: item.name,
          type: item.type,
          category: item.cat,
          amount: item.amount,
          date: item.date,
        })),
      });

      const data = result?.data;
      const insight = typeof data === 'string'
        ? data
        : data?.insight ?? data?.data?.insight ?? data?.analysis ?? data?.message;

      if (typeof insight !== 'string' || !insight.trim()) {
        throw new Error('The analytics service returned an empty result.');
      }

      setAiText(completeAiText(insight));
      if (data?.source === 'calculated' || data?.warning) {
        setAiError(data.warning || 'Showing a calculated summary from your saved transactions.');
      }
    } catch (err) {
      console.error('SabiBudget analytics request failed', err);
      const top = spendByCategory
        .slice(0, 3)
        .map((item) => item.name + ': ' + money(item.value, currency))
        .join('; ');
      const fallback = [
        'Your recorded money summary',
        'Transactions analysed: ' + items.length,
        'Recorded income: ' + money(totalIn, currency),
        'Recorded expenses: ' + money(totalOut, currency),
        'Net recorded cash flow: ' + money(totalIn - totalOut, currency),
        'Largest spending categories: ' + (top || 'none recorded'),
        budget > 0
          ? 'Budget used: ' + (totalOut / budget * 100).toFixed(1) + '%'
          : 'Set a monthly spending limit to include a budget review.',
      ];
      setAiText(fallback.join('\n'));
      setAiError('Live AI analysis could not be reached. This calculated summary uses your recorded transactions.');
    } finally {
      setAiBusy(false);
    }
  };
  const parseCsv = async (file: File) => {
    setCsvName(file.name); setBankNotice('');
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) throw new Error('The CSV has no transaction rows.');
      const headers = lines[0].split(',').map(x => x.replace(/^"|"$/g, '').trim().toLowerCase());
      const find = (...keys: string[]) => headers.findIndex(h => keys.includes(h));
      const nameIdx = find('name', 'description', 'merchant', 'narration', 'transaction details', 'payee');
      const amountIdx = find('amount', 'value', 'debit', 'credit');
      const dateIdx = find('date', 'transaction date', 'time');
      const typeIdx = find('type', 'transaction type');
      const catIdx = find('category');
      if (nameIdx < 0 || amountIdx < 0) throw new Error('CSV needs Description/Name and Amount columns.');
      const parseRow = (line: string) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map(v => v.replace(/,$/, '').replace(/^"|"$/g, '').replaceAll('""', '"')) || [];
      const imported: Tx[] = lines.slice(1).map((line, i): Tx => {
        const row = parseRow(line);
        const rawAmount = Number(String(row[amountIdx] || '').replace(/[^0-9.-]/g, ''));
        const rawType = String(row[typeIdx] || '').toLowerCase();
        const type = rawType.includes('credit') || rawType.includes('income') || rawType.includes('deposit') ? 'income' : 'expense';
        const dateRaw = String(row[dateIdx] || '');
        const parsedDate = dateRaw && !Number.isNaN(Date.parse(dateRaw)) ? new Date(dateRaw).toLocaleDateString() : new Date().toLocaleDateString();
        return { id: Date.now() + i, name: String(row[nameIdx] || 'Bank transaction'), cat: String(row[catIdx] || (type === 'income' ? 'Income' : 'Other')), amount: Math.abs(rawAmount), type, date: parsedDate, source: 'Bank CSV' };
      }).filter(x => x.name && x.amount > 0 && Number.isFinite(x.amount));
      if (!imported.length) throw new Error('No valid transaction rows found.');
      setItems(prev => [...imported, ...prev]); setBankNotice(imported.length + ' transactions imported. Review categories and amounts in Activity.'); setTab('Activity');
    } catch (e) { setBankNotice(e instanceof Error ? e.message : 'Could not read this file.'); }
  };

  if (!authReady) return <div className="auth-screen"><Brand/><div className="loader"/></div>;
  if (!user) return <div className="auth-screen-human"><div className="human-onboarding"><div className="human-brand"><Brand/></div><div className="human-hero"><div className="sab-visual" role="img" aria-label="Animated three-dimensional SabiBudget wallet, Naira coins and savings growth chart"><div className="sab-scene"><div className="sab-orbit sab-orbit-one"/><div className="sab-orbit sab-orbit-two"/><div className="sab-wallet"><div className="sab-wallet-back"/><div className="sab-wallet-body"><div className="sab-wallet-seam"/><div className="sab-wallet-emblem">₦</div><div className="sab-wallet-slot"/></div></div><div className="sab-coin sab-coin-a">₦</div><div className="sab-coin sab-coin-b">₦</div><div className="sab-coin sab-coin-c">₦</div><div className="sab-chart-card"><span className="sab-chart-label">SAVINGS GROWTH</span><div className="sab-chart-bars"><i/><i/><i/><i/><i/></div><div className="sab-chart-line"/></div><div className="sab-glow-dot sab-glow-one"/><div className="sab-glow-dot sab-glow-two"/></div></div></div><div className="human-content"><div className="human-eyebrow">PERSONAL FINANCE, MADE CLEAR</div><h1>Take control<br/>of <em>your money.</em></h1><p>Track spending. Set goals. Build better money habits.</p><button className="human-cta" type="button" onClick={() => { setAuthFormOpen(value => !value); setAuthMode("login"); setAuthError(""); setAuthNotice(""); }} disabled={busy}>{authFormOpen ? "Close sign in" : "Get started"} <Icon name="arrow-down"/></button>{process.env.NEXT_PUBLIC_PRIVY_APP_ID && <PrivyGoogleButton />}{authFormOpen && <form className="auth-inline-form" onSubmit={signIn}>{authMode === "register" && <label>Full name<input autoComplete="name" required minLength={2} value={authFullName} onChange={e=>setAuthFullName(e.target.value)} placeholder="Your full name"/></label>}{authMode !== "reset" && <label>Email address<input type="email" autoComplete="email" required value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="you@example.com"/></label>}{authMode !== "forgot" && <label>{authMode === "reset" ? "New password" : "Password"}<input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} required minLength={authMode === "login" ? 1 : 12} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder={authMode === "login" ? "Enter your password" : "At least 12 characters"}/></label>}<button className="human-cta auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : authMode === "register" ? "Create account" : authMode === "forgot" ? "Send reset link" : authMode === "reset" ? "Update password" : "Sign in"}</button>{authMode === "login" && <div className="auth-inline-links"><button type="button" onClick={()=>{setAuthMode("forgot");setAuthError("");setAuthNotice("");}}>Forgot password?</button><button type="button" onClick={()=>{setAuthMode("register");setAuthError("");setAuthNotice("");}}>Create account</button></div>}{authMode !== "login" && <button type="button" className="auth-back-link" onClick={()=>{setAuthMode("login");setAuthError("");setAuthNotice("");}}>Back to sign in</button>}</form>}{authNotice && <p className="auth-notice">{authNotice}</p>}<div className="human-features"><div><Icon name="chart-no-axes-column-increasing"/><span>Track</span></div><div><Icon name="target"/><span>Save</span></div><div><Icon name="zap"/><span>Plan</span></div><div><Icon name="chart-pie"/><span>Grow</span></div></div>{authError && <p className="error">{authError}</p>}<small className="human-legal"><Icon name="lock"/> Private, secure sign-in.</small></div></div></div>;

  return <div className={'shell ' + (tab === 'Home' ? 'home-view' : 'section-view')}>
    <aside className="desktop-rail"><Brand/><div className="rail-items">{(['Home', 'Activity', 'Insights', 'Reports', 'Plan', 'Goals', 'Bills', 'Connect', 'Team', 'Profile', 'Help'] as Tab[]).map(t => <button key={t} className={tab === t ? 'rail-link selected' : 'rail-link'} onClick={() => setTab(t)}><Icon name={t === 'Home' ? 'home' : t === 'Activity' ? 'activity' : t === 'Insights' || t === 'Reports' ? 'chart' : t === 'Plan' ? 'plan' : t === 'Goals' ? 'spark' : t === 'Bills' ? 'bell' : t === 'Connect' ? 'bank' : t === 'Team' ? 'user' : t === 'Help' ? 'help' : 'user'}/>{t === 'Help' ? 'Help & FAQ' : t}</button>)}</div><div className="rail-bottom"><span className="avatar">{(user?.name || user?.email || 'P').slice(0,1).toUpperCase()}</span><div><b>{user?.name || 'SabiBudget user'}</b><small>Personal account</small></div><button onClick={signOut} aria-label="Sign out"><Icon name="dots"/></button></div></aside>
    <main className="content">
      <header className="topbar"><div><div className="eyebrow">{tab === 'Home' ? 'NIGERIA · PERSONAL FINANCE' : tab === 'Help' ? 'SUPPORT CENTRE' : tab === 'Team' ? 'FAMILY & BUSINESS WORKSPACES' : 'SABIBUDGET'}</div><h1>{tab === 'Home' ? 'Good day, ' + ((user?.name || user?.email?.split('@')[0] || 'there').split(' ')[0]) : tab === 'Help' ? 'Help & FAQ' : tab}</h1><p>{tab === 'Home' ? 'Your money, all in one place.' : tab === 'Team' ? 'Shared money management with private personal finances.' : tab === 'Insights' ? 'Patterns, progress and smarter decisions.' : tab === 'Goals' ? 'Build toward what matters.' : tab === 'Bills' ? 'Plan upcoming regular payments.' : tab === 'Connect' ? 'Bring your accounts together.' : tab === 'Help' ? 'Clear answers to help you get more from SabiBudget.' : 'Your personal money space.'}</p></div><div className="top-actions"><span className="cloud-sync-status" title="Your records are saved to your private SabiBudget cloud account">{syncStatus}</span><div className="notification-wrap"><button className="round-btn notification-trigger" aria-label={'Notifications, ' + unreadNotifications.length + ' unread'} aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen(value => !value)}><Icon name="bell"/>{unreadNotifications.length > 0 && <span className="notification-count">{unreadNotifications.length > 9 ? '9+' : unreadNotifications.length}</span>}</button>{notificationsOpen && <><button className="notification-dismiss-layer" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}/><section className="notification-panel"><div className="notification-panel-head"><div><b>Notifications</b><small>{unreadNotifications.length} unread · In-app alerts</small></div><button className="text-button" onClick={markAllNotificationsRead} disabled={!unreadNotifications.length}>Mark all read</button></div>{notificationItems.length ? notificationItems.map(item => <button key={item.id} className={'notification-item ' + item.level + (readNotifications.includes(item.id) ? ' is-read' : '')} onClick={() => { setReadNotifications(prev => prev.includes(item.id) ? prev : [...prev, item.id]); setTab(item.tab); setNotificationsOpen(false); }}><span className="notification-dot"/><span><b>{item.title}</b><small>{item.detail}</small></span>{!readNotifications.includes(item.id) && <i>NEW</i>}</button>) : <div className="notification-empty"><b>You’re all caught up</b><p>Budget warnings and bills due within 7 days will appear here.</p></div>}</section></>}</div><button className="profile-trigger" onClick={() => setTab('Profile')} aria-label="Open profile and current plan"><PlanAvatar plan={currentPlan}/></button></div></header>

      {tab === 'Home' && <>
        <section className="financial-overview"><div className="overview-heading"><div><span className="eyebrow">YOUR FINANCIAL SNAPSHOT</span><h2>Plan with clarity.</h2><p>Estimates use only the transactions and bills you record.</p></div><span className="snapshot-status">Personal overview</span></div><div className="intelligence-grid"><article className="intelligence-card intelligence-primary"><span>SAFE TO SPEND · TODAY</span><strong>{money(safeDaily,currency)}</strong><small>After recorded bills due within 30 days, spread across {daysToPayday} days to payday.</small><div className="estimate-foot">ESTIMATE · NOT A BANK BALANCE</div></article><article className="intelligence-card"><span>SAFE TO SPEND · 7 DAYS</span><strong>{money(safeWeekly,currency)}</strong><small>Daily allowance multiplied by {Math.min(7,daysToPayday)} days until payday.</small></article><article className="intelligence-card"><span>MONTHLY BUDGET REMAINING</span><strong>{money(remainingBudget,currency)}</strong><small>{money(currentMonthExpenses,currency)} recorded against {money(budget,currency)} planned.</small></article><article className="intelligence-card"><span>DAILY BILL RESERVE</span><strong>{money(dailyBillReserve,currency)}</strong><small>Amount of your upcoming bill total spread across the days to payday.</small></article></div></section><section className="payday-card payday-planner"><div className="payday-title"><span>PAYDAY PLANNER</span><b>{daysToPayday} days until your next payday</b><small>Estimated payday · {nextPayday.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})}</small></div><div className="payday-fields"><label>Usual payday<input type="number" min="1" max="31" value={payday} onChange={e => setPayday(e.target.value)}/><small>Day of each month</small></label><label>Expected income<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input type="text" inputMode="decimal" value={incomePlan ? incomePlan.toLocaleString('en-US') : ''} onChange={e => setIncomePlan(parseAmountInput(e.target.value) || 0)} placeholder="e.g. 250,000"/></div><small>Manually entered estimate</small></label></div><div className="reserve-panel"><div><span>DAILY RESERVE TO COVER UPCOMING BILLS</span><strong>{money(dailyReserveNeeded,currency)}</strong><small>{money(billReserve,currency)} in listed bills less your current positive balance, divided by {daysToPayday} days.</small></div><div className="reserve-breakdown"><span>Upcoming bill reserve</span><b>{money(billReserve,currency)}</b><span>Recorded balance</span><b>{money(balance,currency)}</b></div></div></section>
        <section className="hero-balance">
          <div className="hero-top"><span><i className="live-dot"/> TOTAL BALANCE</span><button className="period" onClick={() => setPeriod(period === 'November' ? 'October' : 'November')}>{period}⌄</button></div>
          <div className="balance-line"><strong>{money(balance, currency)}</strong><span className="balance-chip"><Icon name="arrow"/> {items.length ? 'Live from your entries' : 'Start at zero'}</span></div>
          <div className="balance-chart" aria-label="Weekly expense activity chart">{series.map((s) => <div className="chart-col" key={s.day} title={s.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) + ': ' + money(s.value, currency)}><span style={{ height: s.value > 0 ? Math.max(8, s.value / peak * 100) + '%' : '2px', opacity: s.value > 0 ? 1 : 0.24 }}/><small>{chartMode === 'Week' ? s.date.toLocaleDateString(undefined, { weekday: 'short' }) : (s.day === 1 || s.day % 5 === 0 || s.day === series[series.length - 1]?.day ? s.day : '')}</small></div>)}</div>
          <div className="balance-actions"><button className="lime-btn" onClick={() => { setKind('expense'); setShowAdd(true); }}><Icon name="arrow"/> Add expense</button><button className="light-btn" onClick={() => { setKind('income'); setShowAdd(true); }}><Icon name="plus"/> Add income</button></div>
        </section>
        <section className="metric-grid"><article className="metric-card"><div><span>Income</span><i className="metric-icon green"><Icon name="arrow"/></i></div><strong>{money(totalIn, currency)}</strong><small>Recorded income</small></article><article className="metric-card"><div><span>Expenses</span><i className="metric-icon lime"><Icon name="swap"/></i></div><strong>{money(totalOut, currency)}</strong><small>Recorded spending</small></article></section>
        <section className="section-head"><div><h2>Spending activity</h2><p>Your recent expense pattern</p></div><div className="toggle">{['Week', 'Month'].map(v => <button key={v} className={chartMode === v ? 'on' : ''} onClick={() => setChartMode(v)}>{v}</button>)}</div></section>
        <section className="activity-card"><div className="activity-summary"><div><small>SPENT THIS MONTH</small><strong>{money(currentMonthExpenses, currency)}</strong></div><div className="budget-pill">{Math.round(ratio)}% of budget</div></div><div className="progress"><span style={{ width: ratio + '%' }}/></div><div className="activity-chart">{series.map((s) => <div className="activity-bar" key={s.day} title={s.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) + ': ' + money(s.value, currency)}><span style={{ height: s.value > 0 ? Math.max(8, s.value / peak * 100) + '%' : '2px', opacity: s.value > 0 ? 1 : 0.24 }}/><small>{chartMode === 'Week' ? s.date.toLocaleDateString(undefined, { weekday: 'short' }) : (s.day === 1 || s.day % 5 === 0 || s.day === series[series.length - 1]?.day ? s.day : '')}</small></div>)}</div></section>
        <section className="section-head"><div><h2>Recent activity</h2><p>Your latest transactions</p></div><button className="text-button" onClick={() => setTab('Activity')}>View all <Icon name="arrow"/></button></section>
        <section className="transaction-list">{recent.length ? recent.map(x => <div className="transaction-row" key={x.id}><div className="merchant-icon">{(x.name || '?').slice(0,1).toUpperCase()}</div><div className="transaction-name"><b>{x.name}</b><small>{x.cat} · {dateLabel(x.date)}</small></div><strong className={x.type === 'income' ? 'positive' : ''}>{x.type === 'income' ? '+' : '−'}{money(x.amount, currency)}</strong></div>) : <div className="empty"><div className="empty-icon"><Icon name="wallet"/></div><b>No transactions yet</b><p>Add your first entry or import a bank statement to see your money activity here.</p><button className="lime-btn" onClick={() => setShowAdd(true)}>Add first transaction</button></div>}</section>
      </>}

      {tab === 'Activity' && <section className="panel-page"><div className="section-head"><div><h2>All transactions</h2><p>Review every income and expense</p></div><button className="lime-btn compact" onClick={exportCsv}>Export CSV</button></div><input className="search" placeholder="Search merchant, category or source" value={search} onChange={e => setSearch(e.target.value)}/><div className="transaction-filters"><label className="filter-field"><span>Type</span><select value={txTypeFilter} onChange={e=>setTxTypeFilter(e.target.value)}><option value="all">All types</option><option value="income">Income</option><option value="expense">Expenses</option></select></label><label className="filter-field"><span>Category</span><select value={txCategoryFilter} onChange={e=>setTxCategoryFilter(e.target.value)}><option value="all">All categories</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select></label><label className="filter-field"><span>From</span><input type="date" value={txDateFrom} onChange={e=>setTxDateFrom(e.target.value)}/></label><label className="filter-field"><span>To</span><input type="date" value={txDateTo} onChange={e=>setTxDateTo(e.target.value)}/></label><button type="button" className="text-button filter-clear" onClick={()=>{setSearch('');setTxTypeFilter('all');setTxCategoryFilter('all');setTxDateFrom('');setTxDateTo('');}}>Clear filters</button></div><div className="transaction-list">{filtered.length ? filtered.map(x => <div className="transaction-row" key={x.id}><div className="merchant-icon">{x.name.slice(0,1).toUpperCase()}</div><div className="transaction-name"><b>{x.name}</b><small>{x.cat} · {dateLabel(x.date)} · {x.source || 'Manual'}</small></div><strong className={x.type === 'income' ? 'positive' : ''}>{x.type === 'income' ? '+' : '−'}{money(x.amount, currency)}</strong><button type="button" className="text-button" onClick={() => editTransaction(x)}>Edit</button><button type="button" className="delete-btn" onClick={() => removeTransaction(x.id)}>×</button></div>) : <div className="empty"><b>No matching transactions</b><p>Try a different search or add a transaction.</p></div>}</div></section>}

      {tab === 'Reports' && <section className="panel-page reports-page">
        <div className="ai-banner"><div className="ai-mark"><Icon name="chart"/></div><div><span>YOUR MONEY, BY THE MONTH</span><h2>Monthly financial report</h2><p>Review recorded income, spending and savings progress. Figures use your saved entries.</p></div></div>
        <div className="report-toolbar"><label>Report month<input type="month" value={reportMonth} onChange={e => setReportMonth(e.target.value)}/></label><button className="lime-btn compact" onClick={exportMonthlyReport}>Export report CSV</button></div>
        <div className="report-summary-grid">
          <article><span>INCOME</span><strong>{money(reportIncome, currency)}</strong><small>{reportTransactions.filter(item => item.type === 'income').length} recorded entries</small></article>
          <article><span>EXPENSES</span><strong>{money(reportExpenses, currency)}</strong><small>{reportTransactions.filter(item => item.type === 'expense').length} recorded entries</small></article>
          <article><span>NET CASH FLOW</span><strong className={reportNet >= 0 ? 'report-positive' : 'report-negative'}>{reportNet < 0 ? '−' : ''}{money(Math.abs(reportNet), currency)}</strong><small>Income minus expenses</small></article>
        </div>
        <section className="report-card"><div className="section-head"><div><h2>Compared with previous month</h2><p>{reportMonthLabel} vs {previousReportLabel}</p></div></div>
          <div className="report-comparison">
            <div><span>Income</span><b>{money(reportIncome, currency)}</b><small>{percentChange(reportIncome, previousReportIncome) === null ? 'No previous-month baseline' : (percentChange(reportIncome, previousReportIncome)! >= 0 ? '+' : '') + percentChange(reportIncome, previousReportIncome)!.toFixed(1) + '%'} vs {money(previousReportIncome, currency)}</small></div>
            <div><span>Expenses</span><b>{money(reportExpenses, currency)}</b><small>{percentChange(reportExpenses, previousReportExpenses) === null ? 'No previous-month baseline' : (percentChange(reportExpenses, previousReportExpenses)! >= 0 ? '+' : '') + percentChange(reportExpenses, previousReportExpenses)!.toFixed(1) + '%'} vs {money(previousReportExpenses, currency)}</small></div>
          </div>
          <div className="report-bars">
            <div><span>{reportMonthLabel} income</span><div className="report-track"><i style={{width:Math.max(reportIncome,previousReportIncome)>0 ? reportIncome/Math.max(reportIncome,previousReportIncome)*100+'%' : '0%'}}/></div><b>{money(reportIncome,currency)}</b></div>
            <div><span>{previousReportLabel} income</span><div className="report-track"><i className="previous" style={{width:Math.max(reportIncome,previousReportIncome)>0 ? previousReportIncome/Math.max(reportIncome,previousReportIncome)*100+'%' : '0%'}}/></div><b>{money(previousReportIncome,currency)}</b></div>
            <div><span>{reportMonthLabel} expenses</span><div className="report-track"><i className="expense" style={{width:Math.max(reportExpenses,previousReportExpenses)>0 ? reportExpenses/Math.max(reportExpenses,previousReportExpenses)*100+'%' : '0%'}}/></div><b>{money(reportExpenses,currency)}</b></div>
            <div><span>{previousReportLabel} expenses</span><div className="report-track"><i className="previous" style={{width:Math.max(reportExpenses,previousReportExpenses)>0 ? previousReportExpenses/Math.max(reportExpenses,previousReportExpenses)*100+'%' : '0%'}}/></div><b>{money(previousReportExpenses,currency)}</b></div>
          </div>
        </section>
        <section className="report-card"><div className="section-head"><div><h2>Spending by category</h2><p>Expenses recorded in {reportMonthLabel}</p></div></div>
          {reportCategories.length ? <div className="report-category-list">{reportCategories.map(category => <div className="report-category" key={category.name}><div><b>{category.name}</b><strong>{money(category.total,currency)}</strong></div><div className="report-track"><i style={{width:category.total/reportCategoryMax*100+'%'}}/></div></div>)}</div> : <div className="empty"><b>No expenses for this month</b><p>Recorded expenses will appear here when available.</p></div>}
        </section>
        <section className="report-card"><div className="section-head"><div><h2>Savings goal performance</h2><p>Overall progress across your saved goals</p></div></div>
          <div className="report-savings-total"><strong>{money(reportGoalSaved,currency)}</strong><span>saved of {money(reportGoalTarget,currency)} target</span><b>{reportGoalTarget > 0 ? Math.round(reportGoalSaved/reportGoalTarget*100) : 0}%</b></div>
          <div className="report-track report-savings-track"><i style={{width:reportGoalTarget>0?Math.min(100,reportGoalSaved/reportGoalTarget*100)+'%':'0%'}}/></div>
          {goals.length ? goals.map(goal => <div className="report-goal-row" key={goal.id}><span>{goal.name}</span><b>{money(goal.saved,currency)} / {money(goal.target,currency)}</b></div>) : <p className="report-muted">Create a savings goal to start tracking progress.</p>}
        </section>
        <p className="report-disclaimer">Reports include only transactions you have recorded. They do not represent live bank balances or unrecorded activity.</p>
      </section>}

      {tab === 'Insights' && <section className="panel-page"><div className="coach-card"><div><span>SABIBUDGET FINANCIAL COACH</span><h2>Ask about your money</h2><p>Answers use your recorded transactions, budget, savings goals and bills.</p></div><form onSubmit={askCoach}><textarea rows={3} required value={coachQuestion} onChange={e => setCoachQuestion(e.target.value)} placeholder="Can I afford a ₦40,000 purchase this week?"/><button className="lime-btn" disabled={coachBusy}>{coachBusy ? 'Thinking…' : 'Ask SabiBudget AI'}</button></form>{coachAnswer && <div className="coach-answer">{coachAnswer}</div>}</div><div className="ai-banner"><div className="ai-mark"><Icon name="spark"/></div><div><span>SABIBUDGET AI</span><h2>Your money, understood.</h2><p>Deeper analysis of spending trends, repeat payments, budgets, bills and savings goals.</p></div></div><div className="section-head"><div><h2>Spending breakdown</h2><p>Categories ranked by recorded expenses</p></div></div><div className="category-card">{spendByCategory.length ? spendByCategory.map(x => <div className="category-row" key={x.name}><div><b>{x.name}</b><small>{money(x.value, currency)}</small></div><div className="category-track"><span style={{ width: x.value / maxCategory * 100 + '%' }}/></div></div>) : <div className="empty"><b>Nothing to analyse yet</b><p>Add or import transactions to build your spending picture.</p></div>}</div><div className="section-head"><div><h2>AI money review</h2><p>Explore trends, spending habits, unusual entries and practical next steps</p></div><button className="lime-btn compact" onClick={runAnalytics} disabled={aiBusy}><Icon name="spark"/>{aiBusy ? 'Thinking deeply…' : 'Run deep analysis'}</button></div><div className="insight-card">
          {aiText ? <div className="ai-result">{aiText.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => {
            const match = paragraph.match(/^([^:\n]{3,48}:)\s*([\s\S]*)$/);
            return <p className={match ? 'ai-result-section' : ''} key={index}>{match ? <><b>{match[1]}</b>{' '}{match[2]}</> : paragraph}</p>;
          })}</div> : (
            <>
              <div className="insight-placeholder"><Icon name="spark"/></div>
              <b>Your personal money insights</b>
              <p>Run a deeper review of up to 500 recent records, including month-by-month movement, category concentration, repeat merchants, large expenses, bills and savings goals.</p>
            </>
          )}
          {aiError && <p className="error">{aiError}</p>}
          {aiText && (
            <button className="text-button ai-retry" onClick={runAnalytics} disabled={aiBusy}>
              <Icon name="spark"/> {aiBusy ? 'Thinking deeply…' : 'Refresh deep analysis'}
            </button>
          )}
        </div></section>}

      {tab === 'Plan' && <section className="panel-page"><div className="plan-intro"><span className="eyebrow">PERSONAL CASH-FLOW PLAN</span><h2>Know what you can spend.</h2><p>Daily and weekly allowances are estimates based on your recorded balance and upcoming bills. They are not live bank balances.</p></div><div className="intelligence-grid plan-metrics"><article className="intelligence-card intelligence-primary"><span>SAFE TO SPEND · TODAY</span><strong>{money(safeDaily,currency)}</strong><small>After recorded bills due within 30 days, spread across {daysToPayday} days to payday.</small><div className="estimate-foot">ESTIMATE · NOT A BANK BALANCE</div></article><article className="intelligence-card"><span>SAFE TO SPEND · NEXT 7 DAYS</span><strong>{money(safeWeekly,currency)}</strong><small>Daily allowance multiplied by {Math.min(7,daysToPayday)} days until payday.</small></article><article className="intelligence-card"><span>MONTHLY BUDGET REMAINING</span><strong>{money(remainingBudget,currency)}</strong><small>{money(currentMonthExpenses,currency)} recorded against {money(budget,currency)} planned.</small></article><article className="intelligence-card"><span>UPCOMING BILL RESERVE</span><strong>{money(billReserve,currency)}</strong><small>Total of bills you entered that are due within 30 days.</small></article></div><section className="payday-card payday-planner"><div className="payday-title"><span>PAYDAY PLANNER</span><b>{daysToPayday} days until your next payday</b><small>Estimated payday · {nextPayday.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})}</small></div><div className="payday-fields"><label>Usual payday<input type="number" min="1" max="31" value={payday} onChange={e => setPayday(e.target.value)}/><small>Day of each month</small></label><label>Expected income<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input type="text" inputMode="decimal" value={incomePlan ? incomePlan.toLocaleString('en-US') : ''} onChange={e => setIncomePlan(parseAmountInput(e.target.value) || 0)} placeholder="e.g. 250,000"/></div><small>Manually entered estimate</small></label></div><div className="reserve-panel"><div><span>DAILY RESERVE TO COVER UPCOMING BILLS</span><strong>{money(dailyReserveNeeded,currency)}</strong><small>{money(billReserve,currency)} in listed bills less your current positive balance, divided by {daysToPayday} days.</small></div><div className="reserve-breakdown"><span>Upcoming bill reserve</span><b>{money(billReserve,currency)}</b><span>Recorded balance</span><b>{money(balance,currency)}</b></div></div><button className="text-button plan-bills-link" onClick={() => setTab('Bills')}>Review upcoming bills <Icon name="arrow"/></button><div className="section-head"><div><h2>Category spending limits</h2><p>Set a monthly cap for each spending category.</p></div></div><form className="goal-form" onSubmit={saveCategoryBudget}><label>Category<select value={budgetCategory} onChange={e=>setBudgetCategory(e.target.value)}>{categories.filter(c=>c!=='Income').map(c=><option key={c}>{c}</option>)}</select></label><label>Monthly limit (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input required type="text" inputMode="decimal" value={budgetLimit} onChange={e=>setBudgetLimit(formatAmountInput(e.target.value))} placeholder="e.g. 50,000"/></div></label><button className="lime-btn full">Save category limit</button></form><div className="category-card">{categories.filter(c=>c!=='Income' && (categoryBudgets[c] || spendByCategory.some(x=>x.name===c))).map(c=>{const spent=spendByCategory.find(x=>x.name===c)?.value || 0; const limit=Number(categoryBudgets[c]||0); const pct=limit>0?spent/limit*100:0; return <div className="category-row" key={c}><div><b>{c}</b><small>{money(spent,currency)} spent{limit>0?' of '+money(limit,currency): ' · no limit set'}</small></div><div className="category-track"><span style={{width:Math.min(100,pct)+'%'}}/></div><div className="category-budget-actions">{limit>0 && <strong className={pct>=100?'budget-over':pct>=80?'budget-warning':''}>{Math.round(pct)}%</strong>}{limit>0 && <button type="button" className="delete-btn" onClick={()=>removeCategoryBudget(c)} aria-label={'Remove '+c+' limit'}>×</button>}{limit>0 && pct>=80 && <small className={pct>=100?'error':'success'}>{pct>=100?'Limit exceeded':'Near your limit'}</small>}</div></div>})}{!categories.some(c=>c!=='Income' && (categoryBudgets[c] || spendByCategory.some(x=>x.name===c))) && <div className="empty"><b>No category limits yet</b><p>Set a monthly limit above to start monitoring individual categories.</p></div>}</div></section></section>

      }{tab === 'Goals' && <section className="panel-page"><div className="ai-banner"><div className="ai-mark"><Icon name="spark"/></div><div><span>SAVINGS GOALS</span><h2>Give your money a purpose.</h2><p>Set targets and track your contributions.</p></div></div><form className="goal-form" onSubmit={saveGoal}><label>Goal name<input required value={goalName} onChange={e => setGoalName(e.target.value)} placeholder="Emergency fund"/></label><label>Target amount (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input required type="text" inputMode="decimal" value={goalTarget} onChange={e => setGoalTarget(formatAmountInput(e.target.value))} placeholder="e.g. 250,000"/></div></label><label>Already saved (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input type="text" inputMode="decimal" value={goalSaved} onChange={e => setGoalSaved(formatAmountInput(e.target.value))} placeholder="e.g. 25,000"/></div></label><button className="lime-btn full">Create savings goal</button></form><div className="goal-list">{goals.length ? goals.map(g => <article className="goal-item" key={g.id}><div><b>{g.name}</b><strong>{money(g.saved,currency)} <small>of {money(g.target,currency)}</small></strong></div><div className="progress"><span style={{width:Math.min(100,g.saved/g.target*100)+'%'}}/></div><div className="goal-foot"><small>{Math.round(Math.min(100,g.saved/g.target*100))}% complete</small><button className="text-button" onClick={() => contributeGoal(g.id)}>+ Add savings</button><button className="delete-btn" onClick={() => setGoals(prev => prev.filter(x => x.id !== g.id))}>×</button></div></article>) : <div className="empty"><b>No goals yet</b><p>Create your first savings target above.</p></div>}</div></section>}

      {tab === 'Bills' && <section className="panel-page"><div className="ai-banner"><div className="ai-mark"><Icon name="bell"/></div><div><span>RECURRING BILLS</span><h2>Stay ahead of due dates.</h2><p>Enter recurring expenses and see the next 30 days.</p></div></div><div className="bill-summary-grid"><article><span>UPCOMING BILL TOTAL</span><strong>{money(billReserve,currency)}</strong><small>Listed bills due within 30 days.</small></article><article><span>DAILY BILL RESERVE</span><strong>{money(dailyBillReserve,currency)}</strong><small>Upcoming bill total divided by days to payday.</small></article></div><form className="goal-form" onSubmit={addBill}><label>Bill or subscription<input required value={billName} onChange={e => setBillName(e.target.value)} placeholder="Internet subscription"/></label><label>Amount (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input required type="text" inputMode="decimal" value={billAmount} onChange={e => setBillAmount(formatAmountInput(e.target.value))} placeholder="e.g. 25,000"/></div></label><label>Next due date<input required type="date" value={billDue} onChange={e => setBillDue(e.target.value)}/></label><label>Frequency<select value={billFrequency} onChange={e => setBillFrequency(e.target.value as Bill['frequency'])}><option>Weekly</option><option>Monthly</option><option>Yearly</option></select></label><button className="lime-btn full">Add recurring bill</button></form><div className="section-head"><div><h2>Next 30 days</h2><p>Upcoming bills entered by you</p></div><span className="budget-pill">{money(billReserve,currency)} planned</span></div><div className="goal-list">{upcomingBills.length ? upcomingBills.map(b => <article className="bill-item" key={b.id}><div><b>{b.name}</b><small>{b.frequency} · Due {new Date(b.dueDate+'T00:00:00').toLocaleDateString()}</small></div><strong>{money(b.amount,currency)}</strong><button className="delete-btn" onClick={() => setBills(prev => prev.filter(x => x.id !== b.id))}>×</button></article>) : <div className="empty"><b>No upcoming bills</b><p>Add your rent, subscriptions or other regular payments.</p></div>}</div></section>}

      {tab === 'Connect' && <section className="panel-page"><div className="ai-banner bank-banner"><div className="ai-mark"><Icon name="bank"/></div><div><span>BANK CONNECTIONS</span><h2>Your accounts, in sync.</h2><p>Import statements today. Connect a supported bank-data provider when configured.</p></div></div><div className="connect-card"><div className="connect-head"><div className="merchant-icon"><Icon name="bank"/></div><div><b>Connect a bank account</b><small>Requires an authorised open-banking provider</small></div><span className="status">Not connected</span></div><p className="connect-explain">SabiBudget cannot read activity inside another bank app directly. A secure provider integration is required. You will be redirected to your bank to approve access; your login details should never be entered here.</p><button className="light-btn wide" onClick={() => setBankNotice('Live bank connection is not configured yet. You can import a bank CSV statement below, or enable a supported provider integration in a future release.')}>Explore bank connection</button></div><div className="connect-card"><div><b>Import bank statement</b><small>Upload a CSV exported from your bank app or online banking.</small></div><label className="upload-zone"><Icon name="plus"/><b>{csvName || 'Choose CSV statement'}</b><small>Transactions are preview-imported into this browser after parsing.</small><input type="file" accept=".csv,text/csv" onChange={e => e.target.files?.[0] && parseCsv(e.target.files[0])}/></label>{bankNotice && <p className={bankNotice.includes('imported') ? 'success' : 'error'}>{bankNotice}</p>}</div><div className="privacy-note"><Icon name="wallet"/><p><b>Your data stays yours.</b><br/>Review imported transactions after upload. SabiBudget never asks for your bank password or PIN.</p></div></section>}

      {tab === 'Help' && <section className="panel-page help-centre"><div className="help-welcome"><span className="eyebrow">SABIBUDGET SUPPORT</span><h2>How can we help you manage your money?</h2><p>Explore the guide below to understand every section, what it does and how your information is used.</p><label className="help-search"><Icon name="help"/><input type="search" placeholder="Search questions or topics…" value={faqSearch} onChange={e => setFaqSearch(e.target.value)}/>{faqSearch && <button type="button" onClick={() => setFaqSearch('')} aria-label="Clear search">×</button>}</label></div><div className="help-category-list">{faqGroups.map(group => { const matches = group.items.filter(item => (group.title + ' ' + item.q + ' ' + item.a).toLowerCase().includes(faqSearch.toLowerCase())); return matches.length ? <section className="help-category" key={group.title}><div className="help-category-title"><span className="help-category-icon"><Icon name={group.icon}/></span><div><h2>{group.title}</h2><small>{matches.length} {matches.length === 1 ? 'answer' : 'answers'}</small></div></div><div className="help-questions">{matches.map(item => <article className="help-question" key={item.q}><button type="button" aria-expanded={openFaq === item.q} onClick={() => setOpenFaq(openFaq === item.q ? '' : item.q)}><span>{item.q}</span><b>{openFaq === item.q ? '−' : '+'}</b></button>{openFaq === item.q && <p>{item.a}</p>}</article>)}</div></section> : null; })}{!faqGroups.some(group => group.items.some(item => (group.title + ' ' + item.q + ' ' + item.a).toLowerCase().includes(faqSearch.toLowerCase()))) && <div className="empty"><b>No matching answers</b><p>Try another search term, such as transactions, currency, bills or bank connection.</p><button className="light-btn" onClick={() => setFaqSearch('')}>Clear search</button></div>}</div><div className="help-support-note"><div><b>Still need help?</b><p>Use the questions above to learn how SabiBudget works. For account access issues, use the sign-in provider associated with your account.</p></div><span><Icon name="spark"/></span></div></section>}

      {tab === 'Team' && <section className="panel-page team-page">
        <div className="ai-banner"><div className="ai-mark"><Icon name="user"/></div><div><span>SABIBUDGET TEAM</span><h2>Manage money together.</h2><p>Create a private family or business workspace. Personal transactions stay separate from shared workspace records.</p></div></div>
        <div className="team-pricing-grid">
          <article><small>TEAM WORKSPACE</small><b>{' '}₦4,999 <span>/ month</span></b><p>Up to 10 seats, including the owner.</p></article>
          <article><small>ANNUAL OPTION</small><b>{' '}₦49,990 <span>/ year</span></b><p>Subscription billing is not enabled yet.</p></article>
        </div>
        {!activeWorkspace && <><form className="goal-form" onSubmit={createWorkspace}><label>Workspace name<input required minLength={2} value={teamName} onChange={e=>setTeamName(e.target.value)} placeholder="e.g. Ade Family or Bright Stores"/></label><label>Workspace type<select value={teamKind} onChange={e=>setTeamKind(e.target.value as 'family'|'business')}><option value="family">Family</option><option value="business">Business</option></select></label><button className="lime-btn full" disabled={teamBusy}>Create workspace</button></form><form className="goal-form" onSubmit={joinWorkspace}><label>Join with invitation code<input value={teamInviteCode} onChange={e=>setTeamInviteCode(e.target.value.toUpperCase())} placeholder="Paste invitation code"/></label><button className="light-btn full" disabled={teamBusy || !teamInviteCode}>Join workspace</button></form></>}
        {activeWorkspace && <><div className="connect-card team-workspace-head"><div><span className="eyebrow">{activeWorkspace.kind === 'business' ? 'BUSINESS WORKSPACE' : 'FAMILY WORKSPACE'}</span><h2>{activeWorkspace.name}</h2><p>{activeWorkspace.members?.length || 1} of 10 seats used · Your role: {activeWorkspace.role}</p></div><button className="light-btn" onClick={()=>{setActiveWorkspace(null);setTeamGeneratedCode('');}}>Switch / create</button></div>
        <div className="team-dashboard-grid">
          <article><span>TEAM MEMBERS</span><strong>{activeWorkspace.members?.length || 1}<small> / 10 seats</small></strong><p>{Math.max(0,10-(activeWorkspace.members?.length || 1))} seats available</p></article>
          <article><span>PENDING APPROVALS</span><strong>{teamExpenses.filter((x:any)=>x.status==='pending').length}</strong><p>Awaiting accountant review</p></article>
          <article><span>APPROVED EXPENSES</span><strong>{money(teamExpenses.filter((x:any)=>x.status==='approved').reduce((sum:number,x:any)=>sum+Number(x.amount||0),0),'NGN')}</strong><p>{teamExpenses.filter((x:any)=>x.status==='approved').length} approved records</p></article>
          <article><span>SUBMITTED EXPENSES</span><strong>{money(teamExpenses.reduce((sum:number,x:any)=>sum+Number(x.amount||0),0),'NGN')}</strong><p>{teamExpenses.length} shared records total</p></article>
        </div>
        <div className="connect-card team-budget-card"><div><b>Shared monthly budgets</b><p className="connect-explain">Set spending limits for workspace categories. Only approved expenses count toward actual spending.</p></div>
          {['owner','admin','accountant'].includes(activeWorkspace.role) && <form className="team-budget-form" onSubmit={saveTeamBudget}><label>Category<select value={teamBudgetCategory} onChange={e=>setTeamBudgetCategory(e.target.value)}>{['Food','Transport','Shopping','Bills','Health','Housing','Operations','Other'].map(c=><option key={c}>{c}</option>)}</select></label><label>Monthly limit (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input required type="text" inputMode="decimal" value={teamBudgetAmount} onChange={e=>setTeamBudgetAmount(formatAmountInput(e.target.value))} placeholder="e.g. 150,000"/></div></label><label>Budget month<input required type="month" value={teamBudgetMonth} onChange={e=>setTeamBudgetMonth(e.target.value)}/></label><button className="lime-btn full" disabled={teamBusy}>Save shared budget</button></form>}
          <div className="team-budget-list">{(activeWorkspace.budgets || []).filter((b:any)=>b.month===teamBudgetMonth).map((b:any)=>{const actual=teamExpenses.filter((x:any)=>x.status==='approved' && x.category===b.category && String(x.createdAt||'').slice(0,7)===b.month).reduce((sum:number,x:any)=>sum+Number(x.amount||0),0);const pct=b.amount>0?Math.min(100,actual/b.amount*100):0;return <article key={b.id}><div><b>{b.category}</b><strong>{money(actual,'NGN')} <small>of {money(b.amount,'NGN')}</small></strong></div><div className="progress"><span style={{width:pct+'%'}}/></div><div className="team-budget-foot"><small>{Math.round(pct)}% used · {money(Math.max(0,b.amount-actual),'NGN')} remaining</small>{['owner','admin','accountant'].includes(activeWorkspace.role) && <button className="delete-btn" onClick={()=>removeTeamBudget(b.id)} disabled={teamBusy}>×</button>}</div></article>})}{!(activeWorkspace.budgets || []).some((b:any)=>b.month===teamBudgetMonth) && <div className="empty"><b>No shared budgets for this month</b><p>Create a category limit above to start tracking team spending.</p></div>}</div>
        </div>
        <div className="connect-card team-report-card"><div className="section-head"><div><b>Team financial report</b><p>Approved expenses compared with monthly category budgets.</p></div><button className="light-btn" onClick={()=>{const rows=[['Category','Budget month','Budget (NGN)','Approved spend (NGN)','Remaining (NGN)'],...(activeWorkspace.budgets||[]).filter((b:any)=>b.month===teamBudgetMonth).map((b:any)=>{const actual=teamExpenses.filter((x:any)=>x.status==='approved'&&x.category===b.category&&String(x.createdAt||'').slice(0,7)===b.month).reduce((sum:number,x:any)=>sum+Number(x.amount||0),0);return [b.category,b.month,b.amount,actual,Math.max(0,b.amount-actual)];})];const csv=rows.map(row=>row.map((v: unknown)=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download='sabibudget-team-report-'+teamBudgetMonth+'.csv';link.click();URL.revokeObjectURL(url);}}>Export CSV</button></div><p className="connect-explain">The report includes only approved workspace expenses. Pending and rejected claims are excluded. Select a month above to change the report period.</p></div>
        <div className="connect-card team-permissions-card"><b>Workspace access</b><div className="team-permission-list"><p><strong>Owner</strong><span>Billing, workspace settings and all shared records.</span></p><p><strong>Admin</strong><span>Member coordination and workspace operations.</span></p><p><strong>Accountant</strong><span>Financial records, reports and expense approvals.</span></p><p><strong>Manager</strong><span>Operational oversight and expense submissions; cannot approve.</span></p><p><strong>Member</strong><span>Submit expenses and view permitted shared information.</span></p></div></div>
        <div className="connect-card"><b>Members & permissions</b><p className="connect-explain">Owner controls the workspace. Accountants can review expenses. Managers and members can submit expenses. Personal transactions are never copied into this workspace.</p><div className="team-members">{(activeWorkspace.members || []).map((m:any)=><div key={m.userId}><span className="merchant-icon">{m.role==='owner'?'O':m.role==='accountant'?'A':m.role==='manager'?'M':m.role==='admin'?'A':'M'}</span><div className="team-member-info"><b>{m.role==='owner'?'Workspace owner':'Workspace member'}</b><small>{m.role} · ID {String(m.userId).slice(0,8)}…</small></div>{activeWorkspace.role==='owner' && m.role!=='owner' && <div className="team-member-actions"><select aria-label="Change member role" value={m.role} onChange={e=>changeTeamRole(m.userId,e.target.value)} disabled={teamBusy}><option value="member">Member</option><option value="manager">Manager</option><option value="accountant">Accountant</option><option value="admin">Admin</option></select><button className="delete-btn" aria-label="Remove member" onClick={()=>removeTeamMember(m.userId)} disabled={teamBusy}>×</button></div>}</div>)}</div>{activeWorkspace.role === 'owner' && <div className="team-invite-row"><select value={teamInviteRole} onChange={e=>setTeamInviteRole(e.target.value)}><option value="member">Member</option><option value="manager">Manager</option><option value="accountant">Accountant</option><option value="admin">Admin</option></select><button className="lime-btn" onClick={createTeamInvite} disabled={teamBusy}>Create invitation</button></div>}{teamGeneratedCode && <div className="team-code"><span>Invitation code</span><b>{teamGeneratedCode}</b><button className="light-btn" onClick={()=>navigator.clipboard?.writeText(teamGeneratedCode)}>Copy code</button></div>}</div>
        <form className="goal-form" onSubmit={submitTeamExpense}><label>Expense description<input required value={teamExpenseName} onChange={e=>setTeamExpenseName(e.target.value)} placeholder="e.g. Office internet"/></label><label>Amount (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input required type="text" inputMode="decimal" value={teamExpenseAmount} onChange={e=>setTeamExpenseAmount(formatAmountInput(e.target.value))} placeholder="e.g. 25,000"/></div></label><label>Category<select value={teamExpenseCategory} onChange={e=>setTeamExpenseCategory(e.target.value)}>{['Food','Transport','Shopping','Bills','Health','Housing','Operations','Other'].map(c=><option key={c}>{c}</option>)}</select></label><button className="lime-btn full" disabled={teamBusy}>Submit shared expense</button></form>
        <div className="section-head"><div><h2>Shared expenses</h2><p>Pending items require Accountant review.</p></div></div><div className="goal-list">{teamExpenses.length ? teamExpenses.map((x:any)=><article className="bill-item" key={x.id}><div><b>{x.description}</b><small>{new Date(x.createdAt).toLocaleDateString()} · {x.status}</small></div><strong>{money(x.amount,'NGN')}</strong>{x.status === 'pending' && activeWorkspace.role === 'accountant' && <><button className="light-btn" onClick={()=>decideTeamExpense(x.id,'approved')} disabled={teamBusy}>Approve</button><button className="delete-btn" onClick={()=>decideTeamExpense(x.id,'rejected')} disabled={teamBusy}>×</button></>}</article>) : <div className="empty"><b>No shared expenses yet</b><p>Submit an expense to start the workspace approval process.</p></div>}</div>
        <div className="connect-card"><b>Privacy & bank access</b><p className="connect-explain">Workspace records are separate from personal finances. Live bank connections are not enabled. Any future business bank connection will require separate authorisation and will initially be read-only.</p></div></>}
        {teamNotice && <p className={teamNotice.includes('Could not') || teamNotice.includes('Only') ? 'error' : 'success'}>{teamNotice}</p>}
      </section>}
      {tab === 'Profile' && <section className="panel-page profile-page">
        <div className="profile-card profile-identity"><PlanAvatar plan={currentPlan} size="large"/><h2>{user?.name || 'SabiBudget user'}</h2><p>{user?.email || 'Personal account'}</p><span className="profile-plan-label">{PLAN_LABELS[currentPlan].toUpperCase()} PLAN · CURRENT TIER</span></div>
        <button type="button" className="settings-help-link" onClick={()=>setTab('Help')}><span className="profile-tool-icon"><Icon name="help"/></span><span><b>Help & Support</b><small>Get answers and guidance for using SabiBudget</small></span><b className="settings-help-chevron" aria-hidden="true">›</b></button>
        <div className="plan-section-heading"><div><span className="eyebrow">SABIBUDGET MEMBERSHIP</span><h2>Choose how you manage money.</h2><p>Start free and upgrade when you need more tools.</p></div><div className="billing-switch-wrap"><div className="billing-switch"><button className={billingCycle==='monthly'?'active':''} onClick={()=>setBillingCycle('monthly')}>Monthly</button><button className={billingCycle==='annual'?'active':''} onClick={()=>setBillingCycle('annual')}>Yearly</button></div>{billingCycle==='annual' && <span className="annual-saving-badge">SAVE 17% · 2 MONTHS FREE</span>}</div></div>
        <div className="plan-cards">
          <article className={currentPlan==='free'?'plan-card current':'plan-card'}><div className="plan-card-top"><PlanAvatar plan="free"/><span className="plan-state">{currentPlan==='free'?'CURRENT PLAN':'STARTER'}</span></div><h3>Free</h3><strong>₦0 <small>/ forever</small></strong><p>Build healthy money habits at no cost.</p><ul><li>Income and expense tracking</li><li>Basic monthly budgeting</li><li>Basic savings goals and bill tracking</li></ul><button className="plan-button secondary" disabled>{currentPlan==='free'?'Your current plan':'Free plan'}</button></article>
          <article className={currentPlan==='plus'?'plan-card current':'plan-card'}><div className="plan-card-top"><PlanAvatar plan="plus"/><span className="plan-state">PLUS</span></div><h3>Plus</h3><strong>₦{billingCycle==='monthly'?'999':'9,990'} <small>/ {billingCycle==='monthly'?'month':'year'}</small></strong>{billingCycle==='annual' && <span className="annual-equivalent">Just ₦833 per month, billed yearly</span>}<p>More room to understand and organise your money.</p><ul><li>Everything in Free</li><li>More budgets and savings goals</li><li>Recurring transaction tools</li><li>CSV import and export</li><li>Extended spending history</li></ul><button className="plan-button" disabled>Upgrade coming soon</button></article>
          <article className={currentPlan==='pro'?'plan-card current':'plan-card'}><div className="plan-card-top"><PlanAvatar plan="pro"/><span className="plan-state">PRO</span></div><h3>Pro</h3><strong>₦{billingCycle==='monthly'?'1,999':'19,990'} <small>/ {billingCycle==='monthly'?'month':'year'}</small></strong>{billingCycle==='annual' && <span className="annual-equivalent">Just ₦1,666 per month, billed yearly</span>}<p>More insight and control for serious planners.</p><ul><li>Everything in Plus</li><li>AI financial coach</li><li>Advanced reports and insights</li><li>Enhanced financial planning</li></ul><button className="plan-button" disabled>Upgrade coming soon</button></article>
          <article className={currentPlan==='team'?'plan-card current':'plan-card'}><div className="plan-card-top"><PlanAvatar plan="team"/><span className="plan-state">UP TO 10 SEATS</span></div><h3>Team</h3><strong>₦{billingCycle==='monthly'?'4,999':'49,990'} <small>/ {billingCycle==='monthly'?'month':'year'}</small></strong>{billingCycle==='annual' && <span className="annual-equivalent">Just ₦4,166 per month, billed yearly</span>}<p>Shared money management for families and small teams.</p><ul><li>Family or business workspace</li><li>Owner-paid seats for up to 10 people</li><li>Shared budgets and expense approvals</li><li>Member roles and shared reports</li></ul><button className="plan-button" disabled>Team billing coming soon</button></article>
        </div>
        <p className="billing-note">Subscriptions are not yet connected to a payment provider. Paid plans are displayed for review only; your account remains on Free until a payment is verified.</p>
        <div className="connect-card profile-settings"><b>Currency</b><small>Nigerian Naira (₦) · Nigeria-first release. Support for other countries may be introduced later.</small></div>
        <div className="connect-card profile-settings"><b>Monthly spending limit</b><small>Set the budget used in your progress and AI review.</small><div className="amount-input-wrap budget-input-wrap"><span className="amount-prefix">₦</span><input className="search" type="text" inputMode="decimal" autoComplete="off" value={budget.toLocaleString('en-US')} onChange={e => { const digits = e.target.value.replace(/[^0-9]/g, ''); setBudget(digits ? Number(digits) : 0); }} aria-label={'Monthly spending limit in ' + currency}/></div></div>
        <div className="connect-card profile-settings">
          <b>Account data migration</b>
          <small>Download a private backup of your personal records and associated Team workspaces. This does not delete or transfer your data.</small>
          <button className="light-btn" onClick={exportMigrationBackup} disabled={busy}>Download migration backup</button>
          {teamNotice && <p className="success">{teamNotice}</p>}
        </div>
        <button className="signout" onClick={signOut}>Sign out</button>
      </section>}
    </main>
    <>{moreOpen && <><button className="mobile-more-backdrop" aria-label="Close more navigation" onClick={() => setMoreOpen(false)}/><div className="mobile-more-menu"><div className="mobile-more-heading">QUICK ACCESS <button onClick={() => setMoreOpen(false)} aria-label="Close shortcuts">×</button></div>{([{t:'Activity',label:'Transactions',icon:'activity'},{t:'Insights',label:'Insights & coach',icon:'chart'},{t:'Goals',label:'Savings goals',icon:'spark'},{t:'Bills',label:'Bills & payments',icon:'bell'},{t:'Connect',label:'Import & connect',icon:'bank'},{t:'Team',label:'Team workspace',icon:'team'}] as {t:Tab;label:string;icon:string}[]).map(item => <button key={item.t} className={tab === item.t ? 'mobile-more-item active' : 'mobile-more-item'} onClick={() => { setTab(item.t); setMoreOpen(false); }}><Icon name={item.icon}/><span>{item.label}</span>{tab === item.t && <b>Current</b>}</button>)}</div></> }<nav className="mobile-nav" aria-label="Main navigation"><button className={tab === 'Home' ? 'mobile-link active' : 'mobile-link'} onClick={() => { setTab('Home'); setMoreOpen(false); }}><Icon name="home"/><span>Home</span></button><button className={tab === 'Reports' ? 'mobile-link active' : 'mobile-link'} onClick={() => { setTab('Reports'); setMoreOpen(false); }}><Icon name="chart"/><span>Report</span></button><button className={moreOpen ? "mobile-add-button menu-open" : "mobile-add-button"} aria-label="Open feature shortcuts" aria-expanded={moreOpen} onClick={() => setMoreOpen(v => !v)}><Icon name="plus"/></button><button className={tab === 'Plan' ? 'mobile-link active' : 'mobile-link'} onClick={() => { setTab('Plan'); setMoreOpen(false); }}><Icon name="plan"/><span>Plan</span></button><button className={tab === 'Profile' ? 'mobile-link active' : 'mobile-link'} onClick={() => { setTab('Profile'); setMoreOpen(false); }}><Icon name="user"/><span>Settings</span></button></nav></>

    {showAdd && <div className="modal-backdrop"><form className="modal" onSubmit={addTransaction}><button type="button" className="modal-close" onClick={() => setShowAdd(false)}>×</button><div className="eyebrow">{editingTxId !== null ? 'EDIT ENTRY' : 'NEW ENTRY'}</div><h2>{editingTxId !== null ? 'Edit transaction' : 'Add transaction'}</h2><div className="segmented"><button type="button" className={kind === 'expense' ? 'active' : ''} onClick={() => { setKind('expense'); setCat('Food'); }}>Expense</button><button type="button" className={kind === 'income' ? 'active' : ''} onClick={() => { setKind('income'); setCat('Income'); }}>Income</button></div><label>Merchant or description<input required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Grocery store"/></label><label>Amount (₦)<div className="amount-input-wrap"><span className="amount-prefix">₦</span><input required type="text" inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(formatAmountInput(e.target.value))} placeholder="e.g. 25,000" aria-label={'Amount in ' + currency}/></div></label><label>Category<select value={cat} onChange={e => setCat(e.target.value)}>{categories.map(c => <option key={c}>{c}</option>)}</select></label><label>Transaction date<input required type="date" value={txDate} onChange={e=>setTxDate(e.target.value)}/></label><button className="lime-btn full">{editingTxId !== null ? 'Save changes' : 'Save transaction'}</button></form></div>}
    {showTransfer && <div className="modal-backdrop" onClick={() => setShowTransfer(false)}><div className="modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setShowTransfer(false)}>×</button><h2>Transfers</h2><p>Transfers between your own accounts are not treated as income or expenses yet.</p><button className="lime-btn full" onClick={() => setShowTransfer(false)}>Got it</button></div></div>}
  </div>;
}
