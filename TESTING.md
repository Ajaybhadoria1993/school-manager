# Testing: kya test hona hai

## Poore tests shuru karne ki line

Chat mein bas ye likhiye:

> **SAB TEST CHALAO**

Tab tak poore tests nahi chalte. Har badlaav ke saath sirf usse jude chhote tests chalte hain (1-2 minute).

## "SAB TEST CHALAO" likhne par kya hota hai

| Kram | Kya | Command | Kahan se |
|---|---|---|---|
| 1 | Frontend ke saare tests | `npm test` | `FrontEnd-React` |
| 2 | Frontend typecheck | `npm run typecheck` | `FrontEnd-React` |
| 3 | Frontend lint | `npm run lint` | `FrontEnd-React` |
| 4 | Frontend build | `npm run build` | `FrontEnd-React` |
| 5 | Backend ke saare tests | `npm test` | `backend` |
| 6 | Backend typecheck | `npm run typecheck` | `backend` |
| 7 | Chalte server naya code de rahe hain | `localhost:5000` aur `localhost:5173` | |
| 8 | Neeche "Poore test baaki" ki har line ka result likhna, aur pass hue kaam ko "Pass ho chuka" mein le jaana | | |

- Lagbhag **50 minute** (frontend 10, backend 40).
- Backend ke liye Docker wala MongoDB chalu hona chahiye (`docker ps`). Ek samay mein ek hi backend test run (sab ek hi test database use karte hain).
- Tests PowerShell se chalane hain, path `E:\School\school-manager\...` (capital **E**).
- Koi test load ki wajah se fail ho to use akele dobara chalakar hi "fail" maana jaata hai.

## Poore test baaki

Naya badlaav hote hi uski ek line yahan judti hai.

| # | Badlaav | Chhote tests (pass ho chuke) | Browser mein aap kya dekhein |
|---|---|---|---|
| 1 | **Letters**: tab, joining aur experience letter, Settings > Letter templates, My letters | `backend/src/main/letters`, `pages/letters`, `LetterTemplates.test` | Letter banayein, Download / Print se PDF; template badlein; teacher login mein My letters aur notification |
| 2 | **Teacher "Has left"** classes hone par bhi; "Give their classes to" marzi par; baad mein experience letter | `teacherLeaving.test`, `Teachers.test`, `TeacherDetail.test` | Classes wale teacher ko left karein (kisi ko diye bina, aur dekar); timetable dekhein; Make experience letter |
| 3 | **Left teacher ka page**: photo aur resume upload band, Bring back par tick wali window | `TeacherDetail.test` | Left teacher kholein, buttons band hain; Bring back bina tick ke na chale |
| 4 | **Left hote hi logout**: login band, khula tab sign-in page par; padhane wale principal ka login bhi | `realtime.test`, `teacherLeaving.test`, `NotificationsBell.test` | Teacher ko doosre browser mein login rakhein aur left karein: wo turant bahar ho; login na ho paye |
| 5 | **Letters filter**: Experience letter given / not given | `Letters.test` | Letters ke dropdown se dono chunein |
| 6 | **Staff "Make active"** par tick wali window | `StaffDirectory.test` | Inactive staff par Make active dabayein |
| 7 | **Side menu**: nayi headings aur naya order, "Manage school" row hata di, top bar ka chhota label wahi heading | `components/layout`, `pages/letters`, `src/routes` (144 / 144), typecheck, layout ka lint | Admin, teacher aur parent login mein menu dekhein; har page khole; menu fold karke aur phone width par bhi |
| 8 | Parents wali **"Leave requests" ab "Student leave"** (menu, top bar, page heading, dashboard card) | `navConfig.test`, `pages/leaves`, `SchoolDashboard.test` (102 / 102) | Menu aur dashboard card se Student leave kholein; Leave & arrangements ka "Leave requests" tab waisa hi ho |
| 9 | **Give login access** pehle se tick (Add staff, Add teacher); staff role "Transport in-charge" ab **Transport manager** | Frontend `src/utils`, staff, teacher, permissions, transport (945 / 945); backend staff, transport, permissions; dono typecheck | Bina email ke teacher / staff banane ke liye tick hatayein; purane teacher ko Change karke Save karein; Transport manager banayein, email link se login karein: menu mein Transport ho, Students / Fees na ho; Permissions mein uske tick dekhein |
| 10 | Add staff: Accountant + "Also a teacher" par **galat line** ("keeps the Accountant login") hata di | `pages/staff`, typecheck | Add staff mein Also a teacher on karein: line sirf Principal chunne par dikhe |

## Pass ho chuka (poore tests mein)

| Date | Kya | Result |
|---|---|---|
| 2026-11-29 | Fees: badi "Change fees" window, New / Old student ki fees, beech session mein chhodne wale student ki fees | Frontend 2889 / 2889, backend 2025 / 2025 |
| 2026-11-29 | Letters (sirf frontend; backend ka poora run beech mein roka gaya, isliye line 1 abhi upar hai) | Frontend 2917 / 2917, build theek |

Fees wale kaam ko browser mein aapne na dekha ho to: Fee structure ke New / Old tab, Add student mein New ya Old, aur student ko Make inactive karte waqt fees wali window.

## Dhyan rahe

Abhi tak ka kaam **commit nahi** hua hai.
