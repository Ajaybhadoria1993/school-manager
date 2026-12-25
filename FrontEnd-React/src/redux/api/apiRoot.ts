import { academicsApi } from "./academicsApi";
import { authApi } from "./authApi";
import { classroomApi } from "./classroomApi";
import { dashboardApi } from "./dashboardApi";
import { attendanceApi } from "./attendanceApi";
import { documentsApi } from "./documentsApi";
import { examsApi } from "./examsApi";
import { notificationsApi } from "./notificationsApi";
import { chatApi } from "./chatApi";
import { onboardingApi } from "./onboardingApi";
import { permissionsApi } from "./permissionsApi";
import { transportApi } from "./transportApi";
import { feesApi } from "./feesApi";
import { accountsApi } from "./accountsApi";
import { expensesApi } from "./expensesApi";
import { eventsApi } from "./eventsApi";
import { payrollApi } from "./payrollApi";
import { inquiriesApi } from "./inquiriesApi";
import { requestsApi } from "./requestsApi";
import { lettersApi } from "./lettersApi";
import { profileApi } from "./profileApi";
import { staffApi } from "./staffApi";
import { studentsApi } from "./studentsApi";
import { tenantApi } from "./tenantApi";
import { timetableApi } from "./timetableApi";
import { studentPickupApi } from "./studentPickupApi";
import { phoneUploadApi } from "./phoneUploadApi";
import { subscriptionApi } from "./subscriptionApi";
import { historyApi } from "./historyApi";
import { loginActivityApi } from "./loginActivityApi";
import { whatsappApi } from "./whatsappApi";
import { roleChangeApi } from "./roleChangeApi";
import { monitoringApi } from "./monitoringApi";

/**
 * Every RTK Query slice of the app. store.ts builds the reducers and the middleware from this list, so a new
 * slice (src/redux/api/*Api.ts) must be added here or it is never wired in.
 */
export const allApiSlices = [authApi, tenantApi, onboardingApi, academicsApi, studentsApi, timetableApi, classroomApi, examsApi, attendanceApi, notificationsApi, staffApi, dashboardApi, permissionsApi, transportApi, feesApi, documentsApi, profileApi, lettersApi, inquiriesApi, requestsApi, accountsApi, expensesApi, eventsApi, payrollApi, studentPickupApi, phoneUploadApi, chatApi, subscriptionApi, historyApi, loginActivityApi, whatsappApi, roleChangeApi, monitoringApi];
