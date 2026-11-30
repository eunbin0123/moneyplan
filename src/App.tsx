import { useState, useEffect, useMemo, useRef } from "react";
import { Plus, X, BarChart3, Calendar, CalendarRange, CreditCard, HandCoins, BookOpen, Sun, Moon } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Header } from "./components/Header";
import { OverviewTab } from "./components/OverviewTab";
import { DashboardTab } from "./components/DashboardTab";
import { ExpensesTab } from "./components/ExpensesTab";
import { SavingsTab } from "./components/SavingsTab";
import { FixedExpense, PlannedExpense, BudgetCycle, ExpenseItem, MonthData, BudgetState, EventExpense, IncomeItem, InstallmentItem, DebtItem } from "./types";
import { initialBudgetState, makeDefaultMonth, DEFAULT_FIXED } from "./initialData";
import { ExpenseModal, FixedModal, FixedDefaultsModal, MonthModal, CycleModal, EventModal, IncomeModal, InstallmentModal, DebtModal, RefillModal } from "./components/Modals";
import { calculateBudgetWithCarryOver, calcInstallmentForMonth, normalizeBudgetState, normalizeFixedLivingAccounts } from "./utils/budgetCalculator";
import { saveChanges, loadFromFirestore, subscribeToFirestore } from "./utils/firestore";
import { SyncSnapshot, diffState, isEmptyDiff, applyDiff, mergeRemote } from "./utils/sync";
// @ts-ignore
import styles from "./css/App.module.css";
import { Confetti } from "./components/Confetti";
import { isPayday, getPayday } from "./utils/payday";
import { localDateStr, localMonthStr } from "./utils/date";

// 인증 관련 추가 import (경로가 다를 경우 수정해주세요)
import { signInWithEmailAndPassword, onAuthStateChanged, User } from "firebase/auth";
import { auth } from "./utils/firebaseAuth";

const EMPTY_SNAPSHOT: SyncSnapshot = { months: [], budgetState: {} };

type TabType = "overview" | "expenses" | "savings" | "dashboard" | "fixed" | "event" | "installment" | "debt";

/** 오늘이 속한 지출월. 지출월 주기는 전달 말일(월급날)부터 시작하므로 주기 날짜 기준으로 찾는다. */
function findCurrentMonth(monthList: string[], state?: BudgetState) {
  const now = new Date();
  const todayStr = localDateStr(now);
  // 1) 각 달의 주기(1주기 시작 ~ 마지막 주기 끝)에 오늘이 포함되는 달
  if (state) {
    const hit = monthList.find((key) => {
      const cycles = state[key]?.cycles || [];
      if (cycles.length === 0) return false;
      const start = cycles.reduce((min, c) => (c.start < min ? c.start : min), cycles[0].start);
      const end = cycles.reduce((max, c) => (c.end > max ? c.end : max), cycles[0].end);
      return todayStr >= start && todayStr <= end;
    });
    if (hit) return hit;
  }
  // 2) 주기 정보가 없으면: 월급날 또는 말일부터는 다음 달
  const payday = getPayday(now.getFullYear(), now.getMonth());
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (now >= payday || now.getDate() === lastDay) {
    const nextKey = localMonthStr(new Date(now.getFullYear(), now.getMonth() + 1, 1));
    if (monthList.includes(nextKey)) return nextKey;
  }
  const thisKey = localMonthStr(now);
  if (monthList.includes(thisKey)) return thisKey;
  return monthList[monthList.length - 1];
}

export default function App() {
  // --- 인증(Auth) 상태 ---
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isDark, setIsDark] = useState(() => localStorage.getItem('theme') === 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  }, [isDark]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");

  const [budgetState, setBudgetState] = useState<BudgetState>(() => {
    try {
      const saved = localStorage.getItem("smart_budget_state_v2");
      return saved ? JSON.parse(saved) : initialBudgetState;
    } catch { return initialBudgetState; }
  });

  // 새 달을 만들 때 들어가는 고정지출 기본 목록
  const [fixedDefaults, setFixedDefaults] = useState<FixedExpense[]>(() => {
    try {
      const saved = localStorage.getItem("smart_budget_fixed_defaults_v1");
      return saved ? JSON.parse(saved) : DEFAULT_FIXED;
    } catch { return DEFAULT_FIXED; }
  });
  const fixedDefaultsRef = useRef(fixedDefaults);
  fixedDefaultsRef.current = fixedDefaults;

  const [months, setMonths] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("smart_budget_months_v2");
      if (saved) return JSON.parse(saved);
      return ["2025-05", "2025-06", "2025-07"];
    } catch { return ["2025-05", "2025-06", "2025-07"]; }
  });

  const [currentMonth, setCurrentMonth] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("smart_budget_months_v2");
      if (saved) {
        const arr: string[] = JSON.parse(saved);
        let state: BudgetState | undefined;
        try { state = JSON.parse(localStorage.getItem("smart_budget_state_v2") || "null") || undefined; } catch {}
        return findCurrentMonth(arr, state) || "2025-05";
      }
    } catch {}
    return "2025-05";
  });

  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [isLoading, setIsLoading] = useState(true);
  const [isMemoOpen, setIsMemoOpen] = useState(false);
  const [isHamburgerOpen, setIsHamburgerOpen] = useState(false);
  const [isMonthNavOpen, setIsMonthNavOpen] = useState(false);
  const [isSavingsModalOpen, setIsSavingsModalOpen] = useState(false);

  const firestoreUnsub = useRef<(() => void) | null>(null);

  // 인증 상태 감지
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // 이메일/비밀번호 로그인 처리
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      console.error("로그인 에러:", error);
      setAuthError("이메일 또는 비밀번호가 올바르지 않습니다.");
    }
  };

  useEffect(() => {
    localStorage.setItem("smart_budget_state_v2", JSON.stringify(budgetState));
  }, [budgetState]);

  useEffect(() => {
    localStorage.setItem("smart_budget_months_v2", JSON.stringify(months));
  }, [months]);

  useEffect(() => {
    localStorage.setItem("smart_budget_fixed_defaults_v1", JSON.stringify(fixedDefaults));
  }, [fixedDefaults]);

  // Firestore에 마지막으로 반영된 상태(서버 기준). 저장할 때는 이것과 비교해 바뀐 달만 보낸다.
  // undefined = 아직 서버 상태를 모름(저장 보류), null = 문서가 없음(첫 저장 때 전체 생성)
  const syncedRef = useRef<SyncSnapshot | null | undefined>(undefined);
  // 비동기 콜백(구독·저장 타이머)에서 최신 로컬 상태를 읽기 위한 ref
  const localRef = useRef<SyncSnapshot>({ months, budgetState, fixedDefaults });
  localRef.current = { months, budgetState, fixedDefaults };

  // 상태 세 개를 한 번에 바꾸고, 렌더 전에 오는 콜백도 새 값을 보도록 ref도 즉시 맞춘다
  const applyLocal = (next: SyncSnapshot) => {
    const { newMonths, newBudgetState } = ensureMonthsUpToThreeAhead(next.months, next.budgetState, next.fixedDefaults);
    const nextFixed = next.fixedDefaults ?? localRef.current.fixedDefaults ?? DEFAULT_FIXED;
    localRef.current = { months: newMonths, budgetState: newBudgetState, fixedDefaults: nextFixed };
    setFixedDefaults(nextFixed);
    setMonths(newMonths);
    setBudgetState(newBudgetState);
    return { newMonths, newBudgetState };
  };

  const flushToFirestore = () => {
    const base = syncedRef.current;
    if (base === undefined) return; // 서버 상태를 모르는 채로 쓰면 덮어쓸 수 있으니 보류
    const local = localRef.current;
    const diff = diffState(base ?? EMPTY_SNAPSHOT, local);
    if (isEmptyDiff(diff)) return;
    const next = applyDiff(base ?? EMPTY_SNAPSHOT, diff);
    syncedRef.current = next;
    saveChanges(diff, base === null, local).catch((e) => {
      console.error("Firestore 저장 실패:", e);
      // 그 사이 새 서버 상태를 받지 않았다면 되돌려서 다음 변경 때 다시 보낸다
      if (syncedRef.current === next) syncedRef.current = base;
    });
  };

  useEffect(() => {
    // 로그인되지 않았으면 Firestore 저장 안 함
    if (!user || isLoading) return;
    const timer = setTimeout(flushToFirestore, 1000);
    return () => clearTimeout(timer);
  }, [budgetState, months, fixedDefaults, isLoading, user]);

  useEffect(() => {
    // 로그인되지 않았으면 데이터를 불러오지 않음
    if (!user) return;

    const init = async () => {
      try {
        const remote = await loadFromFirestore();
        syncedRef.current = remote;
        // 처음 열 때는 서버 데이터가 기준. 서버가 비어 있으면 이 기기의 데이터로 시작한다.
        const start = remote && remote.months.length > 0 ? remote : localRef.current;
        const { newMonths, newBudgetState } = applyLocal(start);
        setCurrentMonth(findCurrentMonth(newMonths, newBudgetState));
      } catch (e) {
        console.error("Firestore 로드 실패:", e);
        applyLocal(localRef.current);
      } finally {
        setIsLoading(false);
      }
      firestoreUnsub.current = subscribeToFirestore((remote) => {
        const base = syncedRef.current;
        if (remote === null) {
          if (base === undefined) syncedRef.current = null;
          return;
        }
        // 서버 상태를 몰랐다면(로드 실패) 서버 기준, 알았다면 아직 저장 안 된 내 변경을 지키며 병합
        const merged = base === undefined ? remote : mergeRemote(base ?? EMPTY_SNAPSHOT, localRef.current, remote);
        syncedRef.current = remote;
        applyLocal(merged);
      });
    };
    init();
    return () => { if (firestoreUnsub.current) firestoreUnsub.current(); };
  }, [user]);

  const computedState = useMemo(
      () => calculateBudgetWithCarryOver(months, budgetState),
      [months, budgetState]
  );
  const activeData: MonthData = computedState[currentMonth] || budgetState[currentMonth] || makeDefaultMonth(2025, 5);

  // 리필 날(월급날이 아닌 주기 시작일)이면 그 주기 예산만큼 입금하라는 알림을 띄운다.
  // 그 주기에 이미 이체완료(checked) 된 지출은 결제완료 여부와 상관없이 입금액에서 뺀다. 이체 필요(미체크) 지출은 빼지 않는다.
  // 이전 주기 초과분(carryIn < 0)이 있으면 함께 알려준다.
  // "다시 보지 않기"를 체크하고 닫으면 그 날짜에는 더 이상 띄우지 않는다.
  const todayStr = localDateStr();
  const refill = useMemo(() => {
    if (isPayday()) return { amount: 0, overage: 0 };
    for (const m of months) {
      const cycles = computedState[m]?.cycles || [];
      const idx = cycles.findIndex((c) => c.start === todayStr);
      if (idx > 0) {
        const c = cycles[idx];
        const transferredSpent = (computedState[m]?.expenses || [])
            .filter((e) => e.date >= c.start && e.date <= c.end && e.checked !== false)
            .reduce((sum, e) => sum + (e.amount - (e.settleAmount || 0)), 0);
        return {
          amount: Math.max(0, (c.budget || 0) - transferredSpent),
          overage: Math.max(0, -(c.carryIn ?? 0)),
        };
      }
    }
    return { amount: 0, overage: 0 };
  }, [computedState, months, todayStr]);
  const refillDismissKey = `refill_dismissed_${todayStr}`;
  const [isRefillClosed, setIsRefillClosed] = useState(() => {
    try { return localStorage.getItem(refillDismissKey) === "1"; } catch { return false; }
  });
  const handleCloseRefill = (dontShowAgain: boolean) => {
    if (dontShowAgain) {
      try { localStorage.setItem(refillDismissKey, "1"); } catch {}
    }
    setIsRefillClosed(true);
  };

  const allInstallments: InstallmentItem[] = [];
  Object.values(budgetState).forEach((md) => {
    (md.installments || []).forEach((it) => allInstallments.push(it));
  });

  const currentMonthDebts: DebtItem[] = [];
  Object.values(budgetState).forEach((md) => {
    (md.debts || []).forEach((d) => {
      if (d.targetMonth === currentMonth) currentMonthDebts.push(d);
    });
  });

  // 모달 상태
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpenseIdx, setEditingExpenseIdx] = useState<number | null>(null);
  const [isFixedModalOpen, setIsFixedModalOpen] = useState(false);
  const [editingFixedIdx, setEditingFixedIdx] = useState<number | null>(null);
  const [isFixedDefaultsOpen, setIsFixedDefaultsOpen] = useState(false);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [isMonthModalOpen, setIsMonthModalOpen] = useState(false);
  const [isCycleModalOpen, setIsCycleModalOpen] = useState(false);
  const [editingCycleIdx, setEditingCycleIdx] = useState<number | null>(null);
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [isInstallmentModalOpen, setIsInstallmentModalOpen] = useState(false);
  const [editingInstallmentId, setEditingInstallmentId] = useState<string | null>(null);
  const [isDebtModalOpen, setIsDebtModalOpen] = useState(false);
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [memoSavingFeedback, setMemoSavingFeedback] = useState(false);
  const memoFeedbackTimer = useRef<NodeJS.Timeout | null>(null);

  const memoStates: Record<string, boolean> = {};
  months.forEach((m) => {
    const d = budgetState[m];
    memoStates[m] = !!(d && d.memo && d.memo.trim());
  });

  const getShortMonthLabel = (key: string) => {
    const [, month] = key.split("-");
    return `${parseInt(month, 10)}월`;
  };

  // 이번 달 생활비를 초과 지출하면, 그 초과분을 다음 달 "당겨쓰기"에 자동으로 생성/갱신/삭제한다.
  // - remainingLiving < 0 인 달이 있으면 다음 달 debts에 id="auto-{월}" 항목을 upsert
  // - 초과가 해소되면(지출 삭제/수정 등) 해당 자동 항목을 자동 제거
  // - 원본 달이 삭제된 경우 남아있는 자동 항목(고아 항목)도 함께 정리
  // - 사용자가 직접 추가한 항목(auto 없음)은 건드리지 않음
  useEffect(() => {
    setBudgetState((prev) => {
      let changed = false;
      const copy = { ...prev };
      const sortedMonths = [...months].sort();

      for (const m of sortedMonths) {
        const calc = computedState[m];
        if (!calc) continue;

        const [y, mo] = m.split("-").map(Number);
        const nextIdx = y * 12 + (mo - 1) + 1;
        const nextKey = `${Math.floor(nextIdx / 12)}-${String((nextIdx % 12) + 1).padStart(2, "0")}`;
        if (!copy[nextKey]) continue; // 다음 달 데이터가 아직 없으면 건너뜀

        const overage = calc.remainingLiving < 0 ? Math.round(-calc.remainingLiving) : 0;
        const autoId = `auto-${m}`;
        const nextDebts = copy[nextKey].debts || [];
        const existingIdx = nextDebts.findIndex((d) => d.id === autoId);

        if (overage > 0) {
          if (existingIdx < 0) {
            const newItem: DebtItem = {
              id: autoId,
              name: `${getShortMonthLabel(m)} 생활비 초과분`,
              amount: overage,
              fromMonth: m,
              targetMonth: nextKey,
              auto: true,
            };
            copy[nextKey] = { ...copy[nextKey], debts: [...nextDebts, newItem] };
            changed = true;
          } else if (nextDebts[existingIdx].amount !== overage) {
            const updated = [...nextDebts];
            updated[existingIdx] = { ...updated[existingIdx], amount: overage };
            copy[nextKey] = { ...copy[nextKey], debts: updated };
            changed = true;
          }
        } else if (existingIdx >= 0) {
          copy[nextKey] = { ...copy[nextKey], debts: nextDebts.filter((d) => d.id !== autoId) };
          changed = true;
        }
      }

      // 원본 달이 삭제되어 더 이상 존재하지 않는 자동 항목(고아) 정리
      for (const m of sortedMonths) {
        if (!copy[m]) continue; // months 목록에는 있지만 budgetState에는 아직 없는 달
        const debts = copy[m].debts || [];
        const filtered = debts.filter((d) => !d.auto || sortedMonths.includes(d.fromMonth));
        if (filtered.length !== debts.length) {
          copy[m] = { ...copy[m], debts: filtered };
          changed = true;
        }
      }

      return changed ? copy : prev;
    });
  }, [computedState, months]);

  const handleToggleAccount = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      mD.accounts = mD.accounts.map((acc, i) => i === idx ? { ...acc, checked: !acc.checked } : acc);
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleSaveExpense = (item: ExpenseItem) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const exps = [...mD.expenses];
      if (editingExpenseIdx !== null && editingExpenseIdx >= 0) { exps[editingExpenseIdx] = item; }
      else { exps.push(item); }
      mD.expenses = exps;
      copy[currentMonth] = mD;
      return copy;
    });
    setEditingExpenseIdx(null);
  };

  const handleDeleteExpense = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const exps = [...mD.expenses];
      exps.splice(idx, 1);
      mD.expenses = exps;
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleCycleExpenseStatus = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const exps = [...mD.expenses];
      const cur = exps[idx];
      const reflected = cur.checked !== false;
      const paid = cur.paid === true;
      let next;
      if (!reflected) {
        next = { ...cur, checked: true, paid: false };
      } else if (!paid) {
        next = { ...cur, checked: true, paid: true };
      } else {
        next = { ...cur, checked: false, paid: false };
      }
      exps[idx] = next;
      mD.expenses = exps;
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleReorderExpense = (fromIdx: number, toIdx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const exps = [...mD.expenses];
      const [moved] = exps.splice(fromIdx, 1);
      exps.splice(toIdx, 0, moved);
      mD.expenses = exps;
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleUpdateExpenseDate = (idx: number, date: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const exps = [...(mD.expenses || [])];
      exps[idx] = { ...exps[idx], date };
      mD.expenses = exps;
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleSaveFixed = (item: FixedExpense) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      if (editingFixedIdx !== null) {
        const updated = [...mD.fixed];
        updated[editingFixedIdx] = item;
        mD.fixed = updated;
      } else {
        mD.fixed = [...mD.fixed, item];
      }
      copy[currentMonth] = mD;
      return copy;
    });
    setEditingFixedIdx(null);
  };

  // 오늘이 속한 달 다음으로 이미 만들어져 있는 달들 (기본값 일괄 적용 대상)
  const todayMonth = findCurrentMonth(months, budgetState);
  const futureMonths = months.filter(m => m > todayMonth);

  const handleSaveFixedDefaults = (items: FixedExpense[], applyToFuture: boolean) => {
    setFixedDefaults(items);
    if (!applyToFuture || futureMonths.length === 0) return;
    setBudgetState((prev) => {
      const copy = { ...prev };
      for (const m of futureMonths) {
        if (copy[m]) copy[m] = { ...copy[m], fixed: items.map(f => ({ ...f })) };
      }
      return copy;
    });
  };

  const handleDeleteFixed = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const fixed = [...mD.fixed];
      fixed.splice(idx, 1);
      mD.fixed = fixed;
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleSaveEvent = (item: EventExpense) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      mD.events = [...(mD.events || []), item];
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleToggleEventPaid = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      mD.events = (mD.events || []).map((e, i) => (i === idx ? { ...e, paid: !e.paid } : e));
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleDeleteEvent = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const events = [...(mD.events || [])];
      events.splice(idx, 1);
      mD.events = events;
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleSaveIncome = (item: IncomeItem) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const incomes = [...(mD.incomes || [])];
      const existingIdx = incomes.findIndex((i) => i.id === item.id);
      if (existingIdx >= 0) { incomes[existingIdx] = item; }
      else { incomes.push(item); }
      mD.incomes = incomes;
      copy[currentMonth] = mD;
      return copy;
    });
    setEditingIncomeId(null);
  };

  const handleDeleteIncome = (id: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      mD.incomes = (mD.incomes || []).filter((i) => i.id !== id);
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleUpdateAllocations = (budget: number, fixedBudget: number, eventBudget: number, totalBudget?: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth], budget, fixedBudget, eventBudget, totalBudget };
      if (totalBudget && totalBudget > 0) {
        mD.cycles = mD.cycles.map((c) => ({ ...c, manual: false }));
      }
      copy[currentMonth] = mD;
      return copy;
    });
  };

  const handleUpdateMemo = (newMemo: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      copy[currentMonth] = { ...copy[currentMonth], memo: newMemo };
      return copy;
    });
    setMemoSavingFeedback(true);
    if (memoFeedbackTimer.current) clearTimeout(memoFeedbackTimer.current);
    memoFeedbackTimer.current = setTimeout(() => setMemoSavingFeedback(false), 1200);
  };

  const handleUpdateSalary = (amount: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = copy[currentMonth];
      if (!mD) return prev;
      copy[currentMonth] = { ...mD, salary: amount };
      return copy;
    });
  };

  const handleSaveInstallment = (item: InstallmentItem) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      let owner: string | null = null;
      for (const mk of Object.keys(copy)) {
        if ((copy[mk].installments || []).some((i) => i.id === item.id)) { owner = mk; break; }
      }
      const target = owner || currentMonth;
      const mD = { ...copy[target] };
      const list = [...(mD.installments || [])];
      const idx = list.findIndex((i) => i.id === item.id);
      if (idx >= 0) list[idx] = item; else list.push(item);
      mD.installments = list;
      copy[target] = mD;
      return copy;
    });
    setEditingInstallmentId(null);
  };

  const handleDeleteInstallment = (id: string) => {
    if (!window.confirm("이 할부를 삭제하시겠습니까?")) return;
    setBudgetState((prev) => {
      const copy = { ...prev };
      for (const mk of Object.keys(copy)) {
        if ((copy[mk].installments || []).some((i) => i.id === id)) {
          copy[mk] = { ...copy[mk], installments: (copy[mk].installments || []).filter((i) => i.id !== id) };
          break;
        }
      }
      return copy;
    });
  };

  const handleSaveDebt = (item: DebtItem) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      let owner: string | null = null;
      for (const mk of Object.keys(copy)) {
        if ((copy[mk].debts || []).some((d) => d.id === item.id)) { owner = mk; break; }
      }
      const target = owner || item.targetMonth || currentMonth;
      const mD = { ...copy[target] };
      const list = [...(mD.debts || [])];
      const idx = list.findIndex((d) => d.id === item.id);
      if (idx >= 0) list[idx] = item; else list.push(item);
      mD.debts = list;
      copy[target] = mD;
      return copy;
    });
    setEditingDebtId(null);
  };

  const handleDeleteDebt = (id: string) => {
    if (!window.confirm("이 당겨쓰기 항목을 삭제하시겠습니까?")) return;
    setBudgetState((prev) => {
      const copy = { ...prev };
      for (const mk of Object.keys(copy)) {
        if ((copy[mk].debts || []).some((d) => d.id === id)) {
          copy[mk] = { ...copy[mk], debts: (copy[mk].debts || []).filter((d) => d.id !== id) };
          break;
        }
      }
      return copy;
    });
  };

  const handleUpdateDayMemo = (date: string, memo: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const dayMemos = { ...(mD.dayMemos || {}) };
      if (memo.trim()) {
        dayMemos[date] = memo.trim();
      } else {
        delete dayMemos[date];
      }
      copy[currentMonth] = { ...mD, dayMemos };
      return copy;
    });
  };

  const handleAddPlan = (date: string, name: string, amount: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = copy[currentMonth];
      const plan: PlannedExpense = { id: Date.now().toString(), date, name, amount };
      copy[currentMonth] = { ...mD, plans: [...(mD.plans || []), plan] };
      return copy;
    });
  };

  // 1주기는 전달 말일부터 시작하므로, 주기 합계를 위해 모든 달의 예상 지출을 모아서 넘긴다
  // 날짜가 어느 달 몇 주기인지 찾기 위한 전체 주기 목록 (월말 날짜는 다음 달 1주기일 수 있다)
  const allCycles = months.flatMap((m) =>
      (budgetState[m]?.cycles || []).map((c) => ({ month: m, start: c.start, end: c.end, label: c.label })));
  const allPlans: PlannedExpense[] = (Object.values(budgetState) as MonthData[]).flatMap((md) => md.plans || []);
  const allExpenses = months.flatMap((m) => budgetState[m]?.expenses || []);

  const handleDeletePlan = (id: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      for (const [key, md] of Object.entries(copy) as [string, MonthData][]) {
        if ((md.plans || []).some((p) => p.id === id)) {
          copy[key] = { ...md, plans: (md.plans || []).filter((p) => p.id !== id) };
        }
      }
      return copy;
    });
  };

  const handleToggleDayHoliday = (date: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const holidays = mD.dayHolidays || [];
      const dayHolidays = holidays.includes(date)
          ? holidays.filter((d) => d !== date)
          : [...holidays, date];
      copy[currentMonth] = { ...mD, dayHolidays };
      return copy;
    });
  };

  const handleAddAccount = (name: string, amount = 0) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const accounts = [...(mD.accounts || [])];
      // 자동 계산 항목(마지막: 생활비 또는 비상금) 앞에 삽입, 고정 방식 달은 생활비 앞으로 재정렬
      accounts.splice(accounts.length - 1, 0, { name, amount, checked: false });
      copy[currentMonth] = normalizeFixedLivingAccounts(currentMonth, { ...mD, accounts });
      return copy;
    });
  };

  const handleDeleteAccount = (idx: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const accounts = (mD.accounts || []).filter((_, i) => i !== idx);
      copy[currentMonth] = normalizeFixedLivingAccounts(currentMonth, { ...mD, accounts });
      return copy;
    });
  };

  const handleRenameAccount = (idx: number, name: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const accounts = [...(mD.accounts || [])];
      accounts[idx] = { ...accounts[idx], name };
      copy[currentMonth] = normalizeFixedLivingAccounts(currentMonth, { ...mD, accounts });
      return copy;
    });
  };

  const handleUpdateAccount = (idx: number, amount: number) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const accounts = [...(mD.accounts || [])];
      accounts[idx] = { ...accounts[idx], amount };
      copy[currentMonth] = normalizeFixedLivingAccounts(currentMonth, { ...mD, accounts });
      return copy;
    });
  };

  const handleToggleInstallment = (id: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      for (const mk of Object.keys(copy)) {
        const installments = copy[mk].installments || [];
        if (installments.some((it) => it.id === id)) {
          copy[mk] = {
            ...copy[mk],
            installments: installments.map((it) =>
                it.id === id ? { ...it, checked: !it.checked } : it
            ),
          };
          break;
        }
      }
      return copy;
    });
  };

  const handleToggleDebt = (id: string) => {
    setBudgetState((prev) => {
      const copy = { ...prev };
      for (const mk of Object.keys(copy)) {
        const debts = copy[mk].debts || [];
        if (debts.some((d) => d.id === id)) {
          copy[mk] = {
            ...copy[mk],
            debts: debts.map((d) =>
                d.id === id ? { ...d, checked: !d.checked } : d
            ),
          };
          break;
        }
      }
      return copy;
    });
  };

  const ensureMonthsUpToThreeAhead = (
      currentMonths: string[],
      currentBudgetState: BudgetState,
      defaults: FixedExpense[] = fixedDefaultsRef.current
  ): { newMonths: string[]; newBudgetState: BudgetState } => {
    const today = new Date();
    const requiredKeys: string[] = [];
    for (let i = 0; i <= 3; i++) {
      const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
      requiredKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    }
    let newMonths = [...currentMonths];
    let newBudgetState = { ...currentBudgetState };
    let changed = false;
    for (const key of requiredKeys) {
      if (!newMonths.includes(key)) {
        const [y, m] = key.split("-").map(Number);
        newMonths.push(key);
        newBudgetState[key] = makeDefaultMonth(y, m, undefined, undefined, defaults);
        changed = true;
      }
    }
    if (changed) newMonths.sort();
    // 생활비 고정 방식 달은 분배 통장 구조(생활비 고정 + 비상금 자동)를 맞춘다
    newBudgetState = normalizeBudgetState(newBudgetState);
    return { newMonths, newBudgetState };
  };

  const handleSaveMonth = (year: number, month: number, budget: number) => {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (budgetState[key]) { alert("이미 동일한 지출월 데이터가 존재합니다."); return; }
    setBudgetState((prev) => ({ ...prev, [key]: makeDefaultMonth(year, month, budget, undefined, fixedDefaults) }));
    setMonths((prev) => { const next = [...prev, key]; next.sort(); return next; });
    setCurrentMonth(key);
    setActiveTab("overview");
  };

  const handleDeleteMonth = (key: string) => {
    if (months.length <= 1) { alert("최소 1개 이상의 지출월이 필요합니다."); return; }
    if (!window.confirm(`${getShortMonthLabel(key)} 전체 내역을 삭제하시겠습니까?`)) return;
    const idx = months.indexOf(key);
    const newMonths = months.filter((m) => m !== key);
    setMonths(newMonths);
    setBudgetState((prev) => { const copy = { ...prev }; delete copy[key]; return copy; });
    setCurrentMonth(newMonths[Math.max(0, Math.min(idx, newMonths.length - 1))]);
    setActiveTab("overview");
  };

  const handleSaveCycle = (cycle: BudgetCycle) => {
    if (editingCycleIdx === null) return;
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      const cycles = [...mD.cycles];
      const isAutoMode = !!(mD.totalBudget && mD.totalBudget > 0);

      // initialCycle이 computedState 기준이므로 cycle.budget은 computedState 값
      // Firestore에도 computedState budget을 sync한 뒤, 사용자가 바꾼 경우만 manual=true
      // activeData.cycles에서 computedState budget 가져오기
      const computedBudget = activeData?.cycles?.[editingCycleIdx]?.budget ?? cycles[editingCycleIdx]?.budget ?? 0;
      const storedManual = cycles[editingCycleIdx]?.manual ?? false;
      const budgetChanged = cycle.budget !== computedBudget;
      cycles[editingCycleIdx] = {
        ...cycle,
        manual: budgetChanged ? true : storedManual,
      };

      // 날짜가 바뀌면 인접 주기 날짜도 자동 조정
      const idx = editingCycleIdx;
      const addDay = (dateStr: string, n: number) => {
        const d = new Date(dateStr);
        d.setDate(d.getDate() + n);
        return d.toISOString().slice(0, 10);
      };

      // 이전 주기 end = 이 주기 start 전날
      if (idx > 0 && cycles[idx - 1]) {
        cycles[idx - 1] = { ...cycles[idx - 1], end: addDay(cycle.start, -1) };
      }
      // 다음 주기 start = 이 주기 end 다음날
      if (idx < cycles.length - 1 && cycles[idx + 1]) {
        cycles[idx + 1] = { ...cycles[idx + 1], start: addDay(cycle.end, 1) };
      }

      mD.cycles = cycles;
      copy[currentMonth] = mD;
      return copy;
    });
    setEditingCycleIdx(null);
  };

  // 직접 수정해 고정된 주기를 다시 자동 배분 대상으로 돌린다
  const handleResetCycleAuto = () => {
    if (editingCycleIdx === null) return;
    const idx = editingCycleIdx;
    setBudgetState((prev) => {
      const copy = { ...prev };
      const mD = { ...copy[currentMonth] };
      mD.cycles = mD.cycles.map((c, i) => (i === idx ? { ...c, manual: false } : c));
      copy[currentMonth] = mD;
      return copy;
    });
    setEditingCycleIdx(null);
  };

  /* ── 렌더 ── */

  // 1. 인증 정보 로드 중 화면
  if (!isAuthReady) {
    return (
        <div className={styles.loadingScreen}>
          <div className={styles.loadingInner}>
            <div className={styles.loadingSpinner} />
            <p className={styles.loadingText}>인증 정보 확인 중...</p>
          </div>
        </div>
    );
  }

  // 2. 비로그인 시 이메일 로그인 화면
  // 2. 비로그인 시 이메일 로그인 화면
  if (!user) {
    return (
        <div className={styles.loadingScreen}>
          <form
              onSubmit={handleLogin}
              style={{
                backgroundColor: "var(--c-card)", // 카드 배경색 통일
                padding: "2.5rem 2rem",
                borderRadius: "var(--radius-lg)", // 부드러운 모서리
                boxShadow: "var(--shadow-float)", // 떠 있는 듯한 그림자 효과
                display: "flex",
                flexDirection: "column",
                gap: "1.25rem",
                width: "90%",
                maxWidth: "340px",
                margin: "0 1rem"
              }}
          >
            <div style={{ textAlign: "center", marginBottom: "0.5rem" }}>
              <h2 style={{
                margin: "0 0 0.5rem 0",
                color: "var(--c-deepgreen)", // 메인 포인트 컬러
                fontSize: "1.5rem",
                fontWeight: "var(--fw-bold)",
                letterSpacing: "-0.02em"
              }}>
                Money Plan
              </h2>
              <p style={{
                margin: 0,
                color: "var(--c-text-muted)",
                fontSize: "var(--fs-sm)"
              }}>
                스마트한 예산 관리를 시작하세요
              </p>
            </div>

            {authError && (
                <p style={{
                  color: "var(--c-red)",
                  fontSize: "var(--fs-sm)",
                  margin: 0,
                  textAlign: "center",
                  backgroundColor: "color-mix(in srgb, var(--c-red) 10%, transparent)",
                  padding: "0.5rem",
                  borderRadius: "var(--radius-pill)"
                }}>
                  {authError}
                </p>
            )}

            <input
                type="email"
                placeholder="이메일"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  padding: "1rem 1.25rem",
                  borderRadius: "var(--radius-pill)", // 둥근 입력창
                  border: "1.5px solid var(--c-purplegrey)",
                  backgroundColor: "var(--c-bg-soft)",
                  outline: "none",
                  fontSize: "var(--fs-base)",
                  transition: "border-color 0.2s",
                  color: "var(--c-text)"
                }}
                onFocus={(e) => e.target.style.borderColor = "var(--c-deepgreen)"}
                onBlur={(e) => e.target.style.borderColor = "var(--c-purplegrey)"}
                required
            />

            <input
                type="password"
                placeholder="비밀번호"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  padding: "1rem 1.25rem",
                  borderRadius: "var(--radius-pill)",
                  border: "1.5px solid var(--c-purplegrey)",
                  backgroundColor: "var(--c-bg-soft)",
                  outline: "none",
                  fontSize: "var(--fs-base)",
                  transition: "border-color 0.2s",
                  color: "var(--c-text)"
                }}
                onFocus={(e) => e.target.style.borderColor = "var(--c-deepgreen)"}
                onBlur={(e) => e.target.style.borderColor = "var(--c-purplegrey)"}
                required
            />

            <button
                type="submit"
                style={{
                  padding: "1.125rem",
                  borderRadius: "var(--radius-pill)",
                  border: "none",
                  backgroundColor: "var(--c-deepgreen)", // 메인 버튼 컬러
                  color: "var(--c-card)",
                  fontWeight: "var(--fw-bold)",
                  cursor: "pointer",
                  fontSize: "var(--fs-base)",
                  marginTop: "0.5rem",
                  boxShadow: "0 4px 12px rgba(42, 58, 43, 0.15)",
                  transition: "background-color 0.2s, transform 0.1s"
                }}
                onMouseOver={(e) => e.currentTarget.style.backgroundColor = "var(--c-red)"} // 호버 시 포인트 컬러
                onMouseOut={(e) => e.currentTarget.style.backgroundColor = "var(--c-deepgreen)"}
                onMouseDown={(e) => e.currentTarget.style.transform = "scale(0.98)"}
                onMouseUp={(e) => e.currentTarget.style.transform = "scale(1)"}
            >
              로그인
            </button>
          </form>
        </div>
    );
  }

  // 3. 로그인 후 데이터 로드 중 화면
  if (isLoading) {
    return (
        <div className={styles.loadingScreen}>
          <div className={styles.loadingInner}>
            <div className={styles.loadingSpinner} />
            <p className={styles.loadingText}>데이터 불러오는 중...</p>
          </div>
        </div>
    );
  }

  // 4. 메인 앱 화면
  return (
      <div className={styles.root}>
        {isPayday() && <Confetti />}
        <RefillModal isOpen={refill.amount > 0 && !isRefillClosed} amount={refill.amount} overage={refill.overage} onClose={handleCloseRefill} />
        <Header
            months={months}
            currentMonth={currentMonth}
            onSelectMonth={setCurrentMonth}
            onDeleteMonth={handleDeleteMonth}
            memoStates={memoStates}
            memo={activeData.memo}
            onUpdateMemo={handleUpdateMemo}
            memoSavingFeedback={memoSavingFeedback}
            shortMonthLabel={getShortMonthLabel(currentMonth)}
            isDark={isDark}
            onToggleDark={() => setIsDark(d => !d)}
            onToggleHamburger={() => setIsHamburgerOpen(prev => !prev)}
            isMemoOpen={isMemoOpen}
            onToggleMemo={() => setIsMemoOpen(prev => !prev)}
            isMonthNavOpen={isMonthNavOpen}
            onToggleMonthNav={() => setIsMonthNavOpen(prev => !prev)}
            onGoToCurrentMonth={() => setCurrentMonth(findCurrentMonth(months, budgetState))}
        />

        <main className={styles.main}>
          <AnimatePresence mode="wait">
            <motion.div
                key={activeTab + "-" + currentMonth}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.12, ease: "easeOut" }}
            >
              {activeTab === "overview" && (
                  <OverviewTab
                      data={activeData}
                      activeMonth={currentMonth}
                      onEditCycle={(idx) => { setEditingCycleIdx(idx); setIsCycleModalOpen(true); }}
                      onOpenMemo={() => setIsMemoOpen(true)}
                      onOpenSavings={() => setActiveTab("savings")}
                      onOpenDashboard={() => setActiveTab("dashboard")}
                      onOpenTab={(tab) => setActiveTab(tab)}
                      installments={allInstallments}
                      debts={currentMonthDebts}
                      rawCycles={budgetState[currentMonth]?.cycles || []}
                      dayMemos={activeData.dayMemos || {}}
                      onUpdateDayMemo={handleUpdateDayMemo}
                      dayHolidays={activeData.dayHolidays || []}
                      onToggleDayHoliday={handleToggleDayHoliday}
                      plans={allPlans}
                      allCycles={allCycles}
                      allExpenses={allExpenses}
                      onAddPlan={handleAddPlan}
                      onDeletePlan={handleDeletePlan}
                  />
              )}
              {activeTab === "expenses" && (
                  <ExpensesTab
                      data={activeData}
                      onAddExpense={() => { setEditingExpenseIdx(null); setIsExpenseModalOpen(true); }}
                      onEditExpense={(idx) => { setEditingExpenseIdx(idx); setIsExpenseModalOpen(true); }}
                      onDeleteExpense={handleDeleteExpense}
                      onCycleStatus={handleCycleExpenseStatus}
                      onReorderExpense={handleReorderExpense}
                      onUpdateExpenseDate={handleUpdateExpenseDate}
                      dayMemos={activeData.dayMemos || {}}
                      onUpdateDayMemo={handleUpdateDayMemo}
                      allExpenses={Object.values(budgetState).flatMap(md => md.expenses || [])}
                      unpaidEvents={(Object.values(budgetState) as MonthData[]).flatMap(md => (md.events || []).filter(e => e.postpaid && !e.paid))}
                      onAddIncome={() => { setEditingIncomeId(null); setIsIncomeModalOpen(true); }}
                      onEditIncome={(id) => { setEditingIncomeId(id); setIsIncomeModalOpen(true); }}
                      onDeleteIncome={handleDeleteIncome}
                      isMonthNavOpen={isMonthNavOpen}

                  />
              )}
              {activeTab === "dashboard" && (
                  <DashboardTab budgetState={budgetState} months={months} computedState={computedState} />
              )}
              {activeTab === "savings" && (
                  <SavingsTab data={activeData} onToggleAccount={handleToggleAccount}
                              onAddFixed={() => { setEditingFixedIdx(null); setIsFixedModalOpen(true); }}
                              onEditFixed={(idx) => { setEditingFixedIdx(idx); setIsFixedModalOpen(true); }}
                              onDeleteFixed={handleDeleteFixed} onAddEvent={() => setIsEventModalOpen(true)}
                              onDeleteEvent={handleDeleteEvent} onToggleEventPaid={handleToggleEventPaid} onUpdateSalary={handleUpdateSalary}
                              activeSubTab="distribution" installments={allInstallments}
                              activeMonth={currentMonth} debts={currentMonthDebts}
                              onToggleInstallment={handleToggleInstallment} onToggleDebt={handleToggleDebt}
                              onUpdateAccount={handleUpdateAccount}
                              onAddAccount={handleAddAccount}
                              onDeleteAccount={handleDeleteAccount}
                              onRenameAccount={handleRenameAccount} />
              )}
              {activeTab === "fixed" && (
                  <SavingsTab data={activeData} onToggleAccount={handleToggleAccount}
                              onAddFixed={() => { setEditingFixedIdx(null); setIsFixedModalOpen(true); }}
                              onEditFixed={(idx) => { setEditingFixedIdx(idx); setIsFixedModalOpen(true); }}
                              onDeleteFixed={handleDeleteFixed} onAddEvent={() => setIsEventModalOpen(true)}
                              onDeleteEvent={handleDeleteEvent} onToggleEventPaid={handleToggleEventPaid} onUpdateSalary={handleUpdateSalary}
                              activeSubTab="fixed" installments={allInstallments}
                              onEditFixedDefaults={() => setIsFixedDefaultsOpen(true)}
                              activeMonth={currentMonth} debts={currentMonthDebts}
                              onToggleInstallment={handleToggleInstallment} onToggleDebt={handleToggleDebt}
                              onUpdateAccount={handleUpdateAccount} />
              )}
              {activeTab === "event" && (
                  <SavingsTab data={activeData} onToggleAccount={handleToggleAccount}
                              onAddFixed={() => { setEditingFixedIdx(null); setIsFixedModalOpen(true); }}
                              onEditFixed={(idx) => { setEditingFixedIdx(idx); setIsFixedModalOpen(true); }}
                              onDeleteFixed={handleDeleteFixed} onAddEvent={() => setIsEventModalOpen(true)}
                              onDeleteEvent={handleDeleteEvent} onToggleEventPaid={handleToggleEventPaid} onUpdateSalary={handleUpdateSalary}
                              activeSubTab="event" installments={allInstallments}
                              activeMonth={currentMonth} debts={currentMonthDebts}
                              onToggleInstallment={handleToggleInstallment} onToggleDebt={handleToggleDebt}
                              onUpdateAccount={handleUpdateAccount} />
              )}
              {activeTab === "installment" && (
                  <SavingsTab data={activeData} onToggleAccount={handleToggleAccount}
                              onAddFixed={() => { setEditingFixedIdx(null); setIsFixedModalOpen(true); }}
                              onEditFixed={(idx) => { setEditingFixedIdx(idx); setIsFixedModalOpen(true); }}
                              onDeleteFixed={handleDeleteFixed} onAddEvent={() => setIsEventModalOpen(true)}
                              onDeleteEvent={handleDeleteEvent} onToggleEventPaid={handleToggleEventPaid} onUpdateSalary={handleUpdateSalary}
                              activeSubTab="installment" installments={allInstallments}
                              activeMonth={currentMonth} debts={currentMonthDebts}
                              onToggleInstallment={handleToggleInstallment} onToggleDebt={handleToggleDebt}
                              onUpdateAccount={handleUpdateAccount}
                              onAddInstallment={() => setIsInstallmentModalOpen(true)}
                              onEditInstallment={(id) => { setEditingInstallmentId(id); setIsInstallmentModalOpen(true); }}
                              onDeleteInstallment={handleDeleteInstallment}
                              onAddDebt={() => setIsDebtModalOpen(true)}
                              onEditDebt={(id) => { setEditingDebtId(id); setIsDebtModalOpen(true); }}
                              onDeleteDebt={handleDeleteDebt} />
              )}
              {activeTab === "debt" && (
                  <SavingsTab data={activeData} onToggleAccount={handleToggleAccount}
                              onAddFixed={() => { setEditingFixedIdx(null); setIsFixedModalOpen(true); }}
                              onEditFixed={(idx) => { setEditingFixedIdx(idx); setIsFixedModalOpen(true); }}
                              onDeleteFixed={handleDeleteFixed} onAddEvent={() => setIsEventModalOpen(true)}
                              onDeleteEvent={handleDeleteEvent} onToggleEventPaid={handleToggleEventPaid} onUpdateSalary={handleUpdateSalary}
                              activeSubTab="debt" installments={allInstallments}
                              activeMonth={currentMonth} debts={currentMonthDebts}
                              onToggleInstallment={handleToggleInstallment} onToggleDebt={handleToggleDebt}
                              onUpdateAccount={handleUpdateAccount}
                              onAddInstallment={() => setIsInstallmentModalOpen(true)}
                              onEditInstallment={(id) => { setEditingInstallmentId(id); setIsInstallmentModalOpen(true); }}
                              onDeleteInstallment={handleDeleteInstallment}
                              onAddDebt={() => setIsDebtModalOpen(true)}
                              onEditDebt={(id) => { setEditingDebtId(id); setIsDebtModalOpen(true); }}
                              onDeleteDebt={handleDeleteDebt} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <ExpenseModal
            isOpen={isExpenseModalOpen}
            onClose={() => { setIsExpenseModalOpen(false); setEditingExpenseIdx(null); }}
            onSave={handleSaveExpense}
            initialItem={editingExpenseIdx !== null ? activeData.expenses[editingExpenseIdx] : null}
            defaultMonthStr={currentMonth}
            pastNames={[...new Set(Object.values(budgetState).flatMap(md => (md.expenses || []).map(e => e.name)))].sort()}
        />
        <FixedModal
            isOpen={isFixedModalOpen}
            onClose={() => { setIsFixedModalOpen(false); setEditingFixedIdx(null); }}
            onSave={handleSaveFixed}
            initialItem={editingFixedIdx !== null ? activeData.fixed[editingFixedIdx] : null}
            editingIdx={editingFixedIdx}
        />
        <FixedDefaultsModal
            isOpen={isFixedDefaultsOpen}
            onClose={() => setIsFixedDefaultsOpen(false)}
            onSave={handleSaveFixedDefaults}
            defaults={fixedDefaults}
            currentFixed={activeData.fixed || []}
            futureMonthLabels={futureMonths.map(getShortMonthLabel)}
        />
        <MonthModal isOpen={isMonthModalOpen} onClose={() => setIsMonthModalOpen(false)} onSave={handleSaveMonth} />
        <CycleModal
            isOpen={isCycleModalOpen}
            onClose={() => { setIsCycleModalOpen(false); setEditingCycleIdx(null); }}
            onSave={handleSaveCycle}
            onResetAuto={handleResetCycleAuto}
            initialCycle={editingCycleIdx !== null ? (activeData?.cycles?.[editingCycleIdx] ?? null) : null}
        />
        <EventModal isOpen={isEventModalOpen} onClose={() => setIsEventModalOpen(false)} onSave={handleSaveEvent} />
        <IncomeModal
            isOpen={isIncomeModalOpen}
            onClose={() => { setIsIncomeModalOpen(false); setEditingIncomeId(null); }}
            onSave={handleSaveIncome}
            cycles={activeData.cycles}
            initialItem={editingIncomeId !== null ? (activeData.incomes || []).find((i) => i.id === editingIncomeId) || null : null}
        />
        <InstallmentModal
            isOpen={isInstallmentModalOpen}
            onClose={() => { setIsInstallmentModalOpen(false); setEditingInstallmentId(null); }}
            onSave={handleSaveInstallment}
            initialItem={editingInstallmentId !== null ? allInstallments.find((i) => i.id === editingInstallmentId) || null : null}
            defaultMonthStr={currentMonth}
            currentMonthStr={currentMonth}
        />
        <DebtModal
            isOpen={isDebtModalOpen}
            onClose={() => { setIsDebtModalOpen(false); setEditingDebtId(null); }}
            onSave={handleSaveDebt}
            initialItem={editingDebtId !== null ? currentMonthDebts.find((d) => d.id === editingDebtId) || null : null}
            defaultMonthStr={currentMonth}
        />

        {/* 햄버거 메뉴 */}
        {isHamburgerOpen && (
            <div style={{ position: "fixed", inset: 0, zIndex: 200, background: "var(--c-overlay)" }} onClick={() => setIsHamburgerOpen(false)}>
              <div style={{ position: "absolute", top: 0, right: 0, width: "72vw", maxWidth: "300px", height: "100%", background: "var(--c-card)", boxShadow: "var(--shadow-float)", display: "flex", flexDirection: "column", padding: "1.5rem 0" }} onClick={e => e.stopPropagation()}>
                <div style={{ padding: "0 1.5rem 1rem", borderBottom: "var(--hairline)", marginBottom: "0.5rem" }}>
                  <p style={{ fontSize: "var(--fs-xs)", color: "var(--c-text-faint)", fontWeight: 500 }}>메뉴</p>
                </div>
                {([
                  { label: "통계", tab: "dashboard", icon: BarChart3 },
                  { label: "고정지출", tab: "fixed", icon: Calendar },
                  { label: "경조사비", tab: "event", icon: CalendarRange },
                  { label: "할부", tab: "installment", icon: CreditCard },
                  { label: "당겨쓰기", tab: "debt", icon: HandCoins },
                ] as { label: string; tab: TabType; icon: typeof BarChart3 }[]).map(({ label, tab, icon: Icon }) => (
                    <button key={tab} onClick={() => { setActiveTab(tab); setIsHamburgerOpen(false); }}
                            style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.875rem 1.5rem", background: "none", border: "none", cursor: "pointer", fontSize: "var(--fs-sm)", color: activeTab === tab ? "var(--c-green)" : "var(--c-deepgreen)", fontWeight: activeTab === tab ? 600 : 400, textAlign: "left" }}>
                      <Icon size={16} />{label}
                    </button>
                ))}
                <div style={{ borderTop: "var(--hairline)", margin: "0.5rem 0" }} />
                <button onClick={() => { setIsMemoOpen(true); setIsHamburgerOpen(false); }}
                        style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.875rem 1.5rem", background: "none", border: "none", cursor: "pointer", fontSize: "var(--fs-sm)", color: "var(--c-deepgreen)", textAlign: "left" }}>
                  <BookOpen size={16} />이달 메모
                </button>
                <button onClick={() => setIsDark(d => !d)}
                        style={{ display: "flex", alignItems: "center", gap: "0.75rem", padding: "0.875rem 1.5rem", background: "none", border: "none", cursor: "pointer", fontSize: "var(--fs-sm)", color: "var(--c-deepgreen)", textAlign: "left" }}>
                  {isDark ? <Sun size={16} /> : <Moon size={16} />}{isDark ? "라이트모드" : "다크모드"}
                </button>
              </div>
            </div>
        )}

        {/* 하단 고정 탭바 */}
        <nav className={styles.navWrapper}>
          <div className={styles.navBar}>
            <button className={styles.tabBtn} data-active={activeTab === "overview"} onClick={() => setActiveTab("overview")}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{width:"1.25rem",height:"1.25rem"}}>
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
              </svg>
              <span className={styles.tabLabel}>홈</span>
            </button>
            <button className={styles.tabBtn} data-active={activeTab === "expenses"} onClick={() => setActiveTab("expenses")}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{width:"1.25rem",height:"1.25rem"}}>
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
              </svg>
              <span className={styles.tabLabel}>지출</span>
            </button>

            {/* 중앙 FAB */}
            <div className={styles.fabWrapper}>
              <button
                  className={styles.fabBtn}
                  title="지출 추가"
                  onClick={() => { setEditingExpenseIdx(null); setIsExpenseModalOpen(true); }}
              >
                <Plus className="h-6 w-6" />
              </button>
            </div>

            <button className={styles.tabBtn} data-active={activeTab === "savings"} onClick={() => setActiveTab("savings")}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{width:"1.25rem",height:"1.25rem"}}>
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/><path d="M12 6v6l4 2"/>
              </svg>
              <span className={styles.tabLabel}>분배</span>
            </button>
            <button className={styles.tabBtn} onClick={() => setIsHamburgerOpen(true)}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{width:"1.25rem",height:"1.25rem"}}>
                <line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
              <span className={styles.tabLabel}>더보기</span>
            </button>
          </div>
        </nav>
      </div>
  );
}