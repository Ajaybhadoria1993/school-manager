# Boards of the WhatsApp messages

`fee-reminder.png`, `fee-received.png`, `attendance.png`, `admission-inquiry.png`, `school-visit.png`, `admission-confirmed.png` (1200 x 628): the blackboard at the head of a message, with an empty white plate for
the school's logo and empty room beside it for its name. Our own drawing. `src/main/whatsapp/services/schoolBanner.ts` puts each school's logo
and name on it. `deploy/Dockerfile.api` copies `assets/` into the image.
