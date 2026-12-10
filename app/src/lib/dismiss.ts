// SPEC §123. «✕» փակված քարտերը (հեռախոսում, ըստ տեղի). բանալին ներառում է ամսաթիվ/պատվեր, որ նոր դեպքում քարտը նորից գա
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

export function useDismissed(scope: string) {
  const key = `dismissed:${scope}`;
  const [set, setSet] = useState<Record<string, string>>({});
  useEffect(() => {
    AsyncStorage.getItem(key).then((raw) => setSet(raw ? JSON.parse(raw) : {})).catch(() => {});
  }, [key]);
  const dismiss = useCallback((k: string) => {
    setSet((x) => {
      // 90 օրից հին գրառումները՝ ջնջել, որ չկուտակվի
      const cut = Date.now() - 90 * 86400000;
      const next = Object.fromEntries(Object.entries({ ...x, [k]: new Date().toISOString() }).filter(([, at]) => new Date(at).getTime() > cut));
      AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, [key]);
  return { has: (k: string) => k in set, dismiss };
}
