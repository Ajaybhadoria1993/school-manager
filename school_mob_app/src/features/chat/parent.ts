/** The chat with a child's parent, opened from wherever the child is on the screen (docs/chat.md): the Students list of Chat, My class. */
import { useMutation } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useRootNavigation } from '@/navigation/routes';
import { showToast } from '@/shared/ui/toast';
import { chatApi } from './api';
import type { ChatStudent } from './model';

/** Opens the chat, or says why there is none yet. */
export function useOpenParent() {
  const navigation = useRootNavigation();
  return (student: ChatStudent) =>
    student.userId
      ? navigation.navigate('ChatThread', {
          userId: student.userId,
          name: student.parentName ?? student.name,
        })
      : showToast(
          student.parentName
            ? `${student.parentName} is not on chat yet. They need to open the latest EduCentrex Parent app once.`
            : `No parent is saved for ${student.name}.`,
          true,
        );
}

interface Child {
  id: string;
  name: string;
}

/** The longest search the server takes. */
const SEARCH_MAX = 60;

/** The child as Chat knows them. Found by name, told apart by id: two children can have one name. Null: I may not write to this parent. */
async function inChat({ id, name }: Child): Promise<ChatStudent | null> {
  for (let page = 1; ; page += 1) {
    const list = await chatApi.students(name.slice(0, SEARCH_MAX), page);
    const child = list.items.find(s => s.id === id);
    if (child || page >= list.totalPages) {
      return child ?? null;
    }
  }
}

/** A child's Chat button on a list that does not know the parent's login: it is asked for on the press. One at a time; `finding` is that child. */
export function useChatWithParent() {
  const open = useOpenParent();
  const find = useMutation({ mutationFn: inChat });
  return {
    finding: find.isPending ? find.variables.id : null,
    // Said here and not on the mutation: nothing opens once the list is left.
    chat: (child: Child) =>
      find.mutate(child, {
        onSuccess: found =>
          found
            ? open(found)
            : showToast(
                `You cannot write to the parent of ${child.name} now.`,
                true,
              ),
        onError: e => showToast(apiErrorMessage(e), true),
      }),
  };
}
