// Ծանուցումներ (Android / iPhone)։ Կայքում (web) չեն աշխատում։
// Աշխատում են միայն իսկական հավելվածում (EAS build), երբ app.json-ում կա EAS projectId։
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import { t } from './i18n';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function registerPush(userId: string) {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return; // դեռ EAS նախագիծ չկա
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: t('Պատվերներ և հաղորդագրություններ'), importance: AndroidImportance.HIGH });
      // §141. գովազդային ծանուցումները՝ առանձին խումբ. մարդը հեռախոսի կարգավորումներում կարող է անջատել միայն դրանք
      await Notifications.setNotificationChannelAsync('ads', { name: t('📣 Առաջարկներ'), importance: AndroidImportance.DEFAULT });
    }
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
  } catch {
    // ծանուցումները պարտադիր չեն հավելվածի աշխատանքի համար
  }
}

/** §120, §151, §167. ծանուցման վրա սեղմելիս՝ հենց այն էջը, որի մասին է ծանուցումը. կայքում՝ ոչինչ */
type PushData = { tab?: string; url?: string; orderId?: string; chatId?: string; firmId?: string; shopId?: string; paymentId?: string; textOrderId?: string; productId?: string; dealId?: string; supplyRequestId?: string };
export function usePushTap(kind: string | undefined) {
  useEffect(() => {
    if (Platform.OS === 'web' || !kind) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      const data = r?.notification.request.content.data as PushData | undefined;
      const shop = kind === 'shop';
      if (data?.tab === 'agent' && shop) router.push('/shop/cart');
      else if (data?.tab === 'items') router.push(shop ? '/shop/orders?tab=items' : '/manager?tab=orders&sub=items');
      // §145. {url:'/shop/prices'} և այլն՝ հենց այդ էջը
      else if (typeof data?.url === 'string' && data.url.startsWith('/')) router.push(data.url as never);
      else if (data?.chatId) router.push(`/chat/${data.chatId}`);
      else if (data?.orderId && shop) router.push(`/shop/order/${data.orderId}`);
      else if (data?.orderId && kind === 'employee') router.push(`/firm/order/${data.orderId}`);
      else if (data?.firmId && shop) router.push(`/shop/supplier/${data.firmId}`);
      else if (data?.shopId && kind === 'employee') router.push(`/firm/shop/${data.shopId}`);
      // §167. վճարում, 📝 պատվեր, ապրանք, Live շուկա
      else if (data?.paymentId) router.push(shop ? '/shop/debts' : '/manager?tab=payments');
      else if (data?.textOrderId && kind === 'employee') router.push('/manager?tab=orders');
      else if (data?.productId && kind === 'employee') router.push('/firm/products');
      else if (data?.dealId || data?.supplyRequestId) router.push('/market');
      else return;
      void Notifications.clearLastNotificationResponseAsync();
    };
    void Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [kind]);
}
