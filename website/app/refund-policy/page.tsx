import { LegalPage } from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const metadata = pageMeta("Cancellation & Refund Policy", "How to cancel an EduCentrex subscription and when a payment is refunded.", "/refund-policy");

const contact = <a href={`mailto:${SITE.email.contact}`}>{SITE.email.contact}</a>;

export default function Refunds() {
  return (
    <LegalPage
      title="Cancellation & Refunds"
      lead="Short version: nothing renews by itself, you can stop at any time, and wrong or double charges are returned."
      path="/refund-policy"
      art="fees"
      sections={[
        {
          id: "free",
          heading: "Try it first",
          body: <p>As a limited-time launch offer, a new school starts with a free period of {SITE.freeMonths} months, shown in the account. Use it to decide before paying anything.</p>,
        },
        {
          id: "cancel",
          heading: "Cancelling",
          body: <p>There is no automatic debit, so there is nothing to switch off: if you do not want to continue, simply do not pay for the next period. To close the account and have data deleted, write to {contact} from the school administrator&apos;s email.</p>,
        },
        {
          id: "refunds",
          heading: "Refunds",
          body: (
            <ul>
              <li>Payments for a subscription period that has been bought are <strong>not refunded</strong> for unused days or months, including when a school switches between monthly and yearly billing.</li>
              <li>A <strong>duplicate payment</strong>, a wrongly charged amount, or money debited for a payment that did not activate is refunded in full.</li>
              <li>If we permanently stop providing the service, we refund the unused part of any period paid in advance.</li>
            </ul>
          ),
        },
        {
          id: "how",
          heading: "How to ask",
          body: <p>Write to {contact} within 30 days of the payment with the school name, date, amount and transaction reference. An approved refund is returned to the original payment method within 7 to 10 working days.</p>,
        },
        {
          id: "school-fees",
          heading: "School fees paid by parents",
          body: <p>This policy is about the school&apos;s subscription to EduCentrex. Fees that parents pay to a school are between the parent and the school; EduCentrex does not collect or hold that money. Ask your school for its fee refund rules.</p>,
        },
      ]}
    />
  );
}
