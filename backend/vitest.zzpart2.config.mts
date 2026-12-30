import base from "./vitest.config.mts";
export default { ...base, test: { ...base.test, env: { ...base.test.env, MONGODB_URI: "mongodb://127.0.0.1:27017/school_erp_merge2_test" } } };
