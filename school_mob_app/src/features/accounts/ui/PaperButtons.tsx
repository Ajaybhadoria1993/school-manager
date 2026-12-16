/**
 * What the school does with a paper (fee receipt, salary slip, voucher): download the PDF into the phone, send it on WhatsApp, or tell the parents in
 * their app. The file comes through a link that works 30 days.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { AppButton } from '@/shared/ui/AppButton';
import { showToast } from '@/shared/ui/toast';
import { downloadPaper, tellApp, whatsappPaper, type PaperRef } from '../api';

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
            onPress={() => void run('whatsapp', () => whatsappPaper(paper))}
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
