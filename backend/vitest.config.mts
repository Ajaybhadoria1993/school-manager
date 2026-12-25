import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/__tests__/**/*.test.ts"],
    testTimeout: 20000,
    hookTimeout: 20000,
    setupFiles: ["./src/test/setup.ts"],
    env: {
      NODE_ENV: "test",
      // Always the LOCAL docker mongo (docker compose up -d), never a cloud database:
      // the test setup drops this database when it finishes.
      MONGODB_URI: "mongodb://127.0.0.1:27017/school_erp_test",
      JWT_SECRET: "test-only-access-secret-not-for-production-use",
      REFRESH_TOKEN_SECRET: "test-only-refresh-secret-not-for-production-use",
      CLIENT_URL: "http://localhost:3000",
      SUPER_ADMIN_NAME: "Super Admin",
      SUPER_ADMIN_EMAIL: "superadmin@example.com",
      SUPER_ADMIN_PASSWORD: "Admin@123",
      // Rate limiters are skipped in tests unless a test flips DISABLE_RATE_LIMIT to "0".
      DISABLE_RATE_LIMIT: "1",
      LOGIN_RATE_LIMIT_MAX: "5",
      SMTP_HOST: "",
      // Files stay in the database, whatever backend/.env says, and no test can reach a real R2 bucket. TEST_FILE_STORAGE=memory runs
      // the same tests with files kept in the stand-in for R2.
      FILE_STORAGE: process.env.TEST_FILE_STORAGE || "db",
      R2_ENDPOINT: "",
      R2_BUCKET: "",
      R2_ACCESS_KEY_ID: "",
      R2_SECRET_ACCESS_KEY: "",
      // Off here whatever backend/.env says; google.test.ts and captcha tests set their own.
      GOOGLE_CLIENT_ID: "",
      TURNSTILE_SECRET_KEY: "",
      // Off here whatever backend/.env says: no test reaches Razorpay, a payment is the test step.
      RAZORPAY_KEY_ID: "",
      RAZORPAY_KEY_SECRET: "",
      RAZORPAY_WEBHOOK_SECRET: "",
      // The standard holidays (Diwali, Republic Day...) are off, so a test that takes attendance "today" does not depend on today being
      // one. The tests of the standard holidays switch them on (calendar.test.ts).
      STANDARD_HOLIDAYS: "off",
      // Exams and class tests are written on fixed days that are behind today, so the rule that refuses a passed day is off here
      // (pastDays.test.ts turns it on). The server reads this only under NODE_ENV=test.
      PAST_EXAM_DAYS: "allow",
    },
    // Several suites wipe shared collections between cases, so files must not run in parallel.
    fileParallelism: false,
  },
});
