/** The children whose parents I may write to (docs/chat.md): the school's, or a class teacher's own class. A child opens the chat with the parent. */
import React from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { initialsOf } from '@/core/utils/dates';
import { Avatar } from '@/features/students/ui/Avatar';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { ListRow } from '@/shared/ui/kit';
import { Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { chatApi } from '../api';
import { studentLine, type ChatStudent } from '../model';

export const useChatStudents = (search: string) =>
  useInfiniteQuery({
    queryKey: queryKeys.chatStudents(search),
    queryFn: ({ pageParam }) => chatApi.students(search, pageParam),
    initialPageParam: 1,
    getNextPageParam: last =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    placeholderData: keepPreviousData,
  });

export function ChatStudents({
  list,
}: {
  list: ReturnType<typeof useChatStudents>;
}) {
  const navigation = useRootNavigation();
  const open = (student: ChatStudent) =>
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

  return (
    <>
      {list.data?.pages
        .flatMap(page => page.items)
        .map(student => (
          <ListRow
            key={student.id}
            lead={<Avatar text={initialsOf(student.name)} />}
            title={student.name}
            sub={studentLine(student)}
            right={
              student.classLabel ? (
                <AppText size={11} color={colors.muted}>
                  {student.classLabel}
                </AppText>
              ) : undefined
            }
            onPress={() => open(student)}
          />
        ))}
      {list.isFetchingNextPage ? (
        <Skeleton />
      ) : list.hasNextPage ? (
        <AppButton
          title="Show more"
          ghost
          onPress={() => void list.fetchNextPage()}
        />
      ) : null}
    </>
  );
}
