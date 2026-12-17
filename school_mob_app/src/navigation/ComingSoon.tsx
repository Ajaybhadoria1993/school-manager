import React from 'react';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard } from '@/shared/ui/states';

export function ComingSoon({
  title,
  onBack,
  tab,
  off,
}: {
  title: string;
  onBack?: () => void;
  tab?: boolean;
  /** The super admin switched this off for the school. */
  off?: boolean;
}) {
  return (
    <PageScreen title={title} onBack={onBack} tab={tab}>
      <EmptyCard
        icon={off ? 'lock' : 'clock'}
        text={
          off
            ? 'This feature is turned off for your school. Please contact EduCentrex.'
            : 'This page is coming to the app. Use the website for now.'
        }
      />
    </PageScreen>
  );
}
