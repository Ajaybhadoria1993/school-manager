// Runs once, when the database is empty: the login the API uses, limited to the app's own database.
const app = db.getSiblingDB("school_erp");
app.createUser({ user: "school_app", pwd: process.env.MONGO_APP_PASSWORD, roles: [{ role: "readWrite", db: "school_erp" }] });
