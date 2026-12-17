import { useEffect, useRef, useState, type FormEvent, type Dispatch, type SetStateAction } from "react";
import type { StoreData } from "../App";

const TOKEN_KEY = "neon-restaurant-manager-token";
const STORE_KEY = "neon-restaurant-manager-v1";
const configuredApiBase = import.meta.env.VITE_API_BASE_URL ?? "";
const API_BASE = configuredApiBase.endsWith("/") ? configuredApiBase.slice(0, -1) : configuredApiBase;

export type RestaurantAccount = { id: string; name: string; slug: string; currency: string; role: string };
type WorkspaceResponse = { restaurant: RestaurantAccount; menu: StoreData["menu"]; orders: StoreData["orders"]; stock: StoreData["stock"]; expenses: StoreData["expenses"] };

async function apiFetch(path: string, token: string, init: RequestInit = {}) {
  return fetch(API_BASE + "/api" + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...init.headers },
  });
}

export function AuthScreen({ onAuthenticated, initialMode = "login" }: { onAuthenticated: (token: string) => void; initialMode?: "login" | "register" }) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [fullName, setFullName] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await apiFetch("/auth/" + mode, "", {
        method: "POST",
        body: JSON.stringify(mode === "register" ? { fullName, restaurantName, email, password } : { email, password }),
      });
      const result = await response.json();
      if (!response.ok || !result.token) throw new Error(result.error || "تعذر تسجيل الدخول.");
      onAuthenticated(result.token as string);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الاتصال بالخادم.");
    } finally {
      setBusy(false);
    }
  };

  return <main className="app-shell" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }} dir="rtl">
    <section className="card settings-card" style={{ width: "min(100%, 440px)", padding: 28 }}>
      <div className="brand" style={{ marginBottom: 24 }}><span className="brand-mark">N</span><span><span className="brand-title">NEON</span><span className="brand-sub">restaurant manager</span></span></div>
      <div className="eyebrow">إدارة مطعمك من أي مكان</div>
      <h1 style={{ margin: "8px 0 20px" }}>{mode === "login" ? "تسجيل الدخول" : "إنشاء حساب مطعم"}</h1>
      <form className="form-grid" onSubmit={submit}>
        {mode === "register" && <>
          <label className="form-field">الاسم الكامل<input required minLength={2} maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} autoComplete="name" /></label>
          <label className="form-field">اسم المطعم<input required minLength={2} maxLength={120} value={restaurantName} onChange={e => setRestaurantName(e.target.value)} /></label>
        </>}
        <label className="form-field">البريد الإلكتروني<input required type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
        <label className="form-field">كلمة المرور<input required type="password" minLength={mode === "register" ? 10 : 1} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
        {error && <div className="notice" role="alert">{error}</div>}
        <button className="btn" type="submit" disabled={busy}>{busy ? "جارٍ الاتصال..." : mode === "login" ? "دخول إلى المطعم" : "إنشاء الحساب"}</button>
      </form>
      <button className="text-link" style={{ marginTop: 18 }} onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
        {mode === "login" ? "ليس لديك حساب؟ أنشئ حساب مطعم" : "لديك حساب بالفعل؟ سجّل الدخول"}
      </button>
      {!API_BASE && <p className="section-caption" style={{ marginTop: 16 }}>تأكد من تشغيل API على نفس النطاق أو ضبط VITE_API_BASE_URL.</p>}
    </section>
  </main>;
}

export function useCloudWorkspace(readStore: () => StoreData, emptyData: StoreData) {
  const [data, setData] = useState<StoreData>(readStore);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? "");
  const [account, setAccount] = useState<RestaurantAccount | null>(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState("");
  const snapshot = useRef<StoreData>(emptyData);
  const currentData = useRef(data);
  const queue = useRef<Promise<void>>(Promise.resolve());
  currentData.current = data;

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setReady(false);
      setAccount(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setReady(false);
    (async () => {
      try {
        const auth = await apiFetch("/auth/me", token);
        if (!auth.ok) throw new Error("انتهت صلاحية الجلسة.");
        const response = await apiFetch("/workspace", token);
        if (!response.ok) throw new Error("تعذر تحميل بيانات المطعم من الخادم.");
        const remote = await response.json() as WorkspaceResponse;
        if (cancelled) return;
        setAccount(remote.restaurant);

        let workspace: StoreData = {
          language: readStore().language,
          currency: remote.restaurant.currency || "SAR",
          menu: remote.menu, orders: remote.orders, stock: remote.stock, expenses: remote.expenses,
        };
        const raw = localStorage.getItem(STORE_KEY);
        const isEmpty = !remote.menu.length && !remote.orders.length && !remote.stock.length && !remote.expenses.length;
        if (isEmpty && raw) {
          const legacy = JSON.parse(raw) as StoreData;
          const menuMap = new Map<string, string>();
          const menu = (legacy.menu ?? []).map(item => {
            const id = crypto.randomUUID();
            menuMap.set(item.id, id);
            return { ...item, id };
          });
          const orders = (legacy.orders ?? []).map(order => ({
            ...order, id: crypto.randomUUID(),
            items: order.items.map(item => ({ ...item, menuItemId: item.menuItemId ? menuMap.get(item.menuItemId) ?? null : null })),
          }));
          const stock = (legacy.stock ?? []).map(item => ({ ...item, id: crypto.randomUUID() }));
          const expenses = (legacy.expenses ?? []).map(item => ({ ...item, id: crypto.randomUUID() }));
          const imported = await apiFetch("/workspace/sync", token, {
            method: "PUT",
            body: JSON.stringify({ menu, orders, stock, expenses, currency: legacy.currency, deleted: {} }),
          });
          if (!imported.ok) throw new Error("تعذر نقل بيانات هذا الجهاز إلى قاعدة البيانات.");
          workspace = { ...workspace, language: legacy.language ?? "ar", currency: legacy.currency ?? workspace.currency, menu, orders, stock, expenses };
        }
        if (cancelled) return;
        snapshot.current = structuredClone(workspace);
        setData(workspace);
        setReady(true);
      } catch (error) {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(STORE_KEY);
          setToken("");
          setAccount(null);
          setToast(error instanceof Error ? error.message : "تعذر الاتصال بالخادم.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token, readStore]);

  useEffect(() => {
    if (!token || !ready) return;
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
    queue.current = queue.current.then(async () => {
      const now = currentData.current;
      const before = snapshot.current;
      const changed = <T extends { id: string }>(next: T[], prior: T[]) => {
        const old = new Map(prior.map(item => [item.id, item]));
        return next.filter(item => JSON.stringify(old.get(item.id)) !== JSON.stringify(item));
      };
      const removed = <T extends { id: string }>(next: T[], prior: T[]) => {
        const ids = new Set(next.map(item => item.id));
        return prior.filter(item => !ids.has(item.id)).map(item => item.id);
      };
      const patch = {
        menu: changed(now.menu, before.menu), orders: changed(now.orders, before.orders),
        stock: changed(now.stock, before.stock), expenses: changed(now.expenses, before.expenses),
        currency: now.currency !== before.currency ? now.currency : undefined,
        deleted: {
          menu: removed(now.menu, before.menu), orders: removed(now.orders, before.orders),
          stock: removed(now.stock, before.stock), expenses: removed(now.expenses, before.expenses),
        },
      };
      if (!patch.menu.length && !patch.orders.length && !patch.stock.length && !patch.expenses.length &&
          !patch.deleted.menu.length && !patch.deleted.orders.length && !patch.deleted.stock.length && !patch.deleted.expenses.length) return;
      const result = await apiFetch("/workspace/sync", token, { method: "PUT", body: JSON.stringify(patch) });
      if (!result.ok) throw new Error("تعذر حفظ التغييرات في قاعدة البيانات.");
      snapshot.current = structuredClone(now);
    }).catch(error => {
      console.error("Workspace sync failed", error);
      setToast(error instanceof Error ? error.message : "فشل حفظ البيانات.");
    });
  }, [data, token, ready]);

  const authenticate = (value: string) => {
    localStorage.setItem(TOKEN_KEY, value);
    setToken(value);
  };
  const logout = async () => {
    try { await apiFetch("/auth/logout", token, { method: "POST" }); } catch { /* complete local logout even offline */ }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(STORE_KEY);
    setToken("");
    setReady(false);
    setAccount(null);
    setData(emptyData);
  };
  const updateData: Dispatch<SetStateAction<StoreData>> = action => setData(action);

  return { data, updateData, token, account, loading, ready, toast, setToast, authenticate, logout };
}
