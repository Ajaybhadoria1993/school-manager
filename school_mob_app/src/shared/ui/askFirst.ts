/** "Are you sure?" before a tap that does its work at once (2027-01-01, the owner: one tap by mistake must change nothing), as on the website. */
import { Alert } from 'react-native';

/** `go` runs only after `yes`. `danger`: something is taken away. */
export const askFirst = (
  say: string,
  yes: string,
  go: () => void,
  { danger = false, onCancel }: { danger?: boolean; onCancel?: () => void } = {},
) =>
  Alert.alert('Are you sure?', say, [
    { text: 'Cancel', style: 'cancel', onPress: onCancel },
    { text: yes, style: danger ? 'destructive' : 'default', onPress: go },
  ]);

/** Before a child is marked Absent, and before Absent is taken off. `where`: the line of a split paper. */
export const askAbsent = (
  name: string,
  absent: boolean,
  go: () => void,
  where?: string,
) => {
  const place = where ? ` in ${where}` : '';
  if (absent) {
    askFirst(`${name} will be marked absent${place}.`, 'Yes, absent', go);
  } else {
    askFirst(`Absent will be taken off ${name}${place}.`, 'Yes, take it off', go);
  }
};
