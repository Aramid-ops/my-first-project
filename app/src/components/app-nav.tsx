// Ներքևի սահող գոտի (SPEC §52, կետ 7–8). բոլոր ներքին էջերում, ամեն դերի՝ իր կոճակներով։
// Սկզբում՝ 🏠 · 🧾 · [մեջտեղի գործողություն] · 💬 · 👤, աջ սահեցնելով՝ մնացած բաժինները (մեկ տեղից՝ ամեն ինչ)։
import { t } from '@/lib/i18n';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, iconColor } from '@/components/app-icon';
import { useChatBadge } from '@/components/home-kit';
import { staffKind } from '@/lib/flow';
import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';

type Item = { key: string; icon: string; label: string; href: string; badge?: number; count?: number; center?: boolean };

const ITEM_W = 80;
const CENTER_W = 64;
/** Ներքին էջ → բաժնի հասցե (ակտիվ կոճակի համար) */
const PARENT: [string, string][] = [
  ['/shop/debt/', '/shop/debts'],
  ['/shop/order/', '/shop/orders'],
  ['/shop/warehouse', '/shop/suppliers'],
  ['/shop/supplier/', '/shop/suppliers'],
  ['/shop/firm/', '/shop/suppliers'],
];
/** Էջեր, որտեղ գոտի չկա (մուտք, ձևեր, չաթի զրույց՝ ներքևում գրելու դաշտ կա) */
const hidden = (path: string) => ['/', '/signup', '/reset', '/verify'].includes(path) || path.startsWith('/chat/');

/** §168. նորեկին՝ առաջին պատվերից հետո */
// §217. 📊 Հաշվետվություն և 📒 Մատյան՝ միանգամից
const LATER = new Set(['compl', 'stock']);

export function AppNav() {
  const { session, shops, orders, payments, cart, employees, textOrders, perms, moneyHidden, firms } = useStore();
  const rawPath = usePathname();
  // ներքին էջերը՝ իրենց բաժնի կոճակով (օր.՝ քաղվածքը՝ «Հաշիվներ», ոչ «Գլխավոր»)
  const path = PARENT.find(([pre]) => rawPath.startsWith(pre))?.[1] ?? rawPath;
  const { tab } = useGlobalSearchParams<{ tab?: string }>();
  const chat = useChatBadge();
  const insets = useSafeAreaInsets();
  const ref = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  const [w, setW] = useState(0);
  // §74. ստեղնաշարը բաց է՝ գոտին թաքնվում է, որ գրվող դաշտին տեղ մնա
  const [kb, setKb] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const a = Keyboard.addListener('keyboardDidShow', () => setKb(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKb(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  // §157, §164. ⭐ Վստահելի գործընկերները՝ ոչ ներքևի գոտում, այլ ⭐ պատուհանից
  // §168. նորեկ (90 օրում ոչ մի պատվեր և վճարում)՝ ներքևի գոտում չեն երևում դեռ պետք չեղածները (էջերը մնում են)
  const fresh = isFresh();
  const items = navItems().filter((it) => !(fresh && LATER.has(it.key)));
  const here = path + (tab ? `?tab=${tab}` : '');
  // ակտիվը՝ ամենաերկար համընկնող հասցեն (օր.՝ /manager?tab=orders, ոչ /manager)
  const active = items
    .filter((it) => here === it.href || (!it.href.includes('?') && it.href !== '/' && (path === it.href || path.startsWith(`${it.href}/`)) && !items.some((o) => o.href === here)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.key;
  const idx = items.findIndex((it) => it.key === active);

  // գոտին ինքը սահում է մինչև ակտիվ կոճակը
  useEffect(() => {
    if (!w || idx < 0) return;
    const x = items.slice(0, idx).reduce((s, it) => s + (it.center ? CENTER_W : ITEM_W), 0);
    ref.current?.scrollTo({ x: Math.max(0, x - w / 2 + ITEM_W / 2), animated: false });
  }, [idx, w, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session || hidden(rawPath) || !items.length || kb) return null;

  function isFresh(): boolean {
    if (session?.kind === 'shop') return !orders.some((o) => o.shopId === session.shopId) && !payments.some((p) => p.shopId === session.shopId);
    if (session?.kind !== 'employee' || (session.role !== 'admin' && session.role !== 'manager')) return false;
    const firmId = employees.find((e) => e.id === session.employeeId)?.firmId;
    return !orders.some((o) => o.firmId === firmId) && !payments.some((p) => p.firmId === firmId);
  }

  function navItems(): Item[] {
    if (!session) return [];
    if (session.kind === 'shop') {
      const shop = shops.find((s) => s.id === session.shopId);
      const live = orders.filter((o) => o.shopId === session.shopId && ['sent', 'accepted', 'preparing', 'on_the_way'].includes(o.status)).length;
      const n = Object.keys(cart).length;
      return [
        { key: 'home', icon: '🏠', label: t('Գլխավոր'), href: '/shop' },
        { key: 'orders', icon: '🧾', label: t('Պատվերներ'), href: '/shop/orders', badge: live },
        { key: 'cart', icon: '🛒', count: n, label: t('Զամբյուղ'), href: '/shop/cart', center: true },
        { key: 'chat', icon: '💬', label: t('Չաթ'), href: '/chats', badge: chat },
        { key: 'me', icon: '👤', label: t('Ես'), href: '/shop/profile' },
        { key: 'sup', icon: '🏭', label: t('Մատակարարներ'), href: '/shop/suppliers' },
        ...(moneyHidden ? [] : [{ key: 'debts', icon: '💳', label: t('Հաշիվներ'), href: '/shop/debts' }]),
        { key: 'log', icon: '📒', label: t('Մատյան'), href: '/log' },
        { key: 'rep', icon: '📊', label: t('Հաշվետվություն'), href: '/reports' },
        { key: 'live', icon: '🟢', label: t('Live շուկա'), href: '/market' },
        ...(shop?.businessId ? [
          { key: 'moves', icon: '📒', label: t('Մուտքեր'), href: `/place/${shop.id}` },
        ] : []),
        { key: 'biz', icon: '🏢', label: t('Իմ բիզնեսը'), href: '/business' },
        { key: 'compl', icon: '🚩', label: t('Բողոքներ'), href: '/complaints' },
        { key: 'work', icon: '💼', label: t('Աշխատանք'), href: '/work' },
      ];
    }
    // §211. գնորդի բիզնեսի հաշվետար / պահեստապետ
    if (session.kind === 'biz') {
      return [
        { key: 'biz', icon: '🏢', label: t('Իմ բիզնեսը'), href: '/business' },
        { key: 'debts', icon: '💳', label: t('Հաշիվներ'), href: '/biz-debts' },
        { key: 'rep', icon: '📊', label: t('Հաշվետվություն'), href: '/reports' },
        { key: 'chat', icon: '💬', label: t('Չաթ'), href: '/chats', badge: chat },
        { key: 'compl', icon: '🚩', label: t('Բողոքներ'), href: '/complaints' },
      ];
    }
    // §215. մատակարար՝ առանց աշխատանքային նույնականացման. նույն կոճակները, ինչ մենեջերինը, գործողությունները՝ «💼 1 քայլ» (👤 Ես)
    if (session.kind === 'sguest') {
      return [
        { key: 'home', icon: '🏠', label: t('Գլխավոր'), href: '/manager' },
        { key: 'orders', icon: '🧾', label: t('Պատվերներ'), href: '/nowork' },
        { key: 'new', icon: '➕', label: t('Պատվեր'), href: '/nowork', center: true },
        { key: 'chat', icon: '💬', label: t('Չաթ'), href: '/chats', badge: chat },
        { key: 'me', icon: '👤', label: t('Ես'), href: '/nowork' },
        { key: 'shops', icon: '🏪', label: t('Գնորդներ'), href: '/nowork' },
        { key: 'line', icon: '🛣', label: t('Իմ գիծը'), href: '/nowork' },
        { key: 'prod', icon: '🛒', label: t('Ապրանքներ'), href: '/nowork' },
        { key: 'live', icon: '🟢', label: t('Live շուկա'), href: '/market' },
        { key: 'work', icon: '💼', label: t('Աշխատանք'), href: '/work' },
      ];
    }
    // §210. գնորդ՝ առանց ֆիրմայի. զամբյուղը, պատվերները և այլն՝ «1 քայլ» (👤 Ես)
    if (session.kind === 'guest') {
      // §211. նույն կոճակները, ինչ ֆիրմա ունեցողինը. ֆիրմա պահանջողները՝ «1 քայլ» (👤 Ես)
      const step = (k: string) => `/shop/profile?step=${k}`;
      return [
        { key: 'home', icon: '🏠', label: t('Գլխավոր'), href: '/shop' },
        { key: 'orders', icon: '🧾', label: t('Պատվերներ'), href: step('orders') },
        { key: 'cart', icon: '🛒', count: 0, label: t('Զամբյուղ'), href: step('cart'), center: true },
        { key: 'chat', icon: '💬', label: t('Չաթ'), href: '/chats', badge: chat },
        { key: 'me', icon: '👤', label: t('Ես'), href: '/shop/profile' },
        { key: 'sup', icon: '🏭', label: t('Մատակարարներ'), href: step('sup') },
        { key: 'debts', icon: '💳', label: t('Հաշիվներ'), href: step('debts') },
        { key: 'log', icon: '📒', label: t('Մատյան'), href: '/log' },
        { key: 'rep', icon: '📊', label: t('Հաշվետվություն'), href: '/reports' },
        { key: 'live', icon: '🟢', label: t('Live շուկա'), href: '/market' },
        { key: 'biz', icon: '🏢', label: t('Իմ բիզնեսը'), href: step('biz') },
        { key: 'compl', icon: '🚩', label: t('Բողոքներ'), href: '/complaints' },
        { key: 'work', icon: '💼', label: t('Աշխատանք'), href: '/work' },
      ];
    }
    if (session.kind === 'employee') {
      const common = [
        { key: 'chat', icon: '💬', label: t('Չաթ'), href: '/chats', badge: chat },
        { key: 'me', icon: '👤', label: t('Ես'), href: '/account' },
      ];
      if (session.role === 'driver')
        return [
          { key: 'home', icon: '🏠', label: t('Կանգառներ'), href: '/driver' },
          { key: 'hist', icon: '🕓', label: t('Պատմություն'), href: '/driver/history' },
          { key: 'route', icon: '🧭', label: t('Ճանապարհ'), href: '/driver?tab=route', center: true },
          ...common,
          // §74. վարորդ՝ միայն իր գործը (+ 💼 Աշխատանք)
          { key: 'work', icon: '💼', label: t('Աշխատանք'), href: '/work' },
        ];
      // նույն հաշվարկը, ինչ /manager-ում. մենեջեր՝ իր գնորդների նորերը (+ գրված պատվերներ), ներքին աշխատող՝ իրեն փոխանցվածները
      const me = employees.find((e) => e.id === session.employeeId);
      const all = session.role === 'admin';
      const hasTeam = !!me && employees.some((e) => e.firmId === me.firmId && e.id !== me.id && (e.role === 'staff' || e.role === 'driver'));
      const open = (st: string) => st === 'sent' || st === 'accepted' || (!hasTeam && (st === 'preparing' || st === 'on_the_way'));
      const waiting = !me ? 0
        : session.role === 'staff'
          ? orders.filter((o) => (o.assigneeId === me.id || o.recipients.includes(me.id)) && o.status === 'preparing' && !o.packedAt && o.packState !== 'review').length
          : orders.filter((o) => o.firmId === me.firmId && (all || o.managerId === me.id) && open(o.status)).length
            + textOrders.filter((t) => t.status === 'new' && t.firmId === me.firmId && (all || t.managerId === me.id)).length;
      if (session.role === 'admin')
        return [
          { key: 'home', icon: '🏠', label: t('Գլխավոր'), href: '/admin' },
          { key: 'orders', icon: '🧾', label: t('Պատվերներ'), href: '/manager?tab=orders', badge: waiting },
          { key: 'invite', icon: '➕', label: t('Հրավիրել'), href: '/admin?tab=people', center: true },
          ...common,
          { key: 'lines', icon: '🛣', label: t('Գծեր'), href: '/admin?tab=lines' },
          { key: 'shops', icon: '🏪', label: t('Գնորդներ'), href: '/admin?tab=shops' },
          { key: 'pay', icon: '💳', label: t('Վճարումներ'), href: '/manager?tab=payments' },
          { key: 'log', icon: '📒', label: t('Մատյան'), href: '/log' },
        { key: 'rep', icon: '📊', label: t('Հաշվետվություն'), href: '/reports' },
          { key: 'stock', icon: '📦', label: t('Պահեստ'), href: '/firm/stock' },
          { key: 'prod', icon: '🛒', label: t('Ապրանքներ'), href: '/firm/products' },
          { key: 'firm', icon: '🏢', label: t('Ֆիրմա'), href: '/admin?tab=firm' },
          { key: 'live', icon: '🟢', label: t('Live շուկա'), href: '/market' },
          { key: 'work', icon: '💼', label: t('Աշխատանք'), href: '/work' },
        ];
      const manager = session.role === 'manager';
      const kind = staffKind(me?.department);
      return [
        { key: 'home', icon: '🏠', label: t('Գլխավոր'), href: '/manager' },
        { key: 'orders', icon: '🧾', label: t('Պատվերներ'), href: '/manager?tab=orders', badge: waiting },
        manager
          ? { key: 'new', icon: '➕', label: t('Պատվեր'), href: '/manager?tab=pick', center: true }
          : { key: 'stock', icon: '📦', label: t('Պահեստ'), href: '/firm/stock', center: true },
        ...common,
        ...(manager ? [{ key: 'shops', icon: '🏪', label: t('Գնորդներ'), href: '/manager?tab=shops' }, { key: 'line', icon: '🛣', label: t('Իմ գիծը'), href: '/manager?tab=line' }] : []),
        // §101. ինքնուրույն մենեջեր՝ թիմ դեռ չունի → «Իմ թիմը»՝ այստեղ (թիմ ունենալուց հետո՝ գլխավոր էջի քառակուսի)
        ...(manager && !hasTeam && !firmHasAdmin(employees, firms.find((f) => f.id === me?.firmId)) ? [{ key: 'team', icon: '👥', label: t('Իմ թիմը'), href: '/manager/team' }] : []),
        // §120. ղեկավար չունեցող մենեջերը՝ «📦 Պահեստ» (գույքագրում, մուտք)
        ...(manager && !firmHasAdmin(employees, firms.find((f) => f.id === me?.firmId)) ? [{ key: 'stock', icon: '📦', label: t('Պահեստ'), href: '/firm/stock' }] : []),
        // §74. ներքին աշխատողը տեսնում է միայն իր գործը. պահեստ՝ առանց 💳/📊, հաշվապահ՝ 💳 📊 📒
        ...(manager || kind !== 'warehouse' ? [{ key: 'pay', icon: '💳', label: t('Վճարումներ'), href: '/manager?tab=payments' }] : []),
        { key: 'issues', icon: '⚠️', label: t('Խնդիրներ'), href: '/manager?tab=issues' },
        // §119. պահեստին «🛒 Ապրանքներ» պետք չէ. նոր ապրանքը՝ «📦 Պահեստ» → «➕ Նոր ապրանք»
        ...(perms.includes('products') && (manager || kind !== 'warehouse') ? [{ key: 'prod', icon: '🛒', label: t('Ապրանքներ'), href: '/firm/products' }] : []),
        { key: 'log', icon: '📒', label: t('Մատյան'), href: '/log' },
        ...(manager || kind === 'accounting' ? [{ key: 'rep', icon: '📊', label: t('Հաշվետվություն'), href: '/reports' }] : []),
        ...(manager ? [{ key: 'live', icon: '🟢', label: t('Live շուկա'), href: '/market' }] : []),
        { key: 'work', icon: '💼', label: t('Աշխատանք'), href: '/work' },
      ];
    }
    return [];
  }

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ marginHorizontal: 10, marginBottom: Math.max(insets.bottom, 10), marginTop: 4, backgroundColor: colors.navBg, borderWidth: 1, borderColor: colors.navBorder, borderRadius: 24, overflow: 'hidden',
        shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
      <ScrollView ref={ref as never} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 4, paddingVertical: 6 }}>
        {items.map((it) =>
          it.center ? (
            <Pressable key={it.key} accessibilityRole="button" accessibilityLabel={it.label} onPress={() => router.navigate(it.href as Href)}
              style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', marginHorizontal: (CENTER_W - 56) / 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <AppIcon emoji={it.icon} size={26} color="#FFFFFF" />
                {it.count ? <Text style={{ fontSize: 15, fontWeight: '400', color: '#FFFFFF' }}>{it.count}</Text> : null}
              </View>
            </Pressable>
          ) : (
            <Pressable key={it.key} accessibilityRole="tab" accessibilityLabel={it.label} accessibilityState={{ selected: it.key === active }} onPress={() => router.navigate(it.href as Href)}
              style={{ width: ITEM_W, alignItems: 'center', justifyContent: 'center', minHeight: 52 }}>
              <AppIcon emoji={it.icon} size={23} active={it.key === active} />
              <Text style={{ fontSize: 11.5, color: it.key === active ? iconColor(it.icon) : colors.textMuted, fontWeight: it.key === active ? '800' : '500' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1}>{it.label}</Text>
              {it.badge ? (
                <View style={{ position: 'absolute', top: 0, right: 12, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '400' }}>{it.badge}</Text>
                </View>
              ) : null}
            </Pressable>
          ),
        )}
      </ScrollView>
    </View>
  );
}
