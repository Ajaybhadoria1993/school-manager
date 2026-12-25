# EduCentrex: School ERP

`backend/` (Express, TypeScript, MongoDB) and `FrontEnd-React/` (Vite, React). Each folder has its own CLAUDE.md with its rules.

## Testing (the owner's rule)

- **Do not write new tests** (the owner's rule, 2026-12-25). We test: run the module's existing tests and try to break the feature by hand, as
  [TESTING.md](TESTING.md) says, which holds no results. Build every feature to be unbreakable: think through its cases (nothing is written down), check the wiring (routes, guards,
  tenant isolation, `npm run test:contracts`), try to break it like a real user, run the related existing tests and typecheck, and end with a short
  list of suggestions in chat. A test that already exists and fails is looked at with the owner, not changed to turn it green.
- Run only the related tests with each change. Run the full frontend and backend checks only when the owner writes **SAB TEST CHALAO**, and
  report the result in chat.
