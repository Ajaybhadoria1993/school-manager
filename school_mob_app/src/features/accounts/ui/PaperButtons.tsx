/**
 * What the school does with a paper (fee receipt, salary slip, voucher): open the PDF, send it on WhatsApp, or tell the parents in their app. There is no
 * file saving here: the PDF opens in the phone's own viewer through a link that works 30 days, and is saved or shared from there.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { AppButton } from '@/shared/ui/AppButton';
import { showToast } from '@/shared/ui/toast';
import { openPaper, tellApp, whatsappPaper, type PaperRef } from '../api';

type Doing = 'pdf' | 'whatsapp' | 'app' | null;

export function PaperButtons({ paper }: { paper: PaperRef }) {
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
      <AppButton
        title="Open PDF"
        icon="file"
        ghost
        loading={doing === 'pdf'}
        disabled={doing !== null}
        onPress={() => void run('pdf', () => openPaper(paper))}
      />
      {paper.mobile ? (
        <AppButton
          title="WhatsApp"
          icon="send"
          ghost
          loading={doing === 'whatsapp'}
          disabled={doing !== null}
          onPress={() => void run('whatsapp', () => whatsappPaper(paper))}
        />
      ) : null}
      {paper.tellApp ? (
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
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { gap: 8 } });
