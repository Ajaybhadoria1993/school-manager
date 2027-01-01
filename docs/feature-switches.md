# Feature switches (super admin)

The super admin switches features of one approved school off and on: **Schools > a school > Features**. A switched off feature stays visible in the school's website and staff app, grey and not clickable, so the school knows it exists. In the parent app only Chat goes.

## How it works

- `Tenant.disabledFeatures` on the school's own record (every medium and branch goes by it). Missing means everything is on, so no migration.
- The list of features and which address belongs to which: `backend/src/main/features/catalog.ts`.
- The server refuses a switched off feature with 403 `FEATURE_DISABLED` (checked in `requireAuth`), so an old app or a typed address cannot get round it. The super admin is never refused, and parents only for Chat.
- API: `GET` / `PUT /api/v1/tenants/:id/features` (super admin), body `{ "disabled": ["fees", "chat"] }`. The session (`/auth/me`, login) carries `tenant.disabledFeatures`.
- Web: `FrontEnd-React/src/features/` (`FeatureGate` greys a control; links and pages by `FEATURE_PATHS`). App: `school_mob_app/src/core/features/features.ts`, `shared/ui/FeatureGate.tsx`, `navigation/FeatureScreen.tsx`.
- On the website, the mouse on anything switched off shows a blurred cover saying "Upgrade your plan" (`features/UpgradeHint.tsx`). The app has no hover: there it is only greyed.
- An open web tab or app picks a change up when it comes back to the front (or on reload).

## Behaviour worth knowing

- **QR attendance off**: a school that marks by QR falls back to the "I am present" button.
- **WhatsApp off**: no automatic messages and no WhatsApp buttons. The separate "Allow for this school" switch (docs/whatsapp.md) still decides whether automatic messages are sent at all. The parent app's sign-in code is not affected.
- **Live tracking or Transport off**: drivers cannot start a trip and the driver link stops; ending a running trip still works (the driver's card, web and app, shows only End trip, and the phone stops sharing). The parent app says "Tracking off" for the bus at once; the route, stop and driver stay.
- **Documents off**: ID cards and certificates stop; adding and removing a student's photo goes by the photo switch only.
- **Chat off**: nobody of the school can read or send, parents too: the chat button goes from the parent app. The messages are kept (docs/chat.md).
- **Always on**: sign-in, dashboard, settings, subscription, permissions, students, teachers, staff, classes, academic years.

## Adding a feature

Add it to `catalog.ts` (entry and rule), its pages to `FEATURE_PATHS` (web) and `PAGE_FEATURES` (app), and wrap any control of it that sits on another page in `FeatureGate`.
