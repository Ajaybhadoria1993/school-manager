# Google Play

What the two Android apps need to pass Google's review, and what to fill in on the Play Console. Written 2027-01-01, when parents joined Chat: from that version on, Google's rules for apps where people write to each other apply to both apps.

| App | Package |
|---|---|
| EduCentrex (staff) | `com.educentrex.school` |
| EduCentrex Parent | `com.educentrex.parent` |

## What Google asks, and where it is

| Google's rule for apps with chat | In both apps |
|---|---|
| People accept the terms before they can write, and cannot skip it | "Before you chat", the first time Chat is opened ([chat.md](chat.md) > Report and block) |
| The terms say what is not allowed | <https://educentrex.in/terms> > Chat and messages |
| A way to report a message, and one to report a person | The three dots beside a message, and the three dots at the top of the chat |
| A way to block a person | The three dots at the top of the chat |
| Somebody acts on the reports | The school's admin and principal, in Chat > Reports. A report about one of them also comes to the super admins by email: look at it within a day |
| The privacy policy, inside the app | The sign-in page, and More |
| A way to ask for the account to be deleted, in the app and on the web | More > Delete my account, which opens <https://educentrex.in/data-deletion> |

## The order of a release

1. **Server and website first.** Google's reviewer tries the new apps on the live server, and reads the Terms there. The apps people have today keep working: a parent whose app has no Chat yet is shown as "Not on chat yet" and is not written to.
2. **The demo school** (below), with both logins tried on the same day.
3. **Both apps**: raise `versionCode` and `versionName` in `android/app/build.gradle`, build the bundle with the upload key, and try it on a real phone: a message in each direction with the other app closed, the tap on the notification, report, block, hide.
4. **The Play Console** (below), then send both apps for review.
5. **When both are live**: say on the public website that parents can chat with the school (`website/lib/features.ts` still says "staff chat").

## The demo school

The reviewer must find a chat that works. In the demo school:

- The demo child is active, in a class whose class teacher has an open login. There is a receptionist or an accountant with one too.
- The demo parent and the class teacher already have a few made-up messages. No real names, numbers or photos.
- The staff login given to Google can open a chat with a teacher. The admin and the principal cannot be blocked, so a chat with one of them does not show Block.
- Chat is on for the school (super admin: Schools > the school > Features).

## The Play Console, for both apps

*Monitor and improve > Policy and programs > App content*. Google changes the names and the questions now and then; the facts to answer from are these.

### Sign-in details (App access)

They must work at any time, from any country and as often as needed, without a code that is sent to a phone. They are written in English.

- **Parent app**: the demo parent's number and its fixed code (`PARENT_REVIEW_MOBILE` and `PARENT_REVIEW_OTP`, [parent-app-login.md](parent-app-login.md) > Store reviewer's sign-in).
- **Staff app**: the email and password of the demo school's admin.

Paste this under "Any other instructions". Parent app:

```
Type the mobile number, press Continue, then type the 6-digit code given here. The code does not change and no message is sent.

Chat: press the chat icon at the top of Home and agree to the rules. Open the class teacher.
- Report or block a person: the three dots at the top of the chat.
- Report or hide a message: the three dots beside it.
A parent can write only to the staff of their child's school. Reports go to the school's administrator and principal.
```

Staff app:

```
Sign in with the email and password given here (the administrator of a demo school).

Chat: press Chat in the bottom bar and agree to the rules. Open a teacher.
- Report or block a person: the three dots at the top of the chat. The administrator and the principal can be reported, not blocked.
- Report or hide a message: the three dots beside it.
- Reports: at the top of Chat once something is reported. The administrator can remove the message or stop that person's chat.
```

### Data safety

- **Messages > Other in-app messages**: collected, yes. Shared, no: our own server keeps them, and Google only carries the notification for us. Not ephemeral. Optional, since nobody has to use Chat. Purpose: app functionality.
- **Device or other IDs**: check that it is already marked as collected, for app functionality. Phone notifications use the Firebase installation ID, which Google names as an example of it.
- Encrypted in transit: yes. People can ask for deletion: yes, <https://educentrex.in/data-deletion>.

### Content rating

Press **Start new questionnaire**: a feature that changes an answer needs a new one.

- People can write to each other in the app: yes. Text only, no photos or calls, only within one school, never with strangers.
- They can block and report, and there are rules they accept first: yes.
- The other answers stay as they were.

### The rest

- **Target audience**: adults (18 and over). The apps are for parents and school staff; children have no login.
- **Category**: Education. Not Social: Google asks Social and Dating apps for more.
- **Permissions**: nothing new is asked of the phone.

Release notes, parent app:

```
Chat with your child's class teacher, the reception and the accounts. Your phone rings when a message comes. You can report or block anyone who writes badly.
```

Staff app:

```
Chat with parents: the office with every parent, class teachers with the parents of their class. Your phone rings when a message comes. You can report or block anyone who writes badly.
```

## If Google still says no

The email names the policy. For "User Generated Content", answer with the instructions above and a screenshot of each: the rules page, the three dots at the top of a chat, the report window. Check first that the login still works and that its Chat is not empty, and ask which step the reviewer could not find.

## Google's own pages

- [User generated content](https://support.google.com/googleplay/android-developer/answer/9876937) and [what it means in practice](https://support.google.com/googleplay/android-developer/answer/12923286)
- [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Content ratings](https://support.google.com/googleplay/android-developer/answer/9898843) and [the questionnaire](https://support.google.com/googleplay/android-developer/answer/9859655)
- [Sign-in details for the review](https://support.google.com/googleplay/android-developer/answer/15748846)
