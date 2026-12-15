// Every line here describes what the code and the server do today (backend/src, school_mob_app, deploy/). Change it when they change.
import { LegalPage } from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const metadata = pageMeta("Security — How School Data Is Protected", "How EduCentrex protects school data: HTTPS, hashed passwords, short-lived sessions, role permissions, separation between schools, audit history and daily backups.", "/security");

const mail = <a href={`mailto:${SITE.email.support}`}>{SITE.email.support}</a>;

export default function Security() {
  return (
    <LegalPage
      title="Security"
      lead="What protects your school's records today, in plain words. We do not claim certifications we do not hold."
      path="/security"
      art="security"
      sections={[
        {
          id: "connection",
          heading: "Connection",
          body: (
            <ul>
              <li>The website, the app&apos;s interface to our server and the live updates use <strong>HTTPS</strong> (TLS), and browsers are told to use only HTTPS (HSTS).</li>
              <li>Release builds of the mobile apps are built to talk to an https server only.</li>
              <li>The server sends protective security headers with its answers.</li>
            </ul>
          ),
        },
        {
          id: "sign-in",
          heading: "Sign-in and sessions",
          body: (
            <ul>
              <li>Passwords are stored only as <strong>bcrypt hashes</strong>. They must have at least 8 characters with upper and lower case letters, a number and a symbol. Nobody, including us, can read them.</li>
              <li>A sign-in lasts through short-lived access tokens (15 minutes) and rotating refresh tokens (30 days). Each account has one session per kind of device.</li>
              <li>Invitation, sign-up and password-reset links are single-purpose, expire, and only a hash of them is stored.</li>
              <li>Parents sign in with their registered mobile number and a one-time code on WhatsApp. The app answers the same way for any number, so it cannot be used to find out which numbers are registered.</li>
              <li>Attempts are rate limited, and the web sign-in, sign-up and forgot-password forms are protected by a captcha (Cloudflare Turnstile).</li>
              <li>Disabling a user or suspending a school takes effect immediately.</li>
              <li>On phones, sign-in tokens are kept in the Android Keystore, and app data is excluded from Android backup.</li>
            </ul>
          ),
        },
        {
          id: "separation",
          heading: "One school never sees another",
          body: (
            <>
              <p>Every school record carries its school&apos;s identifier. A database query that does not name the school is refused by the software itself, the school is taken from the signed-in account and never from the request, and automated tests check that one school cannot read or change another&apos;s records.</p>
            </>
          ),
        },
        {
          id: "access",
          heading: "Access control inside a school",
          body: (
            <ul>
              <li>The school admin chooses what each role may see and do. The server checks it on every request, not only the menu.</li>
              <li>Parents can read only their own children&apos;s information.</li>
              <li>Exam marks, uploaded documents and diary photos are locked after they are given; changing them needs the admin&apos;s approval.</li>
              <li>Student and staff photos are never at a public web address.</li>
              <li>History records who changed what and when. Passwords, one-time codes and files are never copied into it, and Aadhaar, bank and PAN details appear only as &quot;hidden&quot;.</li>
            </ul>
          ),
        },
        {
          id: "server",
          heading: "Server, database and backups",
          body: (
            <ul>
              <li>The database has no public address: only the application server can reach it, with its own limited login.</li>
              <li>Input is checked on the server, and database-operator injection is stripped from requests.</li>
              <li>Uploaded images are checked by their content, not only their file name, and size limits apply.</li>
              <li>The database is backed up daily. Backups are kept for 14 days on the server, and copies are kept away from the server for up to 60 days.</li>
              <li>Access to the server is by cryptographic key, not password, and the management dashboard is not open to the internet.</li>
            </ul>
          ),
        },
        {
          id: "location",
          heading: "Bus location",
          body: (
            <p>A vehicle&apos;s position is read only during a trip that the driver has started, while the phone shows a notification. Parents see only their own child&apos;s bus, and only while it is live. We keep the last position and a summary of over-speed stretches, not the full route travelled.</p>
          ),
        },
        {
          id: "school-part",
          heading: "What the school should do",
          body: (
            <ul>
              <li>Give each person their own login and only the permissions they need.</li>
              <li>Make a person inactive on the day they leave.</li>
              <li>Keep office computers locked and do not share passwords or one-time codes. EduCentrex staff will never ask for them.</li>
              <li>Check the History and Login activity pages from time to time.</li>
            </ul>
          ),
        },
        {
          id: "report",
          heading: "Report a security issue",
          body: (
            <>
              <p>Write to {mail} with the subject &quot;Security report&quot;: what you found, where, and the steps to see it again. Please do not access, change or download data that is not yours, and give us a reasonable time to fix the problem before telling others.</p>
              <p>We will acknowledge your report within 3 working days. No system can be promised to be perfectly secure; if a breach affects your school&apos;s data, we will inform the school without undue delay and report it as Indian law requires.</p>
            </>
          ),
        },
      ]}
    />
  );
}
