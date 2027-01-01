import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const metadata = pageMeta("Data & Account Deletion", "How parents, staff and schools can ask for their EduCentrex account and data to be deleted.", "/data-deletion");

const request = (
  <a href={`mailto:${SITE.email.support}?subject=${encodeURIComponent("Data deletion request")}`}>{SITE.email.support}</a>
);

export default function DataDeletion() {
  return (
    <LegalPage
      title="Data & Account Deletion"
      lead="How to ask for an EduCentrex or EduCentrex Parent account and its data to be removed."
      path="/data-deletion"
      art="support"
      sections={[
        {
          id: "parents",
          heading: "Parents",
          body: (
            <>
              <p>Your sign-in in the EduCentrex Parent app comes from the mobile number your school registered. To remove your access or your child&apos;s records:</p>
              <ul>
                <li>ask the school office, which controls the record; or</li>
                <li>write to {request} with your registered mobile number, school name and child&apos;s name. We pass the request to the school and help it act.</li>
              </ul>
              <p>Signing out, or uninstalling the app, removes the sign-in from your phone but not the school&apos;s records.</p>
            </>
          ),
        },
        {
          id: "staff",
          heading: "Teachers and staff",
          body: <p>Ask your school administrator to close your login. For deletion of your personal data, ask the school or write to {request} with your name, school and login email or mobile number.</p>,
        },
        {
          id: "schools",
          heading: "Schools",
          body: <p>The school administrator writes to {request} from the registered email, asking to close the account. Export the lists you need first. We confirm the request and delete the school&apos;s data within 30 days.</p>,
        },
        {
          id: "what",
          heading: "What is deleted and what may stay",
          body: (
            <ul>
              <li>Deleted: account and profile details, records, documents, photos and chat messages covered by the request.</li>
              <li>May be kept for a time: records that law requires the school or us to keep (for example fee and accounting records), and entries needed to deal with a dispute or misuse.</li>
              <li>Copies in backups disappear as the backups expire.</li>
            </ul>
          ),
        },
        {
          id: "time",
          heading: "How long it takes",
          body: <p>We acknowledge a request within 3 working days and aim to complete it within 30 days. See also the <Link href="/privacy">Privacy Policy</Link>.</p>,
        },
      ]}
    />
  );
}
