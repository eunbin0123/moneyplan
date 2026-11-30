import React, { useState, useEffect, useRef } from "react";
import { MonthData, InstallmentItem, DebtItem, PlannedExpense, ExpenseItem } from "../types";
import { BookOpen, Calendar, CalendarRange, CreditCard, HandCoins, LucideIcon, Plus, X } from "lucide-react";
import styles from "../css/OverviewTab.module.css";
import { getPayday, isSameDay } from "../utils/payday";
import { calcDebtCharge, calcFixedLivingBudget, isFixedLivingMonth, CalculatedMonth } from "../utils/budgetCalculator";
import { localDateStr } from "../utils/date";
import { useKoreanHolidays } from "../utils/holidays";

function PaydayCountdown() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const thisPay = getPayday(now.getFullYear(), now.getMonth());

  if (isSameDay(now, thisPay)) {
    return <div className={styles.paydayToday}>오늘 월급날 🎉</div>;
  }

  let target = thisPay;
  if (now.getTime() >= thisPay.getTime()) {
    const nm = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    target = getPayday(nm.getFullYear(), nm.getMonth());
  }

  const dDay = Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  return (
      <div className={styles.paydayCountdown}>
        <span style={{ fontSize: "0.6875rem", color: "var(--c-text-faint)", fontWeight: 500 }}>월급까지</span>
        <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--c-green)", fontVariantNumeric: "tabular-nums" }}>
        {dDay === 0 ? "D-DAY" : `D-${dDay}`}
      </span>
      </div>
  );
}

interface OverviewTabProps {
  data: MonthData;
  activeMonth: string;
  onEditCycle: (idx: number) => void;
  onOpenMemo: () => void;
  onOpenSavings: () => void;
  onOpenDashboard: () => void;
  onOpenTab?: (tab: "fixed" | "event" | "installment" | "debt") => void;
  installments?: InstallmentItem[];
  debts?: DebtItem[];
  rawCycles?: import('../types').BudgetCycle[];
  dayMemos?: Record<string, string>;
  onUpdateDayMemo?: (date: string, memo: string) => void;
  dayHolidays?: string[];
  onToggleDayHoliday?: (date: string) => void;
  plans?: PlannedExpense[];
  allCycles?: { month: string; start: string; end: string; label: string }[];
  onAddPlan?: (date: string, name: string, amount: number) => void;
  onDeletePlan?: (id: string) => void;
  allExpenses?: ExpenseItem[];   // 모든 달의 생활비 지출 — 달력 앞 칸(지난달 날짜) 표시용
}

// 예상 지출 표시 여부 — 기기별 보기 설정이라 localStorage에만 둔다
const PLANS_VISIBLE_KEY = "smart_budget_show_plans";
const readPlansVisible = () => {
  try { return localStorage.getItem(PLANS_VISIBLE_KEY) !== "off"; } catch { return true; }
};

export const OverviewTab: React.FC<OverviewTabProps> = ({
                                                          data, activeMonth, onEditCycle, onOpenMemo, onOpenTab,
                                                          installments = [], debts = [],
                                                          dayMemos = {}, onUpdateDayMemo,
                                                          dayHolidays = [], onToggleDayHoliday,
                                                          plans = [], allCycles = [], onAddPlan, onDeletePlan, allExpenses,
                                                        }) => {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showPlans, setShowPlans] = useState(readPlansVisible);
  const [planName, setPlanName] = useState("");
  const [planAmount, setPlanAmount] = useState("");
  const planNameRef = useRef<HTMLInputElement>(null);
  const planAmountRef = useRef<HTMLInputElement>(null);
  const togglePlans = () => {
    setShowPlans((prev) => {
      try { localStorage.setItem(PLANS_VISIBLE_KEY, prev ? "off" : "on"); } catch {}
      return !prev;
    });
  };
  const [showSpentDetail, setShowSpentDetail] = useState(false);

  const formatCurrency = (amount: number) => Math.round(amount).toLocaleString("ko-KR") + "원";
  const fmtShort = (n: number) => {
    const abs = Math.abs(n);
    if (abs >= 10000) return `${(n / 10000).toFixed(1)}만`;
    return n.toLocaleString("ko-KR");
  };

  const dlabel = (dateStr: string) => {
    const p = dateStr.split("-");
    return p.length >= 3 ? `${parseInt(p[1])}/${parseInt(p[2])}` : dateStr;
  };
  const getCleanLabel = (label: string) => label.replace(/\s*\(.*?\)\s*/g, "").trim();
  const getLevel = (pct: number) => pct >= 100 ? "over" : pct >= 80 ? "warn" : "normal";

  const monthIdx = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return y * 12 + (m - 1);
  };

  const salary = data.salary ?? 0;
  const carryFromPrevMonth = data.carryFromPrevMonth ?? 0;
  const totalIncome = (data.incomes || []).reduce((s, i) => s + i.amount, 0);
  const fixedAccountsTotal = (data.accounts || []).slice(0, -1).reduce((s, a) => s + a.amount, 0);
  const installmentChargeThisMonth = (installments || []).reduce((s, it) => {
    const start = monthIdx(it.startMonth), cur = monthIdx(activeMonth);
    if (cur < start || cur >= start + it.months) return s;
    const amount = (it.overrides && it.overrides[activeMonth] !== undefined) ? it.overrides[activeMonth] : it.monthlyAmount;
    return s + amount;
  }, 0);
  const debtChargeThisMonth = calcDebtCharge(activeMonth, debts);
  const activeInstallmentCount = (installments || []).filter((it) => {
    const start = monthIdx(it.startMonth), cur = monthIdx(activeMonth);
    return cur >= start && cur < start + it.months;
  }).length;
  const quickLinks: { key: "fixed" | "event" | "installment" | "debt"; icon: LucideIcon; label: string; sub: string }[] = [
    { key: "fixed", icon: Calendar, label: "고정지출", sub: `${(data.fixed || []).length}건` },
    { key: "event", icon: CalendarRange, label: "경조사비", sub: `${(data.events || []).length}건` },
    { key: "installment", icon: CreditCard, label: "할부", sub: `진행 중 ${activeInstallmentCount}건` },
    { key: "debt", icon: HandCoins, label: "당겨쓰기", sub: `${(debts || []).length}건` },
  ];
  const fixedLiving = isFixedLivingMonth(activeMonth);
  const baseLivingBudget = fixedLiving
      ? calcFixedLivingBudget(debtChargeThisMonth)
      : salary > 0
          ? Math.max(0, salary - fixedAccountsTotal - installmentChargeThisMonth - debtChargeThisMonth)
          : (data.budget ?? 0);
  const livingSettled = (data as Partial<CalculatedMonth>).livingSettled ?? false;
  const effectiveMonthlyBudget = data.effectiveMonthlyBudget ?? (baseLivingBudget + carryFromPrevMonth + totalIncome);
  const totalLivingSpent = (data.expenses || [])
      .filter(e => e.checked !== false)
      .reduce((s, e) => s + (e.amount - (e.settleAmount || 0)), 0);
  const totalFixedSpent = (data.fixed || []).reduce((s, f) => s + f.amount, 0);
  const totalEventSpent = (data.events || []).reduce((s, e) => s + e.amount, 0);
  const totalCombinedSpent = totalLivingSpent + totalFixedSpent + totalEventSpent + installmentChargeThisMonth + debtChargeThisMonth;
  const remainingLiving = effectiveMonthlyBudget - totalLivingSpent;
  const livingPct = effectiveMonthlyBudget > 0 ? Math.round((totalLivingSpent / effectiveMonthlyBudget) * 100) : 0;

  const getCycleSpent = (start: string, end: string) =>
      (data.expenses || []).filter(e => e.date >= start && e.date <= end && e.checked !== false)
          .reduce((s, e) => s + (e.amount - (e.settleAmount || 0)), 0);

  const [calYear, calMonth] = activeMonth.split("-").map(Number);
  const firstDay = new Date(calYear, calMonth - 1, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();
  const todayStr = localDateStr();
  const toDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // 이번 달 월급날 + 앞 칸에 보이는 지난달 월급날
  const paydayStrs = new Set([toDateStr(getPayday(calYear, calMonth - 1)), toDateStr(getPayday(calYear, calMonth - 2))]);
  const cycleStartDates = new Set([...(data.cycles || []).map(c => c.start), ...allCycles.map(c => c.start)]);
  const publicHolidays = useKoreanHolidays(calYear);
  const manualHolidays = new Set(dayHolidays);
  const isRedDay = (dateStr: string) =>
      new Date(dateStr + "T00:00:00").getDay() === 0 || !!publicHolidays[dateStr] || manualHolidays.has(dateStr);

  // 달력 첫 주 빈칸에 들어가는 지난달 날짜들 (예: 12월 달력의 11/29, 11/30)
  const leadingDates = Array.from({ length: firstDay }, (_, i) => toDateStr(new Date(calYear, calMonth - 1, i - firstDay + 1)));

  // 지난달 날짜 칸의 지출은 다른 달 데이터에 있을 수 있어서 전체 지출에서 날짜로 찾는다
  const expensePool = allExpenses ?? data.expenses ?? [];
  const getDayExps = (dateStr: string) => expensePool.filter(e => e.date === dateStr && e.checked !== false);
  const getDayTotal = (dateStr: string) => getDayExps(dateStr).reduce((s, e) => s + (e.amount - (e.settleAmount || 0)), 0);
  const getDayPlans = (dateStr: string) => plans.filter(p => p.date === dateStr);
  // 토글 옆 합계: 선택한 날짜(없으면 오늘)가 속한 "몇 월 몇 주기"의 예상 지출만.
  // 그 날짜가 어느 주기에도 없으면 보고 있는 달 전체 합계.
  const sumBaseDate = selectedDate ?? todayStr;
  const sumCycle = allCycles.find(c => c.start <= sumBaseDate && sumBaseDate <= c.end);
  const monthPrefix = `${calYear}-${String(calMonth).padStart(2, "0")}-`;
  // 짧게 "1 | 99,600원" — 주기 번호만. 주기 밖이면 "10월 | …"
  const planSumLabel = sumCycle
      ? (getCleanLabel(sumCycle.label).match(/\d+/)?.[0] ?? getCleanLabel(sumCycle.label))
      : `${calMonth}월`;
  const planSum = plans
      .filter(p => sumCycle ? p.date >= sumCycle.start && p.date <= sumCycle.end : p.date.startsWith(monthPrefix))
      .reduce((s, p) => s + p.amount, 0);

  const submitPlan = () => {
    const amount = parseInt(planAmount, 10);
    if (!selectedDate || !planName.trim() || isNaN(amount) || amount <= 0) return;
    onAddPlan?.(selectedDate, planName.trim(), amount);
    setPlanName("");
    setPlanAmount("");
    planNameRef.current?.focus(); // 바로 다음 항목을 적을 수 있게
  };

  return (
      <div className={styles.container} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

        {/* ── 1. 날짜 + D-Day ── */}
        <div className={styles.tabHeader}>
          <div>
            <h2 className={styles.tabTitle}>
              <span style={{ fontSize: "0.65rem", color: "var(--c-text-faint)", fontWeight: 500 }}>TODAY&nbsp;</span>
              {(() => {
                const d = new Date();
                const pad = (n: number) => String(n).padStart(2, "0");
                const todayStr2 = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                const cyc = (data.cycles || []).find(c => c.start <= todayStr2 && todayStr2 <= c.end);
                return (
                    <>
                      <span>{d.getFullYear()}년 {d.getMonth() + 1}월 {d.getDate()}일</span>
                      {cyc && <span style={{ fontSize: "0.6875rem", color: "var(--c-text-muted)", fontWeight: 500 }}>· {getCleanLabel(cyc.label)}</span>}
                    </>
                );
              })()}
            </h2>
            <PaydayCountdown />
            <p onClick={() => setShowSpentDetail(true)}
               className={styles.totalSpent}
               style={{ fontSize: "var(--fs-xs)", color: "var(--c-text-faint)", marginTop: "0.375rem", cursor: "pointer", alignItems: "center", gap: "0.3rem" }}>
              총 지출&ensp;<span style={{ fontWeight: 700, color: "var(--c-red)", fontVariantNumeric: "tabular-nums" }}>{formatCurrency(totalCombinedSpent)}</span>
            </p>

            {showSpentDetail && (
                <div style={{ position: "fixed", inset: 0, zIndex: 300, background: "var(--c-overlay)", display: "flex", alignItems: "flex-end" }}
                     onClick={() => setShowSpentDetail(false)}>
                  <div style={{ width: "100%", maxWidth: "42rem", margin: "0 auto", background: "var(--c-card)", borderRadius: "var(--radius-lg) var(--radius-lg) 0 0", padding: "1.5rem 1.5rem 2.5rem" }}
                       onClick={e => e.stopPropagation()}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
                      <h3 style={{ fontSize: "var(--fs-base)", fontWeight: 700, color: "var(--c-deepgreen)" }}>이번달 총 지출</h3>
                      <button onClick={() => setShowSpentDetail(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--c-text-faint)", fontSize: "1.2rem" }}>✕</button>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                      {[
                        { label: "생활비", amount: totalLivingSpent },
                        { label: "고정지출", amount: totalFixedSpent },
                        { label: "경조사비", amount: totalEventSpent },
                        { label: "할부", amount: installmentChargeThisMonth },
                        { label: "당겨쓰기", amount: debtChargeThisMonth },
                      ].map(({ label, amount }) => (
                          <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: "var(--fs-sm)", color: "var(--c-text-muted)" }}>{label}</span>
                            <span style={{ fontSize: "var(--fs-sm)", fontWeight: amount > 0 ? 600 : 400, color: amount > 0 ? "var(--c-red)" : "var(--c-text-faint)", fontVariantNumeric: "tabular-nums" }}>
                          {amount > 0 ? `-${formatCurrency(amount)}` : "-"}
                        </span>
                          </div>
                      ))}
                      <div style={{ borderTop: "var(--hairline)", paddingTop: "0.75rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: "var(--fs-sm)", fontWeight: 700, color: "var(--c-deepgreen)" }}>합계</span>
                        <span style={{ fontSize: "var(--fs-md)", fontWeight: 700, color: "var(--c-red)", fontVariantNumeric: "tabular-nums" }}>-{formatCurrency(totalCombinedSpent)}</span>
                      </div>
                    </div>
                  </div>
                </div>
            )}
          </div>
        </div>

        {/* ── 2. 남은 생활비 예산 ── */}
        <div className={styles.cardLight}>
          <div className={styles.cardHeadRow}>
            <span className={styles.dotBlack} />
            <h3 className={styles.cardTitleBlack}>남은 생활비 예산</h3>
          </div>
          <div className={styles.specBox}>
            <div className={styles.specRow}>
              <span className={styles.specLabel}>내 예산</span>
              <span className={styles.specValue}>{formatCurrency(baseLivingBudget)}</span>
            </div>
            {carryFromPrevMonth > 0 && (
                <div className={styles.specRowCarry}>
                  <span>이월금 (+)</span>
                  <span className={styles.specValueMono}>+{formatCurrency(carryFromPrevMonth)}</span>
                </div>
            )}
            <div className={styles.specRowSubtotal}>
              <span className={styles.specLabelStrong}>사용 예산</span>
              <span className={styles.specValue}>{formatCurrency(effectiveMonthlyBudget)}</span>
            </div>
            <div className={styles.specRow}>
              <span className={styles.specLabel}>지출 (-)</span>
              <span className={styles.specValue}>{formatCurrency(totalLivingSpent)}</span>
            </div>
            <div className={styles.specRowTotal}>
              <span className={styles.specRowTotalLabel}>남은 생활비</span>
              <span className={styles.remainAmount} data-negative={remainingLiving < 0}>
              {formatCurrency(remainingLiving)}
            </span>
            </div>
            {fixedLiving && remainingLiving > 0 && (
                <div className={styles.specRowCarry}>
                  <span>{livingSettled ? "비상금으로 전환됨" : "월말 비상금 전환 예정"}</span>
                  <span className={styles.specValueMono}>+{formatCurrency(remainingLiving)}</span>
                </div>
            )}
          </div>
          <div className={styles.progressWrap}>
            <div className={styles.progressLabelRow}>
              <span>소진율</span>
              <span className={styles.specValueMono}>{livingPct}%</span>
            </div>
            <div className={styles.progressTrack}>
              <div className={styles.progressFill} data-level={getLevel(livingPct)} style={{ width: `${Math.min(livingPct, 100)}%` }} />
            </div>
          </div>
        </div>

        {/* ── 3. 주기별 예산 잔액 ── */}
        <div className={styles.cardLight}>
          <div className={styles.cardHeadRow}>
            <span className={styles.dotBlack} />
            <h3 className={styles.cardTitleBlack}>주기별 예산 잔액</h3>
          </div>
          <div className={styles.specBox}>
            {(data.cycles || []).map((c, idx) => {
              const spent = getCycleSpent(c.start, c.end);
              const carryIn = c.carryIn ?? 0;
              const incomeAmount = (c as any).incomeAmount ?? 0;
              const usedBudget = c.budget + carryIn + incomeAmount;
              const bal = usedBudget - spent;
              const pct = usedBudget > 0 ? Math.round((spent / usedBudget) * 100) : 0;
              const isCurrentCycle = todayStr >= c.start && todayStr <= c.end;
              return (
                  <div key={idx} className={styles.cycleItem} data-current={isCurrentCycle}>
                    <div className={styles.cycleTopRow}>
                      <div className={styles.cycleTopLeft}>
                        <span className={styles.cycleLabel}>{getCleanLabel(c.label)}</span>
                        <span className={styles.cycleDate}>({dlabel(c.start)} ~ {dlabel(c.end)})</span>
                        <button onClick={() => onEditCycle(idx)} className={styles.cycleEditBtn}>수정</button>
                      </div>
                      <span className={styles.cycleBalance} data-negative={bal < 0}>
                    {bal < 0 ? "-" : ""}{formatCurrency(Math.abs(bal))}
                  </span>
                    </div>
                    <div className={styles.cycleBarTrack}>
                      <div className={styles.cycleBarFill} data-level={getLevel(pct)} style={{ width: `${Math.min(pct, 100)}%` }} />
                    </div>
                    <div className={styles.cycleStats}>
                      <span>내 예산 <span className={styles.cycleStatStrong}>{formatCurrency(c.budget)}</span></span>
                      {incomeAmount > 0 && <span>수입 <span className={styles.cycleStatIncome}>+{formatCurrency(incomeAmount)}</span></span>}
                      {carryIn > 0 && <span>잔액 <span className={styles.cycleStatCarry} data-positive={true}>+{formatCurrency(carryIn)}</span></span>}
                      {carryIn < 0 && <span>초과 <span className={styles.cycleStatCarry} data-negative={true}>-{formatCurrency(-carryIn)}</span></span>}
                      <span>지출 <span className={styles.cycleStatStrong}>-{formatCurrency(spent)}</span></span>
                    </div>
                  </div>
              );
            })}
          </div>
        </div>

        {/* ── 4. 달력 ── */}
        <div className={styles.cardLight}>
          <div className={styles.cardHeadRow}>
            <span className={styles.dotBlack} />
            <h3 className={styles.cardTitleBlack}>{calYear}년 {calMonth}월</h3>
            {onAddPlan && (
                <button type="button" role="switch" aria-checked={showPlans} onClick={togglePlans} className={styles.planToggle} data-on={showPlans}>
                  예상 지출{showPlans && planSum > 0 && <span className={styles.planToggleSum} title={sumCycle ? `${parseInt(sumCycle.month.split("-")[1], 10)}월 ${getCleanLabel(sumCycle.label)} 예상 지출` : undefined}>{planSumLabel} | {planSum.toLocaleString("ko-KR")}원</span>}
                  <span className={styles.planSwitch}><span className={styles.planSwitchKnob} /></span>
                </button>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", marginTop: "0.75rem" }}>
            {["일","월","화","수","목","금","토"].map(d => (
                <div key={d} style={{ textAlign: "center", fontSize: "0.65rem", color: "var(--c-text-faint)", fontWeight: 500, padding: "0.3rem 0" }}>{d}</div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
            {[...leadingDates, ...Array.from({ length: daysInMonth }, (_, i) => `${monthPrefix}${String(i + 1).padStart(2, "0")}`)].map(dateStr => {
              const day = parseInt(dateStr.slice(8), 10);
              const isOtherMonth = !dateStr.startsWith(monthPrefix);
              const dayExps = getDayExps(dateStr);
              const total = getDayTotal(dateStr);
              const isToday = dateStr === todayStr;
              const isSelected = selectedDate === dateStr;
              const isPayday = paydayStrs.has(dateStr);
              const isCycleStart = cycleStartDates.has(dateStr) && !isPayday;
              const isRed = isRedDay(dateStr);
              const planTotal = showPlans ? getDayPlans(dateStr).reduce((s, p) => s + p.amount, 0) : 0;
              return (
                  <div key={dateStr}
                       onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                       style={{
                         height: "96px", padding: "5px 4px", cursor: "pointer",
                         background: isSelected ? "var(--c-income-bg)" : isToday ? "var(--c-today-bg)" : "transparent",
                         borderBottom: "1px solid var(--c-bg-muted)",
                         display: "flex", flexDirection: "column", overflow: "hidden",
                       }}
                  >
                    {/* 상단: 날짜 + 건수 */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: isToday ? 700 : 400, color: isRed ? "var(--c-holiday)" : isToday || isSelected ? "var(--c-green)" : "var(--c-deepgreen)", textDecoration: isRed && (isToday || isSelected) ? "underline" : "none", lineHeight: 1, opacity: isOtherMonth && !isToday && !isSelected ? 0.45 : 1 }}>{day}</div>
                      {dayExps.length > 0 && <div style={{ fontSize: "0.48rem", color: "var(--c-text-faint)", lineHeight: 1 }}>{dayExps.length}건</div>}
                    </div>
                    {/* 중간: 뱃지 + 금액 */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px", marginTop: "2px" }}>
                      {isPayday && (
                          <div style={{ display: "inline-flex", alignItems: "center", fontSize: "0.42rem", background: "var(--c-green)", color: "#fff", borderRadius: "3px", padding: "1px 2px", lineHeight: 1, fontWeight: 700 }}>💰월급</div>
                      )}
                      {isCycleStart && (
                          <div style={{ display: "inline-flex", alignItems: "center", fontSize: "0.42rem", background: "var(--c-tint-green)", color: "var(--c-income)", borderRadius: "3px", padding: "1px 2px", lineHeight: 1, fontWeight: 700, border: "1px solid var(--c-income-border)" }}>💸 리필</div>
                      )}
                      {total > 0 && <div style={{ fontSize: "0.6rem", color: "var(--c-red)", fontWeight: 700, lineHeight: 1 }}>-{fmtShort(total)}</div>}
                      {planTotal > 0 && <div className={styles.planCellAmount} title="예상 지출">{planTotal.toLocaleString("ko-KR")}</div>}
                    </div>
                    {/* 하단: 메모 (flex 1로 밀어서 아래 붙이기) */}
                    <div style={{ flex: 1 }} />
                    {dayMemos[dateStr] && (
                        <div style={{ fontSize: "0.48rem", color: "var(--c-purple)", lineHeight: 1.4, overflow: "hidden" }}>
                          {dayMemos[dateStr].split("\n").slice(0, 3).map((line, i) => (
                              <div key={i} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{line}</div>
                          ))}
                        </div>
                    )}
                  </div>
              );
            })}
          </div>

          {selectedDate && (
              <div style={{ marginTop: "0.75rem", borderTop: "var(--hairline)", paddingTop: "0.75rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                  <div style={{ fontSize: "var(--fs-sm)", fontWeight: 600, color: isRedDay(selectedDate) ? "var(--c-holiday)" : "var(--c-deepgreen)" }}>
                    {selectedDate.slice(5).replace("-", "/")}
                    {publicHolidays[selectedDate] && (
                        <span style={{ marginLeft: "0.4rem", fontSize: "var(--fs-xs)", fontWeight: 500 }}>{publicHolidays[selectedDate]}</span>
                    )}
                  </div>
                  {onToggleDayHoliday && (() => {
                    const on = manualHolidays.has(selectedDate);
                    return (
                        <button
                            type="button" role="switch" aria-checked={on}
                            onClick={() => onToggleDayHoliday(selectedDate)}
                            style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "var(--fs-xs)", color: on ? "var(--c-holiday)" : "var(--c-text-faint)", fontWeight: 600 }}
                        >
                          휴일
                          <span style={{ position: "relative", width: "28px", height: "16px", borderRadius: "8px", background: on ? "var(--c-holiday)" : "var(--c-bg-muted)", transition: "background 0.15s" }}>
                            <span style={{ position: "absolute", top: "2px", left: on ? "14px" : "2px", width: "12px", height: "12px", borderRadius: "50%", background: "#fff", transition: "left 0.15s" }} />
                          </span>
                        </button>
                    );
                  })()}
                </div>
                <textarea
                    key={selectedDate} placeholder="날짜 메모... (여러 줄 입력 가능)"
                    defaultValue={dayMemos[selectedDate] || ""}
                    onBlur={e => onUpdateDayMemo?.(selectedDate, e.target.value)}
                    rows={2}
                    style={{ width: "100%", fontSize: "var(--fs-xs)", padding: "0.4rem 0.6rem", borderRadius: "6px", border: "var(--border-base)", background: "var(--c-bg-soft)", color: "var(--c-deepgreen)", outline: "none", boxSizing: "border-box", marginBottom: "0.5rem", resize: "none", lineHeight: 1.5, fontFamily: "inherit" }}
                />
                {getDayExps(selectedDate).length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
                      {getDayExps(selectedDate).map((e, i) => (
                          <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--fs-xs)", color: "var(--c-deepgreen)" }}>
                            <span>{e.name}{e.memo && <span style={{ color: "var(--c-text-faint)", marginLeft: "0.3rem" }}>{e.memo}</span>}</span>
                            <span style={{ color: "var(--c-red)", fontWeight: 600 }}>-{formatCurrency(e.amount - (e.settleAmount || 0))}</span>
                          </div>
                      ))}
                    </div>
                )}
                {showPlans && onAddPlan && (
                    <div className={styles.planSection}>
                      <div className={styles.planSectionTitle}>예상 지출</div>
                      {getDayPlans(selectedDate).map(p => (
                          <div key={p.id} className={styles.planRow}>
                            <span>{p.name}</span>
                            <span className={styles.planRowRight}>
                              ~{formatCurrency(p.amount)}
                              <button type="button" onClick={() => onDeletePlan?.(p.id)} className={styles.planDelete} aria-label="예상 지출 삭제">
                                <X size={12} />
                              </button>
                            </span>
                          </div>
                      ))}
                      <form className={styles.planForm} onSubmit={e => { e.preventDefault(); submitPlan(); }}>
                        <input ref={planNameRef} value={planName} onChange={e => setPlanName(e.target.value)} placeholder="예: 친구 생일 저녁" className={styles.planInput}
                               enterKeyHint="next"
                               onKeyDown={e => {
                                 // 내용 칸에서 엔터 → 금액이 비어 있으면 금액 칸으로 이동
                                 if (e.key === "Enter" && !e.nativeEvent.isComposing && !planAmount) { e.preventDefault(); planAmountRef.current?.focus(); }
                               }} />
                        <input ref={planAmountRef} value={planAmount} onChange={e => setPlanAmount(e.target.value)} placeholder="금액" type="number" min="1" inputMode="numeric" className={styles.planInputAmount} enterKeyHint="done" />
                        <button type="submit" className={styles.planAddBtn} aria-label="예상 지출 추가"><Plus size={14} /></button>
                      </form>
                    </div>
                )}
              </div>
          )}
        </div>

        {/* ── 바로가기 (고정지출/경조사비/할부/당겨쓰기) ── */}
        <div className={styles.cardLight}>
          <div className={styles.cardHeadRow}>
            <span className={styles.dotBlack} />
            <h3 className={styles.cardTitleBlack}>바로가기</h3>
          </div>
          <div className={styles.quickList}>
            {quickLinks.map((q) => (
                <button key={q.key} type="button" className={styles.quickRow} onClick={() => onOpenTab && onOpenTab(q.key)}>
                  <span className={styles.quickIcon}><q.icon size={15} /></span>
                  <span className={styles.quickLabel}>{q.label}</span>
                  <span className={styles.quickSub}>{q.sub}</span>
                  <span className={styles.quickChevron}>›</span>
                </button>
            ))}
          </div>
        </div>

        {/* 메모 카드 */}
        {data.memo && data.memo.trim() && (
            <div className={styles.memoCard}>
              <div className={styles.memoHeader}>
                <h3 className={styles.memoTitle}>
                  <BookOpen className={styles.memoIcon} /> 이번 달 주요 메모
                </h3>
                <button onClick={onOpenMemo} className={styles.memoEditBtn}>상세 편집 →</button>
              </div>
              <div className={styles.memoBody}>
                {data.memo.split("\n").map((line, i) => line.startsWith("✓ ")
                    ? <div key={i} className={styles.memoDone}>{line.slice(2)}</div>
                    : <div key={i}>{line || "\u00a0"}</div>)}
              </div>
            </div>
        )}

      </div>
  );
};