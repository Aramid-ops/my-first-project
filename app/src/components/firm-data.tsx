// SPEC §194. 🏢 Ֆիրմայի տվյալները՝ նույն ձևով, ինչ «Իմ տվյալները» (քարտ → պատուհան → ✏️ Փոխել)։
// Ղեկավարի «Ես» էջում և «Ֆիրմա» ներդիրում։
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { FirmProfile } from '@/components/firm-profile';
import { DataSheet } from '@/components/my-data';
import { WarehouseLocation } from '@/components/warehouse-location';
import { pickAndUpload } from '@/lib/media';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import type { Firm } from '@/lib/types';
import { Button, Logo } from '@/lib/ui';

export function FirmDataSheet({ firm }: { firm: Firm }) {
  const { updateFirm } = useStore();
  const [err, setErr] = useState<string | null>(null);
  return (
    <DataSheet title={t("Ֆիրմայի տվյալները")} name={firm.name}
      line={[firm.address, firm.phone].filter(Boolean).join(' · ')}
      avatar={<Logo name={firm.name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={48} />}
      incomplete={!firm.address || !(firm.categories ?? []).length}
      rows={[
        [t('Անուն'), firm.name],
        [t('Իրավաբանական անվանում'), firm.legalName],
        [t('ՀՎՀՀ'), firm.taxId],
        [t('Ինչ ենք մատակարարում'), (firm.categories ?? []).join(', ')],
        [t('Որտեղ ենք առաքում'), (firm.serviceAreas ?? []).join(', ')],
        [t('Հասցե'), [firm.district, firm.address].filter(Boolean).join(', ')],
        [t('Հեռախոս'), firm.phone],
        [t('Նվազագույն պատվեր'), firm.minOrderAmount ? formatAmd(firm.minOrderAmount) : null],
        [t('Մեր մասին'), firm.description],
      ]}
      edit={(done) => (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Logo name={firm.name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={64} />
            <Button kind="outline" label={t("Փոխել լոգոն")} onPress={async () => {
              const r = await pickAndUpload(`firm/${firm.id}`);
              if (r.url) setErr(await updateFirm({ logo_url: r.url }));
              if (r.error) setErr(r.error);
            }} />
          </View>
          {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
          {/* Գնորդները սա տեսնում են «Բոլոր մատակարարները» էջում */}
          <FirmProfile firm={firm} />
          <WarehouseLocation firm={firm} />
          <Button kind="outline" label={t("✓ Պատրաստ")} onPress={done} />
        </View>
      )} />
  );
}
