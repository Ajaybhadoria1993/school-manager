import React from 'react';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard } from '@/shared/ui/states';

export function ComingSoon({
  title,
  onBack,
  tab,
}: {
  title: string;
  onBack?: () => void;
  tab?: boolean;
}) {
  return (
    <PageScreen title={title} onBack={onBack} tab={tab}>
      <EmptyCard
        icon="clock"
        text="This page is coming to the app. Use the website for now."
      />
    </PageScreen>
  );
}
