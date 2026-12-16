import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ChefHat, Clock3, Flame, Minus, Plus, Search, ShoppingBag, Sparkles, Utensils, X } from 'lucide-react';

type MenuItem = { id: string; name: string; category: string; description: string; price: number };
type StoreData = { restaurant: { name: string; slug: string; currency: string }; menu: MenuItem[] };
type CartLine = { item: MenuItem; quantity: number };

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const foodImages = [
  'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900&q=85',
  'https://images.unsplash.com/photo- pasta-?w=900&q=85',
  'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=900&q=85',
  'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=900&q=85',
  'https://images.unsplash.com/photo-1551024506-0 宕?w=900&q=85',
];
const categoryImage = (category: string, index: number) => {
  const value = category.toLowerCase();
  if (value.includes('مشروب') || value.includes('drink')) return 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=900&q=85';
  if (value.includes('حل') || value.includes('dessert')) return 'https://images.unsplash.com/photo-1565958011703-44f9829ba187?w=900&q=85';
  if (value.includes('سلط') || value.includes('مقبل') || value.includes('salad')) return 'https://images.unsplash.com/photo-1512621776951-a57141f2e <escape>?</escape>e?w=900&q=85';
  if (value.includes('بيتزا') || value.includes('pizza')) return 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=900&q=85';
  if (value.includes('برجر') || value.includes('burger')) return 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900&q=85';
  return ['https://images.unsplash.com/photo-1547592180-85f173990554?w=900&q=85','https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=900&q=85','https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=900&q=85'][index % 3];
};

export default function Storefront() {
  const slug = decodeURIComponent(window.location.pathname.split('/')[2] ?? '');
  const [store, setStore] = useState<StoreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('الكل');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetch(API_BASE + '/api/store/' + encodeURIComponent(slug))
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'تعذر تحميل قائمة الطعام.');
        return body as StoreData;
      })
      .then(data => { if (active) setStore(data); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'تعذر الاتصال بالمطعم.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  const categories = useMemo(() => ['الكل', ...Array.from(new Set((store?.menu ?? []).map(item => item.category)))], [store]);
  const visible = useMemo(() => (store?.menu ?? []).filter(item =>
    (category === 'الكل' || item.category === category) &&
    (item.name + ' ' + item.description).toLowerCase().includes(query.toLowerCase())
  ), [store, category, query]);
  const lines = Object.values(cart);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.item.price * line.quantity, 0);
  const money = (amount: number) => new Intl.NumberFormat('ar-SA', { style: 'currency', currency: store?.restaurant.currency || 'SAR', maximumFractionDigits: 2 }).format(amount);
  const add = (item: MenuItem) => setCart(current => ({ ...current, [item.id]: { item, quantity: (current[item.id]?.quantity ?? 0) + 1 } }));
  const change = (id: string, amount: number) => setCart(current => {
    const next = { ...current };
    const quantity = (next[id]?.quantity ?? 0) + amount;
    if (quantity <= 0) delete next[id]; else next[id] = { ...next[id], quantity };
    return next;
  });

  if (loading) return <main className="store-shell"><div className="store-loading"><span className="store-spinner" />جارٍ تجهيز قائمة الطعام...</div></main>;
  if (error || !store) return <main className="store-shell"><div className="store-error"><ChefHat size={34}/><h1>لم نعثر على صفحة المطعم</h1><p>{error || 'الرابط غير صحيح أو أن المطعم لم ينشر قائمته بعد.'}</p><a href="/">العودة</a></div></main>;

  return <main className="store-shell" dir="rtl">
    <header className="store-header">
      <a className="store-brand" href="#"><span className="store-brand-icon"><Utensils size={20}/></span><span><strong>{store.restaurant.name}</strong><small>قائمة الطعام الرقمية</small></span></a>
      <div className="store-header-actions"><span className="store-open"><i/> مفتوح لاستقبال الطلبات</span><button className="store-cart-top" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/><span>سلتي</span><b>{count}</b></button></div>
    </header>
    <section className="store-hero">
      <div className="store-hero-copy"><span className="store-kicker"><Sparkles size={14}/> نكهة تستحق التجربة</span><h1>كل لقمة،<br/><em>لحظة مميزة.</em></h1><p>اكتشف قائمتنا المختارة بعناية، وحضّر طلبك بكل سهولة.</p><a href="#menu" className="store-hero-link">اكتشف القائمة <ArrowLeft size={17}/></a><div className="store-hero-meta"><span><Clock3 size={15}/> تحضير طازج</span><span><Flame size={15}/> مذاق مميز</span></div></div>
      <div className="store-hero-art"><div className="store-hero-glow"/><img src="https://images.unsplash.com/photo-1547592180-85f173990554?w=1200&q=90" alt="طبق طعام شهي"/><div className="store-hero-stamp"><span>طازج</span><strong>كل يوم</strong></div></div>
    </section>
    <section className="store-menu-section" id="menu">
      <div className="store-section-head"><div><span className="store-kicker">اختياراتنا</span><h2>قائمة الطعام</h2><p>أطباق تحضّر بشغف، ومذاق يبقى في الذاكرة.</p></div><div className="store-search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث عن طبقك المفضل..."/></div></div>
      <div className="store-categories">{categories.map(item => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
      {visible.length ? <div className="store-menu-grid">{visible.map((item, index) => <article className="store-food-card" key={item.id}><div className="store-food-image"><img src={categoryImage(item.category,index)} alt={item.name} loading="lazy"/><span className="store-food-tag">{item.category}</span><button aria-label={'أضف '+item.name} onClick={() => add(item)}><Plus size={18}/></button></div><div className="store-food-info"><h3>{item.name}</h3><p>{item.description || 'محضّر بمكونات مختارة وطازجة.'}</p><div><strong>{money(item.price)}</strong><button onClick={() => add(item)}>أضف للسلة <Plus size={14}/></button></div></div></article>)}</div> : <div className="store-empty"><Utensils size={28}/><strong>لا توجد أصناف هنا حالياً</strong><span>جرّب فئة أخرى أو غيّر عبارة البحث.</span></div>}
    </section>
    <footer className="store-footer"><span>صُنع بحب لعشاق الطعام</span><span>{store.restaurant.name} · {store.restaurant.currency}</span></footer>
    {count > 0 && <button className="store-floating-cart" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/><span>عرض السلة</span><b>{count}</b><strong>{money(total)}</strong></button>}
    {cartOpen && <div className="store-drawer-backdrop" onClick={() => setCartOpen(false)}><aside className="store-drawer" onClick={e => e.stopPropagation()}><div className="store-drawer-head"><div><span className="store-kicker">طلبك</span><h2>سلة المشتريات</h2></div><button onClick={() => setCartOpen(false)} aria-label="إغلاق"><X/></button></div>{lines.length ? <><div className="store-cart-lines">{lines.map(line => <div className="store-cart-line" key={line.item.id}><div><strong>{line.item.name}</strong><small>{money(line.item.price)} للقطعة</small></div><div className="store-qty"><button onClick={() => change(line.item.id,-1)}><Minus size={14}/></button><b>{line.quantity}</b><button onClick={() => change(line.item.id,1)}><Plus size={14}/></button></div></div>)}</div><div className="store-cart-total"><span>الإجمالي</span><strong>{money(total)}</strong></div><div className="store-checkout-note">السلة جاهزة. سيتم تفعيل إرسال الطلب والدفع بعد ربط بيانات التواصل والتوصيل الخاصة بالمطعم.</div><button className="store-checkout-disabled" disabled>إتمام الطلب قريباً</button></> : <div className="store-empty"><ShoppingBag size={28}/><strong>سلتك فارغة</strong><span>أضف بعض الأطباق اللذيذة لتبدأ.</span></div>}</aside></div>}
  </main>;
}
