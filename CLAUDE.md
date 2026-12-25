# EduCentrex: School ERP

`backend/` (Express, TypeScript, MongoDB) and `FrontEnd-React/` (Vite, React). Each folder has its own CLAUDE.md with its rules.

## Testing (the owner's rule)

- [TESTING.md](TESTING.md) is a playbook, never a status log (no results are saved there). Build every feature to be unbreakable: list all its cases
  first, write the failing tests first (TDD), check the wiring (routes, guards, tenant isolation, `npm run test:contracts`), then try to break it
  the way a real user would (double clicks, two users at once, refresh, wrong role, junk input), load-test it on the test database, and run the
  module's other tests and typecheck. End every feature with a short list of suggestions in chat.
- Run only the related tests with each change. Run the full frontend and backend checks only when the owner writes **SAB TEST CHALAO**, and
  report the result in chat.
