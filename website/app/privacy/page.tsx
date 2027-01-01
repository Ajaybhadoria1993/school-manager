// The data listed here is what the app's models keep and the processors are the services it calls. Keep them in step.
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";
import { GA_ID, SITE } from "@/lib/site";

export const metadata = pageMeta("Privacy Policy", "How EduCentrex collects, uses, shares and keeps data of schools, staff, students and parents on its website, web app and mobile apps.", "/privacy");

const support = <a href={`mailto:${SITE.email.support}`}>{SITE.email.support}</a>;

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      lead="What we collect, why, who else touches it, how long it stays and what you can ask of us."
      path="/privacy"
      art="security"
      sections={[
        {
          id: "who",
          heading: "Who we are and what this covers",
          body: (
            <>
              <p>EduCentrex is a product of <strong>{SITE.company.name}</strong>, {SITE.company.street}, {SITE.company.city}, {SITE.company.state} {SITE.company.pincode}, India (&quot;we&quot;). This policy covers the website {SITE.url.replace("https://", "")}, the EduCentrex web application, and the EduCentrex and EduCentrex Parent mobile apps.</p>
              <p>For the records a school keeps about its students, parents and staff, <strong>the school decides</strong> what is collected and why (it is the &quot;Data Fiduciary&quot; under India&apos;s Digital Personal Data Protection Act, 2023). We process that data for the school, on its instructions. For school registration, billing and enquiries sent to us, we are the Data Fiduciary.</p>
            </>
          ),
        },
        {
          id: "data",
          heading: "What data is kept",
          body: (
            <>
              <p>Which optional details are filled in is each school&apos;s choice.</p>
              <table>
                <thead>
                  <tr><th>About</th><th>Data</th></tr>
                </thead>
                <tbody>
                  <tr><td>School</td><td>Name, address, contact details, board and registration numbers such as UDISE+, logo.</td></tr>
                  <tr><td>School users</td><td>Name, email or username, mobile number, role, password hash, profile photo.</td></tr>
                  <tr><td>Students</td><td>Name, gender, date of birth, class, admission and roll numbers, address, photo, blood group, category, religion, nationality, previous school and transfer certificate, ID numbers (Aadhaar, Samagra, APAAR, PEN, SR), disability and medical notes, RTE/BPL status, fee concession, bus route, uploaded documents.</td></tr>
                  <tr><td>Parents and guardians</td><td>Name, relation, mobile numbers, email, occupation, leave requests sent for the child.</td></tr>
                  <tr><td>Teachers and staff</td><td>Profile and contact details, qualifications, uploaded documents and resume, attendance and leave, salary and payment records, letters.</td></tr>
                  <tr><td>School work</td><td>Attendance, class work and homework (including photos), tests, exam marks, timetable, fees and receipts, expenses, events, enquiries, visitor and student-pickup entries (with photo), chat messages (among staff, and between the school and parents) and reports about them, notifications.</td></tr>
                  <tr><td>Use of the service</td><td>Change history (who changed what and when), sign-in times and active minutes of teachers and staff, technical logs such as IP address and request time.</td></tr>
                  <tr><td>Location</td><td>The driver&apos;s phone position while a bus trip they started is running. The position of a teacher or staff member at the moment they mark their own attendance, where the school has set its location: it is used to check that they are at school (within 50 metres) and is not stored. The school&apos;s own map location. Students&apos; and parents&apos; phone positions are not read.</td></tr>
                </tbody>
              </table>
              <p>Inside EduCentrex, only the two people in a chat can open it. If one of them reports a message, the school&apos;s administrator and principal see that message and the report. A report about the administrator or the principal also comes to us by email.</p>
            </>
          ),
        },
        {
          id: "use",
          heading: "Why it is used",
          body: (
            <ul>
              <li>To run the school&apos;s office work and show each person what their role allows.</li>
              <li>To sign people in and keep accounts safe.</li>
              <li>To tell parents and staff things they need: codes, fee reminders, receipts, notifications.</li>
              <li>To bill the school for its subscription and give support.</li>
              <li>To fix faults, prevent misuse and meet legal duties.</li>
            </ul>
          ),
        },
        {
          id: "never",
          heading: "What we do not do",
          body: (
            <ul>
              <li>We do not sell personal data.</li>
              {GA_ID ? (
                <li>We do not show advertisements. The signed-in web app and the mobile apps carry no advertising or analytics trackers. This website and our help guide count visits with Google Analytics (see Cookies and device storage).</li>
              ) : (
                <li>We do not show advertisements, and the apps and this website carry no advertising or analytics trackers.</li>
              )}
              <li>We do not use children&apos;s data for tracking, behavioural monitoring or targeted advertising.</li>
            </ul>
          ),
        },
        {
          id: "children",
          heading: "Children's data",
          body: (
            <>
              <p>Students are mostly below 18. The school enters their data for education and school administration. The school is responsible for having the right to collect it, including <strong>consent of the parent or lawful guardian</strong> where the law requires it, and for telling parents how it is used. Students do not have their own accounts in EduCentrex.</p>
              <p>We are building our practices around the Digital Personal Data Protection Act, 2023 and the Digital Personal Data Protection Rules, 2025, whose main duties apply from May 2027.</p>
            </>
          ),
        },
        {
          id: "sharing",
          heading: "Services that process data for us",
          body: (
            <>
              <p>Data is shared only as needed to run the service, with:</p>
              <table>
                <thead>
                  <tr><th>Service</th><th>What for</th></tr>
                </thead>
                <tbody>
                  <tr><td>Contabo</td><td>Servers that run the application and database.</td></tr>
                  <tr><td>Hostinger</td><td>Sending and receiving our email.</td></tr>
                  <tr><td>Meta (WhatsApp Business Platform)</td><td>Sign-in codes to parents and, where a school turns it on, fee reminders, receipts and a staff attendance report.</td></tr>
                  <tr><td>Cloudflare Turnstile</td><td>Captcha on sign-in, sign-up and password forms.</td></tr>
                  <tr><td>Google</td><td>Optional &quot;Sign in with Google&quot;, maps (live bus tracking and setting the school&apos;s location) and delivering phone notifications with their text, such as a chat message (Firebase Cloud Messaging).{GA_ID && " On this website and the help guide, counting visits (Google Analytics)."}</td></tr>
                </tbody>
              </table>
              <p>Some of these may process data outside India. We may also disclose data when a law, court or government authority requires it.</p>
            </>
          ),
        },
        {
          id: "cookies",
          heading: "Cookies and device storage",
          body: (
            <ul>
              {GA_ID ? (
                <li>
                  This website and the help guide (docs.educentrex.in) use <strong>Google Analytics</strong>, which sets cookies (names starting with _ga) to count visits and see which pages people use. Google receives the address of the page, the kind of device and browser, an approximate location, clicks on Sign in and Register, and the words typed in the help guide&apos;s search box. We do not use it for advertising, and it is not on any signed-in page. You can block or delete these cookies in your browser&apos;s settings.
                </li>
              ) : (
                <li>This public website sets <strong>no cookies</strong>.</li>
              )}
              <li>The web application uses three necessary cookies to keep you signed in (access token, refresh token and your &quot;remember me&quot; choice), and browser storage for display preferences such as theme and list view.</li>
              <li>Sign-in pages may load Cloudflare&apos;s captcha and Google&apos;s sign-in button, which follow their own policies.</li>
              <li>The mobile apps keep sign-in tokens in the phone&apos;s secure storage. The staff app asks for camera or photos to attach pictures and scan QR codes, and for location during a driver&apos;s trip or when a teacher or staff member marks attendance at a school that has set its location. The staff app does not read location in the background except during a driver&apos;s running trip. Both apps may ask to show notifications; the parent app asks for nothing else besides internet access.</li>
            </ul>
          ),
        },
        {
          id: "retention",
          heading: "How long data is kept",
          body: (
            <table>
              <thead>
                <tr><th>Data</th><th>Kept for</th></tr>
              </thead>
              <tbody>
                <tr><td>School records (students, fees, marks, chat messages, history and so on)</td><td>While the school&apos;s account is open. A student who leaves is made inactive, not erased, unless the school asks for erasure.</td></tr>
                <tr><td>Sign-in activity of staff</td><td>About 13 months (400 days).</td></tr>
                <tr><td>Notifications; over-speed records; trip hand-overs</td><td>90 days.</td></tr>
                <tr><td>Last position of a bus</td><td>Up to 30 days.</td></tr>
                <tr><td>One-time codes and links</td><td>Removed after they expire.</td></tr>
                <tr><td>Database backups</td><td>14 days on the server; the copies kept away from the server, up to 60 days.</td></tr>
                <tr><td>Billing records</td><td>As long as tax and accounting law requires.</td></tr>
              </tbody>
            </table>
          ),
        },
        {
          id: "security",
          heading: "Security",
          body: (
            <p>We use HTTPS, hashed passwords, role permissions, separation between schools, change history and daily backups. Details are on the <Link href="/security">Security page</Link>. No method is perfectly secure.</p>
          ),
        },
        {
          id: "rights",
          heading: "Your rights",
          body: (
            <>
              <p>You may ask for access to your personal data, its correction or completion, its erasure where it is no longer needed, withdrawal of consent, and you may nominate another person to act for you.</p>
              <ul>
                <li><strong>Parents, students and school staff:</strong> ask your school first, as it controls the record. Many details can be corrected in the school office. We help the school act on your request.</li>
                <li><strong>School administrators and visitors:</strong> write to {support}.</li>
                <li>How to ask for deletion is on the <Link href="/data-deletion">Data Deletion page</Link>.</li>
              </ul>
            </>
          ),
        },
        {
          id: "grievance",
          heading: "Grievance contact",
          body: (
            <>
              <p>Grievance Officer, {SITE.company.name}<br />{SITE.company.street}, {SITE.company.city}, {SITE.company.state} {SITE.company.pincode}<br />Email: {support} (subject &quot;Privacy grievance&quot;)<br />Phone: {SITE.phones[0]}</p>
              <p>We acknowledge a complaint within 3 working days and aim to resolve it within 30 days. If you are not satisfied, you may approach the Data Protection Board of India as the law provides.</p>
            </>
          ),
        },
        {
          id: "changes",
          heading: "Changes to this policy",
          body: <p>We will post changes on this page with a new date. For an important change we will also tell school administrators by email or inside the application.</p>,
        },
      ]}
    />
  );
}
