import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ChefHat, Clock3, Flame, Minus, Plus, Search, ShoppingBag, Sparkles, Utensils, X } from 'lucide-react';

type MenuItem = { id: string; name: string; category: string; description: string; price: number };
type StoreData = { restaurant: { name: string; slug: string; currency: string }; menu: MenuItem[]; payment?: { required: boolean; available: boolean; provider: string; message: string } };
type CartLine = { item: MenuItem; quantity: number; lineKey: string; preference?: string };

const API_BASE = ''; // Use same-origin Vercel rewrite to avoid preview/production CORS mismatches.
const foodImages = [
  'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900&q=85',
  'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?w=900&q=85',
  'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=900&q=85',
  'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=900&q=85',
  'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=900&q=85',
];
const categoryImage = (category: string, index: number) => {
  const value = category.toLowerCase();
  if (value.includes('مشروب') || value.includes('drink')) return 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=900&q=85';
  if (value.includes('حل') || value.includes('dessert')) return 'https://images.unsplash.com/photo-1565958011703-44f9829ba187?w=900&q=85';
  if (value.includes('سلط') || value.includes('مقبل') || value.includes('salad')) return 'https://images.unsplash.com/photo-1512621776951-a57141f2e9e?w=900&q=85';
  if (value.includes('بيتزا') || value.includes('pizza')) return 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=900&q=85';
  if (value.includes('برجر') || value.includes('burger')) return 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900&q=85';
  return ['https://images.unsplash.com/photo-1547592180-85f173990554?w=900&q=85','https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=900&q=85','https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=900&q=85'][index % 3];
};


const foodImage = (item: MenuItem, index: number) => {
  const name = item.name.toLowerCase();
  if (name.includes('برجر') || name.includes('burger')) return 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=1000&q=88';
  if (name.includes('شاورما') || name.includes('shawarma')) return 'https://images.unsplash.com/photo-1529006557810-274b9b2fc783?w=1000&q=88';
  if (name.includes('بيتزا') || name.includes('pizza')) return 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=1000&q=88';
  if (name.includes('بروستد') || name.includes('دجاج') || name.includes('chicken')) return 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=1000&q=88';
  if (name.includes('كبسة') || name.includes('kabsa')) return 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=1000&q=88';
  if (name.includes('بطاطس') || name.includes('fries')) return 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=1000&q=88';
  return categoryImage(item.category, index);
};

export default function Storefront({ slug: suppliedSlug }: { slug?: string } = {}) {
  const slug = suppliedSlug ?? decodeURIComponent(window.location.pathname.split('/')[2] ?? '');
  const [store, setStore] = useState<StoreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('الكل');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedDish, setSelectedDish] = useState<MenuItem | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>('delivery');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<{ number: string; total: number } | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [sortOrder, setSortOrder] = useState<'recommended' | 'price-asc' | 'price-desc'>('recommended');
  const [spiceLevel, setSpiceLevel] = useState('عادي');
  const [dishNote, setDishNote] = useState('');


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
  const visible = useMemo(() => {
    const items = (store?.menu ?? []).filter(item =>
      (category === 'الكل' || item.category === category) &&
      (item.name + ' ' + item.description).toLowerCase().includes(query.toLowerCase())
    );
    if (sortOrder === 'price-asc') items.sort((a, b) => a.price - b.price);
    if (sortOrder === 'price-desc') items.sort((a, b) => b.price - a.price);
    return items;
  }, [store, category, query, sortOrder]);
  const lines = Object.values(cart);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.item.price * line.quantity, 0);
  const money = (amount: number) => new Intl.NumberFormat('ar-SA', { style: 'currency', currency: store?.restaurant.currency || 'SAR', maximumFractionDigits: 2 }).format(amount);
  const add = (item: MenuItem, preference = '') => {
    const lineKey = item.id + (preference ? ':' + preference : '');
    setCart(current => ({ ...current, [lineKey]: { item, lineKey, preference, quantity: (current[lineKey]?.quantity ?? 0) + 1 } }));
  };
  const change = (lineKey: string, amount: number) => setCart(current => {
    const next = { ...current };
    const quantity = (next[lineKey]?.quantity ?? 0) + amount;
    if (quantity <= 0) delete next[lineKey]; else next[lineKey] = { ...next[lineKey], quantity };
    return next;
  });
  const openDish = (item: MenuItem) => { setSelectedDish(item); setSpiceLevel('عادي'); setDishNote(''); };
  const toggleFavorite = (id: string) => setFavorites(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!store || !lines.length || submitting) return;
    if (!store.payment?.available) {
      setCheckoutError(store.payment?.message || 'الدفع الإلكتروني غير مفعّل لهذا المطعم حالياً.');
      return;
    }
    setSubmitting(true);
    setCheckoutError('');
    try {
      const response = await fetch(API_BASE + '/api/store/' + encodeURIComponent(slug) + '/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName, customerPhone, fulfillmentType,
          deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress : '',
          customerNotes,
          items: lines.map(line => ({ menuItemId: line.item.id, quantity: line.quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'تعذر إرسال الطلب. حاول مرة أخرى.');
      setOrderSuccess({ number: result.order.number, total: result.order.total });
      setCart({});
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'تعذر الاتصال بالمطعم.');
    } finally {
      setSubmitting(false);
    }
  };


  if (loading) return <main className="store-shell"><div className="store-loading"><span className="store-spinner" />جارٍ تجهيز قائمة الطعام...</div></main>;
  if (error || !store) return <main className="store-shell"><div className="store-error"><ChefHat size={34}/><h1>لم نعثر على صفحة المطعم</h1><p>{error || 'الرابط غير صحيح أو أن المطعم لم ينشر قائمته بعد.'}</p><a href="/">العودة</a></div></main>;

  return <main className="store-shell" dir="rtl">
    <header className="store-header">
      <a className="store-brand" href="#"><span className="store-brand-icon"><ChefHat size={22} strokeWidth={1.9}/></span><span><strong>{store.restaurant.name}</strong><small>قائمة الطعام الرقمية</small></span></a>
      <div className="store-header-actions"><a href="/join" className="store-admin-link" style={{ color: "#344b36", border: "1px solid #d9dfd1", borderRadius: 24, padding: "9px 13px", fontSize: 12, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>أضف مطعمك ↗</a><a href="/admin" className="store-admin-link" aria-label="الانتقال إلى لوحة إدارة المطعم" style={{ color: "#344b36", border: "1px solid #d9dfd1", borderRadius: 24, padding: "9px 13px", fontSize: 12, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>إدارة المطعم ↗</a><span className="store-open"><i/> {store.payment?.available ? "جاهز لاستقبال الطلبات المدفوعة" : "الطلب المسبق متوقف مؤقتاً"}</span><button className="store-cart-top" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/><span>سلتي</span><b>{count}</b></button></div>
    </header>
    <section className="store-hero">
      <div className="store-hero-copy"><span className="store-kicker"><Sparkles size={14}/> نكهة تستحق التجربة</span><h1>كل لقمة،<br/><em>لحظة مميزة.</em></h1><p>اكتشف قائمتنا المختارة بعناية، وحضّر طلبك بكل سهولة.</p><a href="#menu" className="store-hero-link">اكتشف القائمة <ArrowLeft size={17}/></a><div className="store-hero-meta"><span><Clock3 size={15}/> تحضير طازج</span><span><Flame size={15}/> مذاق مميز</span></div></div>
      <div className="store-hero-art"><div className="store-hero-glow"/><img src="https://images.unsplash.com/photo-1547592180-85f173990554?w=1200&q=90" alt="طبق طعام شهي"/><div className="store-hero-stamp"><span>طازج</span><strong>كل يوم</strong></div></div>
    </section>
    <section className="store-featured" aria-label="اختيارات مميزة">
      <div className="store-featured-heading">
        <div><span className="store-kicker">ابدأ من هنا</span><h2>شيء لذيذ ينتظرك</h2><p>اختر طبقك، ودع الباقي علينا.</p></div>
        <a href="#menu">كل القائمة <ArrowLeft size={16}/></a>
      </div>
      <div className="store-featured-row">
        {store.menu.slice(0, 3).map((item, index) => <button className="store-featured-card" key={item.id} onClick={() => setSelectedDish(item)} aria-label={`عرض تفاصيل ${item.name}`}>
          <img src={foodImage(item, index)} alt="" loading="lazy"/>
          <span className="store-featured-overlay"/>
          <span className="store-featured-copy"><small>{item.category}</small><strong>{item.name}</strong><b>{money(item.price)}</b></span>
          <i><Plus size={18}/></i>
        </button>)}
      </div>
    </section>
    <section className="store-menu-section" id="menu">
      <div className="store-section-head"><div><span className="store-kicker">اختياراتنا · {store.menu.length} أصناف</span><h2>قائمة الطعام</h2><p>أطباق تحضّر بشغف، ومذاق يبقى في الذاكرة.</p></div><div className="store-menu-tools"><div className="store-search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث عن طبقك المفضل..." aria-label="ابحث في قائمة الطعام"/></div><label className="store-sort-label">ترتيب <select value={sortOrder} onChange={e => setSortOrder(e.target.value as typeof sortOrder)}><option value="recommended">المقترحة</option><option value="price-asc">الأقل سعراً</option><option value="price-desc">الأعلى سعراً</option></select></label></div></div>
      <div className="store-categories">{categories.map(item => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
      {visible.length ? <div className="store-menu-grid">{visible.map((item, index) => <article className="store-food-card" key={item.id} role="button" tabIndex={0} onClick={() => openDish(item)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openDish(item); } }} aria-label={`عرض تفاصيل ${item.name}`}><div className="store-food-image"><img src={foodImage(item,index)} alt={item.name} loading="lazy"/><span className="store-food-tag">{item.category}</span><button className="store-favorite" aria-label={favorites.includes(item.id) ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'} aria-pressed={favorites.includes(item.id)} onClick={event => { event.stopPropagation(); toggleFavorite(item.id); }}><span>{favorites.includes(item.id) ? '♥' : '♡'}</span></button><button aria-label={'أضف '+item.name} onClick={event => { event.stopPropagation(); add(item); }}><Plus size={18}/></button></div><div className="store-food-info"><h3>{item.name}</h3><p>{item.description || 'محضّر بمكونات مختارة وطازجة.'}</p><div><strong>{money(item.price)}</strong><button onClick={event => { event.stopPropagation(); openDish(item); }}>التفاصيل <Plus size={14}/></button></div></div></article>)}</div> : <div className="store-empty"><Utensils size={28}/><strong>لا توجد أصناف هنا حالياً</strong><span>جرّب فئة أخرى أو غيّر عبارة البحث.</span></div>}
    </section>

    {selectedDish && <div className="store-dish-backdrop" onClick={() => setSelectedDish(null)}><section className="store-dish-dialog" role="dialog" aria-modal="true" aria-label={`تفاصيل ${selectedDish.name}`} onClick={event => event.stopPropagation()}><button className="store-dish-close" onClick={() => setSelectedDish(null)} aria-label="إغلاق"><X size={20}/></button><img className="store-dish-photo" src={foodImage(selectedDish, store.menu.findIndex(item => item.id === selectedDish.id))} alt={selectedDish.name}/><div className="store-dish-details"><span className="store-dish-kicker">{selectedDish.category}</span><h2>{selectedDish.name}</h2><p className="store-dish-restaurant"><ChefHat size={16}/> {store.restaurant.name}</p><p className="store-dish-description">{selectedDish.description?.trim() || "لم يضف المطعم وصفاً تفصيلياً لهذا الطبق بعد."}</p><div className="store-customize"><label>درجة التوابل<select value={spiceLevel} onChange={e => setSpiceLevel(e.target.value)}><option>خفيف</option><option>عادي</option><option>حار</option></select></label><label>تعليمات خاصة للمطبخ<textarea value={dishNote} onChange={e => setDishNote(e.target.value)} maxLength={180} rows={2} placeholder="مثلاً: الصلصة جانباً أو بدون بصل"/></label><small>التخصيص يرسل كتفضيل للطبق، وقد يؤكّد المطعم إمكانية تنفيذه.</small></div><div className="store-dish-bottom"><strong>{money(selectedDish.price)}</strong><button onClick={() => { const preference = [spiceLevel, dishNote.trim()].filter(Boolean).join(' · '); add(selectedDish, preference); setSelectedDish(null); setCartOpen(true); }}>أضف إلى السلة <Plus size={17}/></button></div></div></section></div>}
    <footer className="store-footer"><span>صُنع بحب لعشاق الطعام</span><span>{store.restaurant.name} · {store.restaurant.currency}</span></footer>
    {count > 0 && <button className="store-floating-cart" onClick={() => setCartOpen(true)}><ShoppingBag size={18}/><span>عرض السلة</span><b>{count}</b><strong>{money(total)}</strong></button>}
    {cartOpen && <div className="store-drawer-backdrop" onClick={() => setCartOpen(false)}><aside className="store-drawer" onClick={e => e.stopPropagation()}><div className="store-drawer-head"><div><span className="store-kicker">طلبك</span><h2>{orderSuccess ? 'تم استلام طلبك' : 'سلة المشتريات'}</h2></div><button onClick={() => setCartOpen(false)} aria-label="إغلاق"><X/></button></div>
      {orderSuccess ? <div className="store-order-success" style={{padding:'30px 8px',textAlign:'center'}}><span style={{display:'inline-grid',placeItems:'center',width:58,height:58,borderRadius:50,background:'#e5f5eb',color:'#16834b',fontSize:28}}>✓</span><h3>وصل طلبك إلى المطعم</h3><p>رقم الطلب: <strong>{orderSuccess.number}</strong></p><p>الإجمالي: <strong>{money(orderSuccess.total)}</strong></p><p>يمكنك التواصل مع المطعم هاتفياً لمتابعة حالة الطلب.</p><button className="store-checkout-disabled" style={{background:'#183d32',color:'#fff'}} onClick={() => {setOrderSuccess(null);setCartOpen(false);}}>متابعة تصفح القائمة</button></div>
      : lines.length ? <><div className="store-cart-lines">{lines.map(line => <div className="store-cart-line" key={line.lineKey}><div><strong>{line.item.name}</strong><small>{money(line.item.price)} للقطعة{line.preference ? ` · ${line.preference}` : ""}</small></div><div className="store-qty"><button onClick={() => change(line.lineKey,-1)}><Minus size={14}/></button><b>{line.quantity}</b><button onClick={() => change(line.lineKey,1)}><Plus size={14}/></button></div></div>)}</div><div className="store-cart-total"><span>الإجمالي التقديري</span><strong>{money(total)}</strong></div>
      <form onSubmit={submitOrder} style={{display:'grid',gap:12,paddingTop:18}}>
        <label style={{display:'grid',gap:6,fontSize:13,fontWeight:600}}>اسم الزبون<input required minLength={2} maxLength={100} value={customerName} onChange={e=>setCustomerName(e.target.value)} placeholder="الاسم الكامل" style={{padding:12,border:'1px solid #ddd',borderRadius:10,font:'inherit'}}/></label>
        <label style={{display:'grid',gap:6,fontSize:13,fontWeight:600}}>رقم الهاتف<input required type="tel" minLength={8} maxLength={20} value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} placeholder="+966 5X XXX XXXX" style={{padding:12,border:'1px solid #ddd',borderRadius:10,font:'inherit',direction:'ltr',textAlign:'right'}}/></label>
        <label style={{display:'grid',gap:6,fontSize:13,fontWeight:600}}>طريقة الاستلام<select value={fulfillmentType} onChange={e=>setFulfillmentType(e.target.value as 'delivery'|'pickup')} style={{padding:12,border:'1px solid #ddd',borderRadius:10,font:'inherit'}}><option value="delivery">توصيل إلى العنوان</option><option value="pickup">استلام من المطعم</option></select></label>
        {fulfillmentType === 'delivery' && <label style={{display:'grid',gap:6,fontSize:13,fontWeight:600}}>عنوان التوصيل<input required minLength={5} maxLength={500} value={deliveryAddress} onChange={e=>setDeliveryAddress(e.target.value)} placeholder="المدينة، الحي، الشارع، رقم المبنى" style={{padding:12,border:'1px solid #ddd',borderRadius:10,font:'inherit'}}/></label>}
        <label style={{display:'grid',gap:6,fontSize:13,fontWeight:600}}>ملاحظات إضافية (اختياري)<textarea maxLength={500} value={customerNotes} onChange={e=>setCustomerNotes(e.target.value)} placeholder="أي تعليمات للمطعم..." rows={2} style={{padding:12,border:'1px solid #ddd',borderRadius:10,font:'inherit',resize:'vertical'}}/></label>
        {checkoutError && <p role="alert" style={{color:'#b42318',fontSize:13}}>{checkoutError}</p>}
        <button className="store-checkout-disabled" type="submit" disabled={submitting || !store.payment?.available} style={{background:'#183d32',color:'#fff',opacity: (submitting || !store.payment?.available) ? 0.55 : 1}}>{submitting ? 'جارٍ تجهيز الدفع...' : store.payment?.available ? 'المتابعة إلى الدفع الآمن' : 'الدفع غير متاح حالياً'}</button>
        <small style={{color:'#777',lineHeight:1.7}}>{store.payment?.message || 'لن يتم إرسال الطلب قبل تأكيد الدفع الإلكتروني.'}</small>
      </form></>
      : <div className="store-empty"><ShoppingBag size={28}/><strong>سلتك فارغة</strong><span>أضف بعض الأطباق اللذيذة لتبدأ.</span></div>}</aside></div>}
  </main>;
}
