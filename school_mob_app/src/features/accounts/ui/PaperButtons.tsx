/**
 * What the school does with a paper (fee receipt, salary slip, voucher): download the PDF into the phone, send it to the parent on WhatsApp (asked
 * once more, then it goes at once, as the school's own message), or tell the parents in their app. The downloaded file comes through a link that works 30 days.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { AppButton } from '@/shared/ui/AppButton';
import { showToast } from '@/shared/ui/toast';
import { downloadPaper, tellApp, whatsappPaper, type PaperKind, type PaperRef } from '../api';
import { confirmWhatsApp } from '../confirmWhatsApp';

/** The papers that go to a parent on WhatsApp, as the question before sending names them. */
const SENT_AS: Partial<Record<PaperKind, string>> = {
  'fee-receipt': 'The fee receipt',
  'fee-bill': 'The fee bill',
  'fee-total': 'The total receipt',
  'refund-voucher': 'The voucher of the money given back',
  'event-receipt': 'The event receipt',
};

type Doing = 'pdf' | 'whatsapp' | 'app' | null;

export function PaperButtons({
  paper,
  children,
}: {
  paper: PaperRef;
  /** One more button of the same paper (Cancel receipt), in the same lines of two. */
  children?: React.ReactNode;
}) {
  const [doing, setDoing] = useState<Doing>(null);
  const run = async (what: Exclude<Doing, null>, work: () => Promise<void>) => {
    setDoing(what);
    try {
      await work();
    } catch (e) {
      showToast(apiErrorMessage(e), true);
    } finally {
      setDoing(null);
    }
  };
  return (
    <View style={styles.row}>
      <View style={styles.half}>
        <AppButton
          title="Download"
          icon="download"
          ghost
          accessibilityLabel={
            paper.number ? `Download ${paper.number}` : 'Download'
          }
          loading={doing === 'pdf'}
          disabled={doing !== null}
          onPress={() =>
            void run('pdf', async () => {
              if (await downloadPaper(paper)) {
                showToast('Downloading. Find it in your Downloads.');
              }
            })
          }
        />
      </View>
      {paper.mobile ? (
        <View style={styles.half}>
          <FeatureGate features={['whatsapp']}>
          <AppButton
            title="WhatsApp"
            icon="send"
            ghost
            loading={doing === 'whatsapp'}
            disabled={doing !== null}
            onPress={() =>
              confirmWhatsApp(
                SENT_AS[paper.kind] ?? 'This paper',
                paper.mobile ?? '',
                () => whatsappPaper(paper),
                on => setDoing(on ? 'whatsapp' : null),
              )
            }
          />
          </FeatureGate>
        </View>
      ) : null}
      {paper.tellApp ? (
        <View style={styles.half}>
          <AppButton
            title="Send to app"
            icon="bell"
            ghost
            loading={doing === 'app'}
            disabled={doing !== null}
            onPress={() =>
              void run('app', async () => {
                const told = await tellApp(paper);
                showToast(
                  told > 0
                    ? `Sent to ${
                        told === 1 ? "the parent's" : `${told} parents'`
                      } app.`
                    : 'No parent of this child uses the app yet. Send it on WhatsApp.',
                  told === 0,
                );
              })
            }
          />
        </View>
      ) : null}
      {children ? <View style={styles.half}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  half: { flexGrow: 1, flexBasis: '45%' },
});
