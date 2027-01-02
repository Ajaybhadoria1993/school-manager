# Chat

Built 2026-12-05; parents joined on 2027-01-01. One to one messages between the people of a school, and between the school and its parents, live on the same Socket.IO line as the notifications.

## Who may write to whom

The owner's rule, the same in every school. There is no setting for it, and no tick in Permissions.

| Who | Writes to |
|---|---|
| Parent | Their child's class teacher, the receptionist and the accountant |
| Teacher | Everyone who works at the school, and the parents of their own class (the one they are class teacher of) |
| Receptionist, accountant | Everyone who works at the school, and every parent |
| School admin, principal | Everyone |
| Other staff | Everyone who works at the school |

The rule is one file, `backend/src/main/chat/services/chatRule.ts`. The lists, the search, sending and reading all ask it, so a change is made only there.

- **Which parent**: the child's primary contact, whose number opens the parent app (docs/parent-app-login.md).
- **The admin and the principal** can write to any parent, and the parent can answer. A parent cannot write to them first: they come into the parent's list once they have written.
- **A subject teacher or a helper** who is not a class teacher writes to no parent, and has no Students list.
- **It goes by today.** When the child changes class or leaves, the class gets another class teacher, or a login is closed, the old chat stays for both to read and takes no new message. A line in place of the box says why.
- **Two mediums or branches**: the people of the school write to each other across all of them. A parent has the class teacher, the receptionist and the accountant of their child's medium. A medium with no receptionist (or accountant) of its own is served by the school's others.
- Two parents never write to each other. Students and the platform's admins are not in Chat. Another school's people cannot be seen or written to ("Person not found").
- Only the two people read a conversation. The school admin cannot open other people's chats. The one exception is a message that somebody reported: the admin and the principal see that message, and nothing else of the chat.

## Screens

**Website**: the chat icon in the top bar (beside the bell) carries the unread count and opens `/chat`. On the left are the conversations, with the last message, then everyone one can write to, in five lists: **All**, **Students**, **Teachers**, **Staff** (accountant, receptionist, management, other staff) and **Admin** (school admin, principal). A dot on a list says it has unread messages. The chosen conversation is beside it. Enter sends, Shift+Enter makes a new line.

- **Students** is there for whoever may write to parents: the children of the medium that is open (for a class teacher, their own class), with the class and the parent's name. A click opens the chat with the parent. A child whose parent has not opened the latest parent app yet is greyed, with "Not on chat yet".
- **Search** finds a person by name or post. Under All and Students it also finds a child, by the child's name or the parent's.
- A teacher or staff member with no open login is listed after the others, greyed, with "No login yet" (or "Login not active yet"), and cannot be written to. The admin and the principal get a link to where the login is given.

**Staff app**: Chat in the bottom bar, with the unread count; the same lists and the same search. In **My class**, the class teacher (or Mother teacher) also has a chat button beside the call button of each child, which opens the chat with that child's parent.

**Parent app**: the chat button beside the bell on Home, with the unread count, and Chat in More. The lists are **All**, **Teachers** and **Staff** (with the admin or the principal, once they have written), and there is a search by name. Each name says who they are: "Asha's class teacher", "Receptionist". A class teacher with no open login is greyed, with "Not on chat yet".

One tick is sent, two ticks and "Seen" mean it was read (the apps show only "Seen"). A message is read only when it is really on the screen: not in a hidden tab, and not in an app that is behind another.

The website and the staff app change their lists by themselves when a class, a class teacher or a login changes. The parent app reads its list each time Chat is opened.

**Who is "on chat"**: the parent app asks for the unread count as it opens, and that first ask is kept as `User.chatAt`. A parent without it has no app, or one from before Chat, so they cannot be written to: the message would ring a phone that has no page for it.

## On the phone

Every message rings the other person's phone, also while the app is closed (docs/notifications.md > Phone push). The title is who wrote it, a parent's with the child: "Ravi Verma (parent of Asha)". A tap opens that chat. A new message from the same person takes the place of their last one in the tray. Chat messages are not in the bell.

- **While the app is open** the message comes as a card at the top of the screen, on whatever page is open, for six seconds. A press opens that chat. There is no card for the chat that is already on the screen.
- **Notifications switched off in the phone's settings**: Chat says "Notifications are off on this phone" at the top of its list. A press opens the settings, and the phone is known to the server again as soon as they are switched on.
- **On the website** a message shows a small note at the top of the page with who wrote it. A click opens that chat.

## Report and block

Google Play asks for this in every app where people write to each other ([play-store.md](play-store.md)). It is in both apps and on the website, for every school, with nothing to set.

| What | Who can | What happens |
|---|---|---|
| **Block** a person | Anyone. Only the admin and the principal cannot be blocked | Neither of the two can write until the one who blocked takes it back. The chat stays there to read. The other one only sees "They are not taking messages now." |
| **Hide** a message | The one who received it | It goes from their own screen and can be shown again. The sender is not told. |
| **Report** a message or a person | Anyone in the chat | The admin and the principal get it in the bell and on the phone. The person it is about is not told. |

- **Where**: in the apps, the three dots in the chat's header (the person) and the three dots beside a message that came (the message). On the website, Report and Block in the chat's header, and the small buttons beside the message.
- **The admin and the principal cannot be blocked**: they write to everyone, and they are the ones who look at the reports. They can be reported. They may block others.
- **Reasons**: Rude or abusive, Threat or bullying, Sexual or indecent, Puts a child at risk, Spam or fraud, Something else. A note is optional (500 letters). Reporting the same thing again while the first report waits only changes its words, and nobody is rung twice.
- **Reports** (`/chat?reports=1` on the website, Chat > Reports in the staff app) is for the admin and the principal. The ones that wait come first, then the last 30 that were dealt with. For each: Remove the message (or Put the message back), Stop their chat (or Allow their chat), Nothing to do.
- **Stop their chat** leaves that person only the admin and the principal to write to. They see "The school has stopped your chat. Please talk to the school office."
- **A report about the admin or the principal** is not shown to the one it is about. It is also emailed to the platform's super admins, since in a school with one admin nobody else would see it.
- School health (docs/school-health.md) notes that something was reported and the reason, never who or what was written.

**Before you chat**: the first time somebody opens Chat in one of the apps, they see three rules and a link to the Terms, and press "Agree and continue". Google Play wants the terms accepted before anyone writes. It is asked once for each person on each phone, and nothing of Chat is read before it, also when a tap on a notification opened the app. When the rules change, raise `VERSION` in both `ChatTerms.tsx` files and everybody is asked again. The website does not ask.

## Switched off

The super admin's Chat switch (docs/feature-switches.md) stops the whole school, parents too: the button goes from the parent app. The messages are kept, and are there again when Chat is switched on.

## API (`/api/v1/chat`, also for the mobile apps)

| Call | Answer |
|---|---|
| `GET /people` | `[{ userId, name, role, roleLabel, lastText, lastAt, lastMine, unread, canChat, canWrite, note, blocked, canBlock, recordId }]`: the conversations, then whom one may write to, then those with no open login |
| `GET /people/:userId` | One of them, also a parent who was picked from the students and is not in the list yet |
| `GET /students?q=&page=&limit=` | `{ allowed, items: [{ id, name, classLabel, parentName, relation, userId, canChat, note }], page, limit, total, totalPages }`. `allowed: false` is someone who writes to no parent: no Students list. Parents get 403 |
| `GET /unread` | `{ unread }` |
| `GET /:userId/messages?before=&limit=` | `{ items: [{ id, fromId, toId, text, gone, readAt, createdAt }], hasMore }`, oldest first in the page; `limit` 30 by default, 100 at most |
| `POST /:userId/messages` `{ text }` | The message (1 to 2000 letters). One person can send 30 in a minute |
| `POST /:userId/read` | `{ unread }` |
| `POST /:userId/block` `{ blocked }` | Blocks the person or takes it back; answers with them as in `GET /people/:userId` |
| `POST /:userId/messages/:messageId/hide` `{ hidden }` | Hides a message of theirs from my screen, or shows it again |
| `POST /:userId/report` `{ reason, note?, messageId? }` | `reason` is `abuse`, `threat`, `sexual`, `child`, `spam` or `other`. Without `messageId` the report is about the person |
| `GET /reports` | The admin and the principal only: `[{ id, by, who, reason, note, message: { text, at }, at, doneAt, doneBy, removed, stopped, canStop }]`; `message` is null for a report about a person |
| `POST /reports/:reportId` `{ action }` | The admin and the principal only: `remove`, `restore`, `stop`, `allow` or `close`; answers with the report as it is now |

- `canChat: false` is someone with no open login. Their `userId` is like `teacher-<id>`, which no call accepts; `recordId` is their teacher or staff record (null for a parent).
- `canWrite: false` is a chat that can only be read now, and `note` says why. Sending there answers 403 `CHAT_CLOSED` with the same words.
- A `:userId` the caller may not write to and has no chat with answers 404 `CHAT_PERSON_NOT_FOUND`.
- `gone` is `hidden` (I took it off my screen) or `removed` (the school took it away), else null. `text` then says so in place of the words that were written.
- Blocking the admin or the principal answers 403 `CHAT_CANNOT_BLOCK`, stopping their chat 403 `CHAT_CANNOT_STOP`. A message that is not theirs to me: 404 `CHAT_MESSAGE_NOT_FOUND`. A report that is not there, or is about the one who asks: 404 `CHAT_REPORT_NOT_FOUND`. Removing the message of a report about a person: 400 `CHAT_NO_MESSAGE`.
- Block, hide and report together can be used 30 times in 10 minutes by one person.

On the socket: `chat:message` (to both people, with `fromName`), `chat:read` `{ by, with }`, and `chat:changed` `{}` when somebody was blocked, a message was hidden or removed, or something was reported: whatever is open of Chat is read again.

## Kept

All of it is school-owned (tenantScope), kept under the school's own record, and does not belong to a school year.

- `ChatMessage`. Messages are never deleted: one that was hidden or removed keeps its words (`hiddenAt`, `removedAt`), so it can be shown again, and the admin can still read what was reported. A send does not announce `data:changed`.
- `ChatBlock` `{ by, who }`: one row for each block. `by: null` is the school's own ("Stop their chat").
- `ChatReport` `{ by, who, messageId, reason, note, doneAt, doneBy }`.
- `User.chatAt`: when this parent's app first asked for Chat.

## Not built

Groups or a message to a whole class, photos and files, editing or deleting one's own message, telling the one who reported what was done, quiet hours, phone push on iPhones.
