// Ծանուցումներ (Android / iPhone)։ Կայքում (web) չեն աշխատում։
// Աշխատում են միայն իսկական հավելվածում (EAS build), երբ app.json-ում կա EAS projectId։
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function registerPush(userId: string) {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return; // դեռ EAS նախագիծ չկա
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Պատվերներ և հաղորդագրություններ', importance: Notifications.AndroidImportance.HIGH });
      // §141. գովազդային ծանուցումները՝ առանձին խումբ. մարդը հեռախոսի կարգավորումներում կարող է անջատել միայն դրանք
      await Notifications.setNotificationChannelAsync('ads', { name: '📣 Առաջարկներ', importance: Notifications.AndroidImportance.DEFAULT });
    }
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
  } catch {
    // ծանուցումները պարտադիր չեն հավելվածի աշխատանքի համար
  }
}

/** §120. ծանուցման վրա սեղմելիս՝ ճիշտ էջը ({tab:'items'} → «📋 Իմ ապրանքները», {url}՝ այդ էջը). կայքում՝ ոչինչ */
export function usePushTap(kind: string | undefined) {
  useEffect(() => {
    if (Platform.OS === 'web' || !kind) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      const data = r?.notification.request.content.data as { tab?: string; url?: string } | undefined;
      if (data?.tab === 'agent' && kind === 'shop') router.push('/shop/cart');
      else if (data?.tab === 'items') router.push(kind === 'shop' ? '/shop/orders?tab=items' : '/manager?tab=orders&sub=items');
      // §145. {url:'/shop/prices'} և այլն՝ հենց այդ էջը
      else if (typeof data?.url === 'string' && data.url.startsWith('/')) router.push(data.url as never);
      else return;
      void Notifications.clearLastNotificationResponseAsync();
    };
    void Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [kind]);
}
