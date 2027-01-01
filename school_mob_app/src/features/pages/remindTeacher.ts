import { Alert } from 'react-native';
import { authedApi } from '@/core/network/apiClient';
import type { RowAction } from './types';

/** A teacher who has not given something on a day of the Teacher Daily Report: plain data, so it can travel to another screen. */
export interface RemindRef {
  teacherId: string;
  name: string;
  date: string;
  /** What they are asked for, a line per class ("Class 1: English (homework)"). The server decides the same. */
  owed: string[];
}

const send = ({ teacherId, date }: RemindRef) =>
  authedApi.post('/classroom/reminder/send', { teacherId, date });

/** The Remind button of the Teacher Daily Report (as the website's): asked once more, then it rings the teacher's bell and phone. */
export const remindAction = (who: RemindRef): RowAction => ({
  label: `Remind ${who.name}`,
  icon: 'bell',
  needs: ['progress.manage'],
  run: () =>
    new Promise((resolve, reject) => {
      Alert.alert(
        `Remind ${who.name}?`,
        `Not given yet:\n${who.owed.join('\n')}`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve('') },
          {
            text: 'Send',
            onPress: () =>
              void send(who).then(
                () => resolve(`${who.name} is reminded`),
                reject,
              ),
          },
        ],
        { cancelable: true, onDismiss: () => resolve('') },
      );
    }),
});
