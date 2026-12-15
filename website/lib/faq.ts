import { SITE } from "./site";

export interface Faq {
  q: string;
  a: string;
}

export const FAQ_GROUPS: { heading: string; items: Faq[] }[] = [
  {
    heading: "About EduCentrex",
    items: [
      { q: "What is EduCentrex?", a: "EduCentrex is web and mobile school management software (school ERP) for Indian schools. It covers admissions, classes, attendance, fees, accounts, timetable, exams, report cards, transport, staff permissions and a parent app." },
      { q: "Who makes EduCentrex?", a: `EduCentrex is a product of ${SITE.company.name}, based in ${SITE.company.city} and ${SITE.company.otherCity}, ${SITE.company.state}.` },
      { q: "Which schools is it for?", a: "Indian K-12 schools, from play groups to Class 12, including schools with more than one board, medium or branch." },
      { q: "Do we need to install anything?", a: "No. The school office uses it in a web browser. Teachers, staff and parents can also use the Android apps." },
    ],
  },
  {
    heading: "Getting started",
    items: [
      { q: "How do we register our school?", a: "Press “Register your school”, enter the school name and your email, open the link we send, and complete a four-step setup. Our team reviews it and approves your school." },
      { q: "How do we move our old data?", a: "Students, teachers and past fee payments can be uploaded from Excel. Mistakes are shown before anything is saved." },
      { q: "Is there a free period?", a: `Yes, as a launch offer for a limited time. A new school gets ${SITE.freeMonths} months free from the day it is approved. The offer can change or end for schools that register later. Your account shows the exact date your free period ends.` },
    ],
  },
  {
    heading: "Price and payment",
    items: [
      { q: "How is EduCentrex priced?", a: "Per active student per month, with all modules included. Paying yearly gets a discount. You see your exact monthly and yearly amount in your account before paying." },
      { q: "Will money be debited automatically?", a: "No. There is no automatic debit. A payment is made only when your school chooses to make it." },
      { q: "What happens if our plan ends?", a: "The school administrator sees a reminder. If an account ever has to be restricted for non-payment, we tell the school in advance." },
    ],
  },
  {
    heading: "Data and security",
    items: [
      { q: "Who owns the school's data?", a: "The school. We process it only to run the service for that school. We do not sell it or use it for advertising." },
      { q: "Can one school see another school's data?", a: "No. Every record is tied to its school and every request is checked on the server, with automated tests for this separation." },
      { q: "Can we take our data out?", a: "Yes. Student and teacher lists can be exported to Excel at any time, and you can ask us for your data before closing your account." },
      { q: "Is the data backed up?", a: "Yes. The database is backed up daily. Backups stay 14 days on the server, and copies are kept away from the server for up to 60 days." },
    ],
  },
];

export const ALL_FAQS = FAQ_GROUPS.flatMap((g) => g.items);

export const HOME_FAQS: Faq[] = [ALL_FAQS[0]!, ALL_FAQS[4]!, ALL_FAQS[6]!, ALL_FAQS[7]!, ALL_FAQS[10]!, ALL_FAQS[11]!];
