import React, { useState, useEffect } from "react";
import { X, HelpCircle, Save, Plus, Trash2 } from "lucide-react";
import { ExpenseItem, FixedExpense, BudgetCycle, EventExpense, IncomeItem, InstallmentItem, DebtItem } from "../types";
import styles from "../css/Modals.module.css";
import { localMonthStr } from "../utils/date";
import { getPayday } from "../utils/payday";

// ==========================================
// 1. EXPENSE ADD / EDIT MODAL
// ==========================================
interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: ExpenseItem) => void;
  initialItem?: ExpenseItem | null;
  defaultMonthStr?: string;
  pastNames?: string[];
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
                                                            isOpen,
                                                            onClose,
                                                            onSave,
                                                            pastNames = [],
                                                            initialItem,
                                                            defaultMonthStr,
                                                          }) => {
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [expMemo, setExpMemo] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestions = name.trim().length > 0 ? (pastNames || []).filter(n => n.toLowerCase().includes(name.toLowerCase()) && n !== name).slice(0, 5) : [];
  const [amount, setAmount] = useState("");
  const [settle, setSettle] = useState("");
  const [splitCount, setSplitCount] = useState<number | null>(null);

  useEffect(() => {
    if (initialItem) {
      setDate(initialItem.date);
      setName(initialItem.name);
      setAmount(String(initialItem.amount));
      setSettle(initialItem.settleAmount ? String(initialItem.settleAmount) : "");
      setExpMemo(initialItem.memo || "");
      setSplitCount(null);
    } else {
      const today = new Date();
      const yr = today.getFullYear();
      const mo = String(today.getMonth() + 1).padStart(2, "0");
      const dy = String(today.getDate()).padStart(2, "0");
      const todayStr = `${yr}-${mo}-${dy}`;

      if (defaultMonthStr) {
        // 가계부 달의 기간은 "지난달 월급날 ~ 이번 달 월급날 전날" (예: 12월 = 11/30 ~ 12/30)
        // 오늘이 그 기간 안이면 오늘, 아니면 그 달의 첫날(지난달 월급날)로 둔다
        const [y, m] = defaultMonthStr.split("-").map(Number);
        const toStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const start = toStr(getPayday(y, m - 2));
        const endDate = getPayday(y, m - 1);
        endDate.setDate(endDate.getDate() - 1);
        const end = toStr(endDate);
        setDate(todayStr >= start && todayStr <= end ? todayStr : start);
      } else {
        setDate(todayStr);
      }
      setName("");
      setAmount("");
      setSettle("");
      setExpMemo("");
      setSplitCount(null);
    }
  }, [initialItem, isOpen, defaultMonthStr]);

  const amtNum = parseInt(amount, 10) || 0;
  const settleNum = parseInt(settle, 10) || 0;

  useEffect(() => {
    if (splitCount && amtNum > 0) {
      const myShare = Math.round(amtNum / splitCount);
      setSettle(String(amtNum - myShare));
    }
  }, [amount, splitCount]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !name.trim() || amtNum <= 0) return;
    if (settleNum > amtNum) {
      alert("정산받을 금액은 전체 금액보다 클 수 없어요.");
      return;
    }
    onSave({
      date,
      name: name.trim(),
      memo: expMemo.trim() || undefined,
      amount: amtNum,
      settleAmount: settleNum > 0 ? settleNum : undefined,
      editable: true,
      checked: initialItem ? initialItem.checked : false,
      paid: initialItem ? initialItem.paid : false,
    });
    onClose();
  };

  return (
      <div className={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} onTouchMove={(e) => e.stopPropagation()}>
        <div className={`${styles.panel} `} onClick={(e) => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>
              {initialItem ? "지출 수정" : "지출 추가"}
            </h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div>
              <label className={styles.label}>날짜</label>
              <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={styles.inputMonoNative}
                  style={{ fontSize: "16px" }}
              />
            </div>

            <div>
              <label className={styles.label}>항목명</label>
              <div style={{ position: "relative" }}>
                <input
                    type="text"
                    required
                    placeholder="예: 다이소, 커피 등"
                    value={name}
                    onChange={(e) => { setName(e.target.value); setShowSuggestions(true); }}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                    inputMode="text"
                    lang="ko"
                    autoComplete="off"
                    className={styles.input}
                />
                {showSuggestions && suggestions.length > 0 && (
                    <ul style={{
                      position: "absolute", top: "100%", left: 0, right: 0, zIndex: 100,
                      background: "var(--c-card)", border: "var(--border-base)",
                      borderRadius: "var(--radius-sm)", boxShadow: "var(--shadow-card)",
                      margin: "0.25rem 0 0", padding: 0, listStyle: "none", overflow: "hidden"
                    }}>
                      {suggestions.map((s, i) => (
                          <li key={i}
                              onMouseDown={() => { setName(s); setShowSuggestions(false); }}
                              style={{
                                padding: "0.6rem 1rem", fontSize: "var(--fs-sm)",
                                cursor: "pointer", color: "var(--c-deepgreen)",
                                borderBottom: "var(--hairline)"
                              }}
                              onMouseEnter={e => (e.currentTarget.style.background = "var(--c-bg-soft)")}
                              onMouseLeave={e => (e.currentTarget.style.background = "")}
                          >{s}</li>
                      ))}
                    </ul>
                )}
              </div>
            </div>

            <div>
              <label className={styles.label}>금액</label>
              <input
                  type="number"
                  required
                  min="1"
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={styles.inputMono}
              />
            </div>

            <div>
              <label className={styles.label}>메모 <span className={styles.labelOptional}>(선택)</span></label>
              <input
                  type="text"
                  placeholder="메모 추가"
                  value={expMemo}
                  onChange={(e) => setExpMemo(e.target.value)}
                  className={styles.input}
              />
            </div>

            <div>
              <label className={styles.label}>
                정산받을 금액 <span className={styles.labelOptional}>(친구 몫 · 선택)</span>
              </label>
              <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem" }}>
                {[2, 3, 4, 5].map(n => (
                    <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setSplitCount(n);
                          const myShare = Math.round(amtNum / n);
                          setSettle(String(amtNum - myShare));
                        }}
                        style={{
                          flex: 1, padding: "0.4rem 0", borderRadius: "var(--radius-sm)",
                          border: splitCount === n ? "1.5px solid var(--c-green)" : "var(--border-base)",
                          background: splitCount === n ? "var(--c-tint-green)" : "var(--c-card)",
                          color: splitCount === n ? "var(--c-green)" : "var(--c-text-muted)",
                          fontSize: "var(--fs-xs)", fontWeight: 600, cursor: "pointer"
                        }}
                    >1/{n}</button>
                ))}
                <button
                    type="button"
                    onClick={() => { setSplitCount(null); setSettle(""); }}
                    style={{
                      flex: 1, padding: "0.4rem 0", borderRadius: "var(--radius-sm)",
                      border: "var(--border-base)", background: "var(--c-card)",
                      color: "var(--c-text-faint)", fontSize: "var(--fs-xs)", cursor: "pointer"
                    }}
                >직접</button>
              </div>
              <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={settle}
                  onChange={(e) => { setSplitCount(null); setSettle(e.target.value); }}
                  className={styles.inputMono}
              />
              {settleNum > 0 && amtNum > 0 && (
                  <p className={styles.settlePreview}>
                    카드 {amtNum.toLocaleString("ko-KR")}원 · 정산 {settleNum.toLocaleString("ko-KR")}원 → <span className={styles.settlePreviewHighlight}>내 몫 {(amtNum - settleNum).toLocaleString("ko-KR")}원</span>
                  </p>
              )}
            </div>

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                <Save className={styles.btnIcon} /> 저장
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};


// ==========================================
// 2. FIXED EXPENSE ADD MODAL
// ==========================================
interface FixedModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: FixedExpense) => void;
  initialItem?: FixedExpense | null;
  editingIdx?: number | null;
}

export const FixedModal: React.FC<FixedModalProps> = ({ isOpen, onClose, onSave, initialItem, editingIdx }) => {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState("");

  useEffect(() => {
    if (isOpen) {
      if (initialItem) {
        setName(initialItem.name);
        setAmount(String(initialItem.amount));
        setDay(initialItem.day ? initialItem.day.replace(/[^0-9]/g, "") : "");
      } else {
        setName("");
        setAmount("");
        setDay("");
      }
    }
  }, [isOpen, initialItem]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amtNum = parseInt(amount, 10);
    if (!name.trim() || isNaN(amtNum) || amtNum <= 0) return;
    onSave({
      name: name.trim(),
      amount: amtNum,
      day: day ? `매달 ${day}일` : "날짜 미정",
    });
    onClose();
  };

  return (
      <div className={styles.overlay}>
        <div className={`${styles.panel} `}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>{initialItem ? "고정 지출 수정" : "고정 지출 추가"}</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div>
              <label className={styles.label}>지출 명칭</label>
              <input
                  type="text"
                  required
                  placeholder="예: 통신비, 유튜브 구독, 피트니스 등"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={styles.input}
              />
            </div>

            <div>
              <label className={styles.label}>금액</label>
              <input
                  type="number"
                  required
                  min="1"
                  placeholder="예: 55000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={styles.inputMono}
              />
            </div>

            <div>
              <label className={styles.label}>매월 출금일</label>
              <input
                  type="number"
                  min="1"
                  max="31"
                  placeholder="예: 25"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  className={styles.inputMono}
              />
              <span className={styles.hintSlate}>※ 빈칸 설정 시 &apos;날짜 미정&apos;으로 지정.</span>
            </div>

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                저장
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};


// ==========================================
// 2-1. FIXED DEFAULTS MODAL — 새 달에 들어갈 고정지출 기본 목록 편집
// ==========================================
interface FixedDefaultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (items: FixedExpense[], applyToFuture: boolean) => void;
  defaults: FixedExpense[];
  currentFixed: FixedExpense[];   // "이번 달 목록 불러오기"용
  futureMonthLabels: string[];    // 이미 만들어진 다음 달들 (예: ["11월", "12월"])
}

type FixedDraft = { name: string; amount: string; day: string };

const toDraft = (items: FixedExpense[]): FixedDraft[] =>
    items.map(f => ({ name: f.name, amount: String(f.amount), day: f.day ? f.day.replace(/[^0-9]/g, "") : "" }));

export const FixedDefaultsModal: React.FC<FixedDefaultsModalProps> = ({ isOpen, onClose, onSave, defaults, currentFixed, futureMonthLabels }) => {
  const [rows, setRows] = useState<FixedDraft[]>([]);
  const [applyToFuture, setApplyToFuture] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRows(toDraft(defaults));
      setApplyToFuture(false);
    }
  }, [isOpen, defaults]);

  if (!isOpen) return null;

  const updateRow = (idx: number, patch: Partial<FixedDraft>) =>
      setRows(prev => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const total = rows.reduce((sum, r) => sum + (parseInt(r.amount, 10) || 0), 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const items: FixedExpense[] = rows
        .map(r => ({ name: r.name.trim(), amount: parseInt(r.amount, 10), day: r.day }))
        .filter(r => r.name && !isNaN(r.amount) && r.amount > 0)
        .map(r => ({ name: r.name, amount: r.amount, day: r.day ? `매달 ${r.day}일` : "날짜 미정" }));
    onSave(items, applyToFuture);
    onClose();
  };

  return (
      <div className={styles.overlay}>
        <div className={styles.panel}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>고정 지출 기본값</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <p className={styles.debtNotice}>새 달을 만들 때 이 목록이 고정 지출로 들어가요.</p>

            <div>
              <div className={styles.defaultsHead}>
                <span>명칭</span><span>금액</span><span>출금일</span><span />
              </div>
              <div className={styles.defaultsList}>
                {rows.map((r, idx) => (
                    <div key={idx} className={styles.defaultsRow}>
                      <input type="text" placeholder="예: 통신비" value={r.name}
                             onChange={e => updateRow(idx, { name: e.target.value })}
                             className={styles.inputMonoTight} />
                      <input type="number" min="1" placeholder="금액" value={r.amount}
                             onChange={e => updateRow(idx, { amount: e.target.value })}
                             className={styles.inputMonoTight} />
                      <input type="number" min="1" max="31" placeholder="일" value={r.day}
                             onChange={e => updateRow(idx, { day: e.target.value })}
                             className={styles.inputMonoTight} />
                      <button type="button" className={styles.defaultsDelete}
                              onClick={() => setRows(prev => prev.filter((_, i) => i !== idx))}
                              aria-label="삭제">
                        <Trash2 className={styles.btnIcon} />
                      </button>
                    </div>
                ))}
                {rows.length === 0 && <p className={styles.hintSlate}>기본 고정 지출이 없어요.</p>}
              </div>

              <div className={styles.defaultsTools}>
                <button type="button" className={styles.defaultsAdd}
                        onClick={() => setRows(prev => [...prev, { name: "", amount: "", day: "" }])}>
                  <Plus className={styles.btnIcon} /> 항목 추가
                </button>
                <button type="button" className={styles.revertBtn}
                        onClick={() => setRows(toDraft(currentFixed))}>
                  이번 달 목록 불러오기
                </button>
              </div>
              <p className={styles.settlePreview}>
                합계 <span className={styles.settlePreviewHighlight}>{total.toLocaleString()}원</span>
              </p>
            </div>

            {futureMonthLabels.length > 0 && (
                <label className={styles.refillCheck}>
                  <input type="checkbox" checked={applyToFuture} onChange={e => setApplyToFuture(e.target.checked)} />
                  이미 만들어진 {futureMonthLabels.join("·")}에도 적용
                </label>
            )}

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={styles.btnCancel}>취소</button>
              <button type="submit" className={styles.btnSave}>저장</button>
            </div>
          </form>
        </div>
      </div>
  );
};

// ==========================================
// 3. MONTH ADD MODAL
// ==========================================
interface MonthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (year: number, month: number, budget: number) => void;
}

export const MonthModal: React.FC<MonthModalProps> = ({ isOpen, onClose, onSave }) => {
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [budget, setBudget] = useState("600000");

  useEffect(() => {
    if (isOpen) {
      const today = new Date();
      setYear(String(today.getFullYear()));
      setMonth(String(today.getMonth() + 2 > 12 ? 1 : today.getMonth() + 2));
      setBudget("600000");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const yrNum = parseInt(year, 10);
    const moNum = parseInt(month, 10);
    const bgNum = parseInt(budget, 10) || 600000;
    if (isNaN(yrNum) || isNaN(moNum) || moNum < 1 || moNum > 12) return;
    onSave(yrNum, moNum, bgNum);
    onClose();
  };

  return (
      <div className={styles.overlay}>
        <div className={`${styles.panel} `}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>새로운 지출월 추가</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.grid2}>
              <div>
                <label className={styles.label}>연도</label>
                <input
                    type="number"
                    required
                    min="2020"
                    max="2099"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className={styles.inputMono}
                />
              </div>
              <div>
                <label className={styles.label}>월</label>
                <input
                    type="number"
                    required
                    min="1"
                    max="12"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className={styles.inputMono}
                />
              </div>
            </div>

            <div>
              <label className={styles.label}>생활비 총예산</label>
              <input
                  type="number"
                  required
                  min="0"
                  placeholder="600000"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className={styles.inputMono}
              />
            </div>

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                추가하기
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};


// ==========================================
// 4. BUDGET CYCLE EDIT MODAL
// ==========================================
interface CycleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (cycle: BudgetCycle) => void;
  onResetAuto: () => void;
  initialCycle: BudgetCycle | null;
}

export const CycleModal: React.FC<CycleModalProps> = ({
                                                        isOpen,
                                                        onClose,
                                                        onSave,
                                                        onResetAuto,
                                                        initialCycle,
                                                      }) => {
  const [label, setLabel] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [budget, setBudget] = useState("");

  const getCleanLabel = (val: string) => {
    return val.replace(/\s*\(.*?\)\s*/g, "").trim();
  };

  useEffect(() => {
    if (initialCycle) {
      setLabel(getCleanLabel(initialCycle.label));
      setStart(initialCycle.start);
      setEnd(initialCycle.end);
      setBudget(String(initialCycle.budget));
    }
  }, [initialCycle, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bgNum = parseInt(budget, 10);
    if (!label.trim() || !start || !end || isNaN(bgNum) || bgNum < 0) return;
    onSave({
      label: label.trim(),
      start,
      end,
      budget: bgNum,
    });
    onClose();
  };

  return (
      <div className={styles.overlay}>
        <div className={`${styles.panel} `}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>소비 주기 설정 변경</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div>
              <label className={styles.label}>주기 구분 명칭</label>
              <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className={styles.input}
              />
            </div>

            <div className={styles.grid2}>
              <div>
                <label className={styles.label}>시작</label>
                <input
                    type="date"
                    required
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className={styles.inputMonoTight}
                />
              </div>
              <div>
                <label className={styles.label}>종료</label>
                <input
                    type="date"
                    required
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className={styles.inputMonoTight}
                />
              </div>
            </div>

            <div>
              <label className={styles.label}>주기 배정 예산</label>
              <input
                  type="number"
                  required
                  min="0"
                  placeholder="0"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className={styles.inputMono}
              />
              {initialCycle?.manual && (
                  <>
                    <span className={styles.hintSlate}>직접 수정한 금액으로 고정되어 있어요.</span>
                    <button type="button" onClick={() => { onResetAuto(); onClose(); }} className={styles.revertBtn}>
                      자동 배분으로 되돌리기
                    </button>
                  </>
              )}
            </div>

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                저장
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};


// ==========================================
// 5. FAMILY/SPECIAL EVENT EXPENSE ADD MODAL
// ==========================================
interface EventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: EventExpense) => void;
}

export const EventModal: React.FC<EventModalProps> = ({ isOpen, onClose, onSave }) => {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [postpaid, setPostpaid] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setAmount("");
      setPostpaid(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amtNum = parseInt(amount, 10);
    if (!name.trim() || isNaN(amtNum) || amtNum <= 0) return;
    onSave({
      name: name.trim(),
      amount: amtNum,
      ...(postpaid ? { postpaid: true, paid: false } : {}),
    });
    onClose();
  };

  return (
      <div className={styles.overlay}>
        <div className={`${styles.panel} `}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>경조사비 추가</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div>
              <label className={styles.label}>경조사명</label>
              <input
                  type="text"
                  required
                  placeholder="예: 어버이날 용돈, 지인 결혼식 등"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={styles.input}
              />
            </div>

            <div>
              <label className={styles.label}>금액</label>
              <input
                  type="number"
                  required
                  min="1"
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={styles.inputMono}
              />
            </div>

            <div>
              <label className={styles.label}>결제 방식</label>
              <div className={styles.payTypeRow}>
                {([false, true] as const).map((v) => (
                    <button key={String(v)} type="button" onClick={() => setPostpaid(v)}
                            className={styles.cycleSelectBtn} data-active={postpaid === v}>
                      {v ? "후불" : "선불"}
                    </button>
                ))}
              </div>
              {postpaid && <p className={styles.hintSlate}>결제 완료로 바꾸기 전까지 지출 탭 미결제 금액에 포함돼요.</p>}
            </div>

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                <Save className={styles.btnIcon} /> 저장
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};

// ===================== INCOME MODAL =====================
interface IncomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: IncomeItem) => void;
  cycles: { label: string }[];
  initialItem?: IncomeItem | null;
}

export const IncomeModal: React.FC<IncomeModalProps> = ({ isOpen, onClose, onSave, cycles, initialItem }) => {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [cycleIdx, setCycleIdx] = useState(0);

  useEffect(() => {
    if (isOpen) {
      if (initialItem) {
        setName(initialItem.name);
        setAmount(String(initialItem.amount));
        setCycleIdx(initialItem.cycleIdx);
      } else {
        setName("");
        setAmount("");
        setCycleIdx(0);
      }
    }
  }, [isOpen, initialItem]);

  const handleSave = () => {
    const amt = parseInt(amount.replace(/,/g, ""), 10);
    if (!name.trim() || isNaN(amt) || amt <= 0) return;
    onSave({
      id: initialItem?.id || Date.now().toString(),
      name: name.trim(),
      amount: amt,
      cycleIdx,
    });
    onClose();
  };

  if (!isOpen) return null;

  const getCleanLabel = (label: string) => label.replace(/\s*\(.*?\)\s*/g, "").trim();

  return (
      <div className={styles.overlay} onClick={onClose}>
        <div className={`${styles.panelFlush} `} onClick={(e) => e.stopPropagation()}>
          <div className={styles.modalHeaderFlush}>
            <h3 className={styles.modalTitle}>{initialItem ? "수입 수정" : "추가 수입"}</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>
          <div className={styles.incomeBody}>
            <div>
              <label className={styles.label}>수입 내용</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                     placeholder="예: 부업 수입, 환급금 등"
                     lang="ko" inputMode="text"
                     className={styles.incomeInput}
                     style={{ fontSize: "16px" }} />
            </div>
            <div>
              <label className={styles.label}>금액 (원)</label>
              <input type="number" inputMode="numeric" pattern="[0-9]*"
                     value={amount} onChange={(e) => setAmount(e.target.value)}
                     placeholder="0"
                     className={styles.incomeInputMono}
                     style={{ fontSize: "16px" }}
                     onKeyDown={(e) => e.key === "Enter" && handleSave()} />
            </div>
            <div>
              <label className={styles.label}>적용 주기</label>
              <div className={styles.cycleSelectCol}>
                {cycles.map((c, i) => (
                    <button key={i} onClick={() => setCycleIdx(i)}
                            className={styles.cycleSelectBtn}
                            data-active={cycleIdx === i}>
                      {getCleanLabel(c.label)}
                    </button>
                ))}
              </div>
            </div>
            <div className={styles.incomeActions}>
              <button onClick={onClose} className={styles.incomeBtnCancel}>
                취소
              </button>
              <button onClick={handleSave} className={styles.incomeBtnSave}>
                저장
              </button>
            </div>
          </div>
        </div>
      </div>
  );
};

// ==========================================
// 6. INSTALLMENT (할부) ADD / EDIT MODAL
// ==========================================
interface InstallmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: InstallmentItem) => void;
  initialItem?: InstallmentItem | null;
  defaultMonthStr?: string; // "YYYY-MM"
  currentMonthStr?: string; // 현재 보고 있는 달 (이번 달만 수정용)
}

export const InstallmentModal: React.FC<InstallmentModalProps> = ({
                                                                    isOpen,
                                                                    onClose,
                                                                    onSave,
                                                                    initialItem,
                                                                    defaultMonthStr,
                                                                    currentMonthStr,
                                                                  }) => {
  const [name, setName] = useState("");
  const [startMonth, setStartMonth] = useState("");
  const [months, setMonths] = useState("");
  const [total, setTotal] = useState("");
  const [monthly, setMonthly] = useState("");
  // 월 납부액을 사용자가 직접 손댔는지 여부 (손대면 자동 계산 멈춤)
  const [monthlyEdited, setMonthlyEdited] = useState(false);
  const [thisMonthOnly, setThisMonthOnly] = useState(false);
  const [thisMonthAmount, setThisMonthAmount] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    if (initialItem) {
      setName(initialItem.name);
      setStartMonth(initialItem.startMonth);
      setMonths(String(initialItem.months));
      setTotal(String(initialItem.totalAmount));
      setMonthly(String(initialItem.monthlyAmount));
      // 자동값과 다르면 수동 편집된 것으로 간주
      const auto = initialItem.months > 0 ? Math.round(initialItem.totalAmount / initialItem.months) : 0;
      setMonthlyEdited(initialItem.monthlyAmount !== auto);
    } else {
      const fallback = defaultMonthStr || localMonthStr();
      setName("");
      setStartMonth(fallback);
      setMonths("");
      setTotal("");
      setMonthly("");
      setMonthlyEdited(false);
      setThisMonthOnly(false);
      setThisMonthAmount("");
    }
  }, [isOpen, initialItem, defaultMonthStr]);

  // 총액·개월 변경 시 월 납부액 자동 계산 (사용자가 직접 수정하지 않은 경우에만)
  useEffect(() => {
    if (monthlyEdited) return;
    const t = parseInt(total, 10);
    const m = parseInt(months, 10);
    if (!isNaN(t) && !isNaN(m) && m > 0) {
      setMonthly(String(Math.round(t / m)));
    } else {
      setMonthly("");
    }
  }, [total, months, monthlyEdited]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const m = parseInt(months, 10);
    const t = parseInt(total, 10);
    const mo = parseInt(monthly, 10);
    if (!name.trim() || !startMonth || isNaN(m) || m <= 0 || isNaN(t) || t <= 0 || isNaN(mo) || mo <= 0) return;
    const overrideAmt = parseInt(thisMonthAmount.replace(/,/g, ""), 10);
    let newOverrides = initialItem?.overrides ? { ...initialItem.overrides } : undefined;
    if (thisMonthOnly && currentMonthStr && thisMonthAmount.trim() !== "" && !isNaN(overrideAmt)) {
      newOverrides = { ...(newOverrides || {}), [currentMonthStr]: overrideAmt };
    }

    onSave({
      id: initialItem?.id || Date.now().toString(),
      name: name.trim(),
      startMonth,
      months: m,
      totalAmount: t,
      monthlyAmount: mo,
      overrides: newOverrides,
    });
    onClose();
  };

  // 미리보기용 종료 월
  const endLabel = (() => {
    if (!startMonth) return "";
    const m = parseInt(months, 10);
    if (isNaN(m) || m <= 0) return "";
    const [y, mo] = startMonth.split("-").map(Number);
    const idx = y * 12 + (mo - 1) + (m - 1);
    const ey = Math.floor(idx / 12);
    const em = (idx % 12) + 1;
    return `${ey}-${String(em).padStart(2, "0")}`;
  })();

  return (
      <div className={styles.overlay}
           onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className={`${styles.panel} `}
             onClick={(e) => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>{initialItem ? "할부 수정" : "할부 추가"}</h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div>
              <label className={styles.label}>항목명</label>
              <input
                  type="text"
                  required
                  placeholder="예: 노트북, 냉장고 할부 등"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  lang="ko"
                  autoComplete="off"
                  className={styles.input}
                  style={{ fontSize: "16px" }}
              />
            </div>

            <div className={styles.grid2Wide}>
              <div>
                <label className={styles.label}>시작 월</label>
                <input
                    type="month"
                    required
                    value={startMonth}
                    onChange={(e) => setStartMonth(e.target.value)}
                    className={styles.inputMonoNative}
                    style={{ fontSize: "16px" }}
                />
              </div>
              <div>
                <label className={styles.label}>개월 수</label>
                <input
                    type="number"
                    required
                    min="1"
                    placeholder="예: 6"
                    value={months}
                    onChange={(e) => setMonths(e.target.value)}
                    className={styles.inputMono}
                    style={{ fontSize: "16px" }}
                />
              </div>
            </div>

            <div>
              <label className={styles.label}>총 결제금액</label>
              <input
                  type="number"
                  required
                  min="1"
                  placeholder="0"
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                  className={styles.inputMono}
                  style={{ fontSize: "16px" }}
              />
            </div>

            <div>
              <label className={styles.labelBetween}>
                <span>월 납부액</span>
                <span className={styles.labelHintInline}>자동 계산 · 수정 가능</span>
              </label>
              <input
                  type="number"
                  required
                  min="1"
                  placeholder="0"
                  value={monthly}
                  onChange={(e) => { setMonthly(e.target.value); setMonthlyEdited(true); }}
                  className={styles.inputMono}
                  style={{ fontSize: "16px" }}
              />
              {monthlyEdited && (
                  <button
                      type="button"
                      onClick={() => setMonthlyEdited(false)}
                      className={styles.revertBtn}
                  >
                    ↻ 자동 계산으로 되돌리기
                  </button>
              )}
              {/* 이번 달만 수정 옵션 */}
              {initialItem && currentMonthStr && (
                  <div style={{ marginTop: "0.5rem" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "var(--fs-xs)", color: "var(--c-text-muted)", cursor: "pointer" }}>
                      <input type="checkbox" checked={thisMonthOnly} onChange={e => { setThisMonthOnly(e.target.checked); setThisMonthAmount(""); }} />
                      이번 달({currentMonthStr})만 다른 금액 적용
                    </label>
                    {thisMonthOnly && (
                        <input
                            type="number" min="0" placeholder="이번 달 납부액"
                            value={thisMonthAmount}
                            onChange={e => setThisMonthAmount(e.target.value)}
                            className={styles.inputMono}
                            style={{ marginTop: "0.4rem", fontSize: "16px" }}
                        />
                    )}
                  </div>
              )}
            </div>

            {startMonth && endLabel && (
                <div className={styles.previewBoxGray}>
                  {startMonth} ~ {endLabel} 매달 반영
                </div>
            )}

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                <Save className={styles.btnIcon} /> 저장
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};

// ==========================================
// 7. DEBT (당겨쓰기) ADD / EDIT MODAL
// ==========================================

interface DebtModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: DebtItem) => void;
  initialItem?: DebtItem | null;
  defaultMonthStr?: string;
}

export const DebtModal: React.FC<DebtModalProps> = ({
                                                      isOpen,
                                                      onClose,
                                                      onSave,
                                                      initialItem,
                                                      defaultMonthStr,
                                                    }) => {
  const [name, setName] = useState("");
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [fromMonth, setFromMonth] = useState("");
  const [targetMonth, setTargetMonth] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const fallback = defaultMonthStr || localMonthStr();
    if (initialItem) {
      setName(initialItem.name);
      setMemo(initialItem.memo || "");
      setAmount(String(initialItem.amount));
      setFromMonth(initialItem.fromMonth);
      setTargetMonth(initialItem.targetMonth);
    } else {
      setName("");
      setMemo("");
      setAmount("");
      // fromMonth 기본값: targetMonth 의 전달
      const [y, m] = fallback.split("-").map(Number);
      const prevIdx = y * 12 + (m - 1) - 1;
      const py = Math.floor(prevIdx / 12);
      const pm = (prevIdx % 12) + 1;
      setFromMonth(`${py}-${String(pm).padStart(2, "0")}`);
      setTargetMonth(fallback);
    }
  }, [isOpen, initialItem, defaultMonthStr]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseInt(amount, 10);
    if (!name.trim() || isNaN(amt) || amt <= 0 || !fromMonth || !targetMonth) return;
    onSave({
      id: initialItem?.id || Date.now().toString(),
      name: name.trim(),
      memo: memo.trim() || undefined,
      amount: amt,
      fromMonth,
      targetMonth,
    });
    onClose();
  };

  return (
      <div
          className={styles.overlay}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
            className={`${styles.panel} `}
            onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitleFlex}>
              {initialItem ? "당겨쓰기 수정" : "당겨쓰기 추가"}
            </h3>
            <button onClick={onClose} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <div>
              <label className={styles.label}>제목</label>
              <input
                  type="text"
                  required
                  placeholder="예: 5월 생활비 초과분, 친구 빌린 돈"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  lang="ko"
                  autoComplete="off"
                  className={styles.input}
                  style={{ fontSize: "16px" }}
              />
            </div>

            <div>
              <label className={styles.label}>메모 <span className={styles.labelOptional}>(선택)</span></label>
              <input
                  type="text"
                  placeholder="추가 메모"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className={styles.input}
              />
            </div>

            <div>
              <label className={styles.label}>금액</label>
              <input
                  type="number"
                  required
                  min="1"
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={styles.inputMono}
                  style={{ fontSize: "16px" }}
              />
            </div>

            <div className={styles.grid2Wide}>
              <div>
                <label className={styles.label}>발생 월</label>
                <input
                    type="month"
                    required
                    value={fromMonth}
                    onChange={(e) => setFromMonth(e.target.value)}
                    className={styles.inputMonoNative}
                    style={{ fontSize: "16px" }}
                />
              </div>
              <div>
                <label className={styles.label}>차감 월</label>
                <input
                    type="month"
                    required
                    value={targetMonth}
                    onChange={(e) => setTargetMonth(e.target.value)}
                    className={styles.inputMonoNative}
                    style={{ fontSize: "16px" }}
                />
              </div>
            </div>

            {fromMonth && targetMonth && (
                <div className={styles.previewBoxBlack}>
                  {fromMonth}에 발생 → {targetMonth} 예산에서 차감
                </div>
            )}

            <div className={styles.actions}>
              <button type="button" onClick={onClose} className={`${styles.btnCancel} `}>
                취소
              </button>
              <button type="submit" className={`${styles.btnSave} `}>
                <Save className={styles.btnIcon} /> 저장
              </button>
            </div>
          </form>
        </div>
      </div>
  );
};
// ===================== REFILL NOTICE MODAL =====================
interface RefillModalProps {
  isOpen: boolean;
  amount: number;
  overage: number;   // 이전 주기 초과금
  onClose: (dontShowAgain: boolean) => void;
}

export const RefillModal: React.FC<RefillModalProps> = ({ isOpen, amount, overage, onClose }) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  if (!isOpen) return null;

  return (
      <div className={styles.overlay}>
        <div className={`${styles.panel} `}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>💸 리필 날 입니다</h3>
            <button onClick={() => onClose(dontShowAgain)} className={styles.closeBtn}>
              <X className={styles.closeIcon} />
            </button>
          </div>

          <div className={styles.form}>
            <p className={styles.refillMessage}>
              <span className={styles.refillAmount}>{amount.toLocaleString("ko-KR")}원</span>을 입금해주세요.
            </p>
            {overage > 0 && (
                <p className={styles.refillOverage}>
                  초과금 <span className={styles.refillOverageAmount}>{overage.toLocaleString("ko-KR")}원</span> 제외{" "}
                  <span className={styles.refillAmount}>{Math.max(0, amount - overage).toLocaleString("ko-KR")}원</span>
                </p>
            )}

            <label className={styles.refillCheck}>
              <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
              />
              다시 보지 않기
            </label>

            <div className={styles.actions}>
              <button type="button" onClick={() => onClose(dontShowAgain)} className={`${styles.btnSave} `}>
                닫기
              </button>
            </div>
          </div>
        </div>
      </div>
  );
};
