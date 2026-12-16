// Runs once, when the database is empty: the login the API uses, limited to the app's own database.
// The test server uses a database of another name (docker-compose.staging.yml).
const name = process.env.MONGO_APP_DB || "school_erp";
db.getSiblingDB(name).createUser({ user: "school_app", pwd: process.env.MONGO_APP_PASSWORD, roles: [{ role: "readWrite", db: name }] });
