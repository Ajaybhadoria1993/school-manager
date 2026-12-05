# Chat

Built 2026-12-05. One to one messages between the people of a school, live on the same Socket.IO line as the notifications.

## Who

- Everyone of the school who signs in on the website: school admin, principal, teacher, accountant, receptionist, management, staff. All mediums and branches of one school share it.
- Parents, students and the platform's admins are not in it. Another school's people cannot be seen or written to ("Person not found").
- A teacher or staff member with no open login is listed after the others, greyed, with "No login yet" (or "Login not active yet"), and cannot be written to; the admin and principal get a link to where the login is given. In `GET /people` these have `canChat: false`, `note`, `recordId`, and a `userId` like `teacher-<id>` that no call accepts.
- A conversation is read by its two people only. The school admin cannot open other people's chats.

## Screen

The chat icon in the top bar (beside the bell) carries the unread count and opens `/chat`. People are on the left (conversations first, with the last message) with four lists: **All**, **Teachers**, **Staff** (accountant, receptionist, management, other staff) and **Admin** (school admin, principal); a dot on a list says it has unread messages. The chosen conversation is beside it. Enter sends, Shift+Enter makes a new line. One tick is sent, two ticks and "Seen" mean it was opened.

## API (`/api/v1/chat`, also for the mobile app)

| Call | Answer |
|---|---|
| `GET /people` | `[{ userId, name, role, roleLabel, lastText, lastAt, lastMine, unread }]` |
| `GET /unread` | `{ unread }` |
| `GET /:userId/messages?before=&limit=` | `{ items, hasMore }`, oldest first in the page; `limit` 30 by default, 100 at most |
| `POST /:userId/messages` `{ text }` | the message (1 to 2000 letters) |
| `POST /:userId/read` | `{ unread }` |

On the socket: `chat:message` (to both people, with `fromName`) and `chat:read` `{ by, with }`.

## Kept

`ChatMessage` (school-owned, tenantScope, kept under the school's own record). Messages are not deleted and do not belong to a school year. A send does not announce `data:changed`.

## Not built

Groups or a message to everyone, photos and files, editing or deleting a message, parents, phone push.
