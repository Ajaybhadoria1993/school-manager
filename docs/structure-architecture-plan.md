# Structure aur architecture: audit aur plan

Branch: `structure_and_architecture_change` (main `a74392a` se). Audit ki tareekh: 2026-12-20.
Abhi sirf planning hai, koi code nahi badla. Audit code padh kar aur search se hua hai; tests aur load test nahi chalaye.

**Target:** 100-200 schools, lagbhag 10,000 students.

## 1. Seedha jawab

| Sawaal | Haalat | Short me |
| :-- | :-- | :-- |
| DB design | **Achha** | 10,000 students MongoDB ke liye chhota load hai. Schema sahi hai; kami operations me hai (history ka size, backup, migrations). |
| Backend API | **Achha, safai chahiye** | Module-wise structure, validation, ek jaisa response, tests. Helpers baar-baar copy hue hain. |
| Folder structure | **Achha** | Feature-wise folders sab jagah. Kuch folders aur files bahut bade ho gaye. |
| Readable / AI jaisa | **Theek-thaak** | Naam saaf hain. Bahut lambi lines aur comments me history ki kahani padhne ko bhaari banati hai. |
| Constants / config | **Aadha** | Module constants hain, par kai values do-teen jagah likhi hain. |

Rewrite ya re-architecture ki zaroorat **nahi** hai. Jo chahiye wo safai hai, chhote-chhote steps me.

## 2. Database

### Jo sahi hai (ise nahi chhedna)

- Har school ka data `tenantId` se alag, aur ye code se zabardasti lagu hai (`tenantScope` plugin), isolation tests ke saath.
- Student, Guardian aur Enrolment alag records: naya saal purane saal ko overwrite nahi karta.
- Business rules unique indexes se pakke hain (ek admission number, ek roll number, ek din ki ek attendance).
- Indexes `tenantId` se shuru hote hain. Temporary data (OTP, tokens, notifications, locations) apne aap delete hota hai.
- Fee account par do log ek saath likhein to data nahi bigadta (`optimisticConcurrency`).
- Files Cloudflare R2 me ja sakti hain (live par on hai).

### Jo kami hai

| # | Kami | Asar | Kya karein |
| :-- | :-- | :-- | :-- |
| D1 | `ChangeLog` (history) kabhi delete nahi hota; chat bhi nahi | Sabse tez badhne wala data yahi hoga | Pehle live par size naapein, phir aap tay karein kitne saal rakhna hai |
| D2 | Server start hone par `syncIndexes()` chalta hai | Jo index schema me nahi wo **drop** ho jata hai; bada data ho to start dheema | Index changes ko deploy ke alag step me le jaayein |
| D3 | Migrations 4 alag scripts hain, record nahi ki kaunsi chali | Test aur live alag haalat me ho sakte hain | `migrations/` folder + DB me applied list |
| D4 | MongoDB akela node, replica set nahi: transactions nahi, backup din me ek baar | Server kharab hua to 24 ghante tak ka data (fees bhi) ja sakta hai | Alag infra kaam: single-node replica set + oplog backup, ya zyada baar backup |
| D5 | Paisa decimal `Number` me hai | Totals me paise ka farak aa sakta hai | Storage **nahi** badalna; rounding ek hi helper se |
| D6 | Is scale par load test nahi hua | Kaunsa page dheema hoga, pata nahi | Test DB me 200 schools / 10,000 students daal kar dheeme queries naapein |

D1 ka andaza (naapa nahi hai): 200 schools, har school me roz 200 saves, 220 din = saal me lagbhag 90 lakh records.

API abhi ek hi copy chal sakti hai (reminders, socket.io aur rate limit memory me hain). Is scale par ye theek hai.

## 3. Backend API

### Jo sahi hai

- `main/<feature>/{controllers,services,models,routes/v1,schemas,__tests__}`: ek jaisa pattern.
- Zod validation, `sendOk` / `sendCreated`, `ApiError`, `/api/v1` versioning.
- TypeScript strict; poore backend me `any` sirf 8 jagah.
- `config/env.ts` production me galat secrets par server start hi nahi hone deta.

### Jo theek karna hai

**Copy hue helpers** (tests chhod kar):

| Cheez | Kitni jagah |
| :-- | :-- |
| `tenantOf` / `who` (user ka school nikalna) | 19 |
| `body` helper | 19 |
| `idOf` helper | 17 |
| `DAY_MS` | 16 |
| ObjectId ka regex | 28 |
| `person` sub-schema | 12 |
| Mobile number regex | 9 |
| `escapeRegex` | 5 |

**Constants:**

- `constants.ts` files me 354 constants, unke bahar 510. Sabko hilana zaroori nahi: jo ek hi file me use hota hai wo wahin theek hai.
- Error codes (`"CLASS_NOT_FOUND"` wagairah) khule strings hain aur frontend inhi par faisla karta hai. Ek typed `ErrorCode` list banani chahiye.
- Role naam 230 lines me seedhe likhe hain. `USER_ROLES` hai, par roles ke group ek jagah nahi.
- **Ek naam, alag value** (inhe merge **nahi** karna, ye alag rules hain): `MAX_NOTE` 200/300/500, `MAX_AMOUNT` teen values, `MAX_REFERENCE` 40/60, `MAX_PERIODS_PER_WEEK` 20/70.

**Tooling:** backend me ESLint aur Prettier dono nahi hain.

### Demand draft wala bug: isi branch par fix (2026-12-20)

Fees me demand draft `dd` save hota hai, par day book ki list `demand_draft` dhoondti thi
([reports.service.ts](../backend/src/main/accounts/services/reports.service.ts), `MODE_LABELS`). Ab `dd` hai. Test likha hai,
abhi chalaya nahi. Ye copy hui lists ka nuksaan dikhata hai.

## 4. Web app (`FrontEnd-React`)

Sahi: `pages`, `components/<feature>`, `redux/api`, `types`, `constants`, `utils` saaf alag; API calls sirf RTK Query se.

Theek karna hai:

- Route ke address string ke roop me bikhre hain (151 `to=` / `navigate`) → `constants/routes.ts`.
- Role naam 195 lines me → `constants/roles.ts`.
- Months ki list 18 jagah → ek date helper.
- 33 files 400 lines se badi (`studentImport.ts` 1513, `StudentImport.tsx` 1150, `AccountDialogs.tsx` 829).
- 141 jagah raw hex colour, jabki apna rule mana karta hai. Print/chart wale jaayaz ho sakte hain, ek-ek dekhna hoga.
- `educentrex-login.zip` git me pada hai; lagta hai faltu hai, poochh kar hatayein.

## 5. Mobile apps

Sahi: `core/` aur `features/` structure, ESLint aur Prettier lage hue.

Dono apps me ek naam ki kai `core/` aur `shared/ui/` files lagbhag same hain (copy-paste). Shared package banana abhi
**mat** karein: Android build aur Docker dono ka setup badalna padega. Pehle web aur backend.

## 6. Padhne me AI jaisa kyun lagta hai

- Lambi lines: backend me 413, web me 762 lines 200 characters se badi.
- Comments me tareekh aur "owner ne kaha" wali history (backend aur web me lagbhag 700-700 lines). Comment me **kyun**
  rehna chahiye; **kab** aur **kisne** git aur `docs/` me.
- Bahut badi files, jinme kai kaam ek saath hain.

## 7. Kuch break na ho: pakke rules

1. API ke URL, request aur response ka shape nahi badalna. Play Store wale purane apps inhi par chalte hain.
2. DB ke collection, field aur index ke naam nahi badalne.
3. Ek commit me ek hi tarah ka kaam: formatting, ya move, ya logic. Kabhi mix nahi.
4. Refactor commit me bug fix nahi; bug alag commit.
5. Pehle test server (`test` branch), aapki haan ke baad `main`.
6. Har phase ke baad poore related checks; fail hua to aage nahi.

## 8. Plan

### Phase 0: safety net (code badalne se pehle)

- Poora test run (**SAB TEST CHALAO**) karke abhi ki haalat likh lein.
- Teen "snapshot" tests: saare API routes (`src/test/routeList.ts` pehle se hai), har model ke indexes, saare error codes.
  Refactor me kuch gayab hua to test turant fail hoga.
- CI me tests jodein (abhi sirf typecheck, lint aur build hota hai; mobile apps CI me nahi).

**Pass:** sab hara, snapshots commit.

**Haalat (2026-12-20):**

- [x] Teen snapshot tests: `backend/src/contracts` (routes aur har route ke guards, database ke collections/fields/limits/indexes, error codes)
- [x] GitHub checks me `npm run test:contracts`. Poore tests CI me nahi jode, kyunki `checks.yml` ka rule hai ki wo aapke kehne par chalte hain
- [x] Poora test run (**SAB TEST CHALAO**, 2026-12-20): web 3737/3737; backend 3469/3471, baaki 2 Sunday wala test tha, theek kiya. Detail `TESTING.md` me
- [x] Code review ki 6 findings: contract tests ab har middleware, mount path, `select` / `validate`, code ki ginti aur regex flags bhi pakadte hain
- [ ] Commit, push aur pull request, phir GitHub checks dekhna (sirf branch push se checks nahi chalte)

In snapshots me **nahi** aata: response ka shape (ye maujooda tests sambhalte hain), controller/service ke andar ke permission
checks, aur web/mobile apps. Web ke page addresses ka snapshot `routes.ts` banane se pehle (Phase 2) jodna chahiye.

### Phase 1: formatting aur lint

- Backend aur web me Prettier + ESLint (lambi lines isi se theek hongi).
- Sirf tool ka output, haath se koi badlav nahi.
- Abhi saari remote branches main me merged hain, isliye ye sahi waqt hai. Anuj ya kisi ke paas bina push ka kaam ho to pehle merge karein.

**Pass:** minified build output pehle aur baad me same (logic nahi badla iska saboot), tests hare.

### Phase 2: constants aur shared helpers

Is order me, ek-ek commit: `utils/request.ts` (`tenantOf`, `body`, `idOf`) → `constants/time.ts` aur `constants/patterns.ts` →
`ErrorCode` → roles aur unke groups → payment mode labels → web me `routes.ts`, `roles.ts`, dates.

Rule: constant tab banayein jab value do ya zyada jagah use ho, ya business rule / setting ho. `status === "active"`
jaise typed strings ko TypeScript pehle hi check karta hai; unhe badalna faltu churn hai.

**Pass:** values bilkul same, snapshots same, tests hare.

### Phase 3: folders aur badi files

- Sirf move aur split, ek module ek baar.
- Backend: `students`, `exams`, `timetable`, `classroom` ke `services/` me sub-folders (jaise `admission/`, `promotion/`, `import/`).
- Web: badi pages/dialogs ko unke component folder me todna.
- `main/` ka naam `modules/` karna optional hai; har import badlega, faayda kam. Meri salah: rehne dein.

**Pass:** typecheck, tests, snapshots; badli screens test server par haath se dekhein.

### Phase 4: comments aur docs

- Tareekh aur history hata kar sirf "kyun" rakhein; zaroori faisle `docs/` me.
- `CLAUDE.md` me naye rules (constants, helpers, file size) likhein, taaki aage ka code bhi waisa hi bane.

### Phase 5: DB aur operations (alag, ek-ek karke)

D3 migrations → D2 indexes → D6 load test → D1 history retention → D4 backup / replica set.
Har ek se pehle backup, aur test server par pehle.

### Phase 6: mobile apps

Wahi safai; naya Play build chahiye, isliye aakhir me.

## 9. Aapke faisle chahiye

1. History (`ChangeLog`) kitne saal rakhni hai? (school record ka sawaal hai)
2. Comments se tareekh aur "owner" wali lines hata sakte hain?
3. Mobile apps abhi shaamil karein ya web + backend ke baad?
