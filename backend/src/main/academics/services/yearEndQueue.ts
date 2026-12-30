import { makeQueue } from "../../../utils/queue";

/**
 * What ends a school's year, one at a time (2026-12-30): a change of the promotion list, of the next year's sections or of the running
 * year's last day, and the switch to the next year, which the server does by itself just after midnight (`YearRolloverService.runDue`). A
 * list opened again at the very moment its year starts would otherwise leave its students without a class. Nothing that runs here may ask
 * for another turn of the same school: it would wait for itself.
 */
export const yearEndInTurn = makeQueue();
