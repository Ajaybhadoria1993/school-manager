import { useGetTeachersAwayQuery } from "../../redux/api/classroomApi";
import { TeachersAway } from "../classwork/TeachersAway";

/** On the home of a class teacher, Mother teacher or helper: who of their class's teachers is away. */
export function ClassTeachersAway() {
  const classes = useGetTeachersAwayQuery(undefined, { refetchOnMountOrArgChange: true }).data?.data.items;
  return classes && classes.length > 0 ? <TeachersAway classes={classes} showClass framed /> : null;
}
