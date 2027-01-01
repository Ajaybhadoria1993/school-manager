import { click, look, type } from "./steps.ts";
import type { Article } from "./types.ts";

export const start: Article[] = [
  {
    slug: "sign-in",
    category: "start",
    title: "How to sign in",
    summary: "Open your school's account with your email and password.",
    who: "Everyone who has a login: school admin, teachers and staff",
    words: "login log in password email username open account lagin",
    as: "none",
    start: "/login",
    steps: [
      type({ css: 'input[placeholder="Email or username"]' }, "asha@sunrise.example", "Type your email", "Open educentrex.in and click Sign in. In the first box, type your email (or your username, if your school gave you one)."),
      type({ css: 'input[type="password"]' }, "Demo@Guide1", "Type your password", "In the second box, type your password. Nobody else should know it."),
      click("Login", "Click Login", "Click the Login button. Your home screen opens."),
      look("You are in", "This is your home screen. The menu on the left takes you to every part of the app. What you see in the menu depends on your job.", undefined, { expect: "Hello" }),
    ],
    faqs: [
      { q: "It says my password is wrong.", a: "Check that Caps Lock is off. If you still cannot get in, use “Forgot password?” under the boxes." },
      { q: "I never got a password.", a: "You choose your own password. Your school sends you an email with a link for that. Ask your school to send it again if you cannot find it." },
    ],
  },
  {
    slug: "forgot-password",
    category: "start",
    title: "Forgot your password",
    summary: "Get an email with a link to choose a new password.",
    who: "Everyone who has a login",
    words: "reset password change password bhul gaya link email",
    as: "none",
    start: "/login",
    steps: [
      click({ text: "Forgot password?" }, "Click “Forgot password?”", "On the sign-in page, click the words Forgot password?"),
      type("Email address", "asha@sunrise.example", "Type your email", "Type the same email you sign in with."),
      look("Send the link", "Click Send reset link. Then open your email and click the link in it. The link works for 15 minutes, so use it soon.", { text: "Send reset link" }),
    ],
    after: "Choose the new password on the page that the link opens. Then sign in with it.",
    tips: ["Cannot see the email? Look in the Spam or Junk folder.", "No email on your login? Ask your school admin to help you."],
  },
  {
    slug: "home-screen",
    category: "start",
    title: "Know your home screen",
    summary: "What the menu and the buttons at the top do.",
    who: "Everyone",
    words: "dashboard home menu top bar notification bell chat new button account sign out logout",
    as: "admin",
    start: "/dashboard",
    steps: [
      look("The menu", "Everything in the app is in this menu on the left. It is grouped: people, classes, attendance, money and so on.", { css: "aside" }),
      look("The New button", "Click New to add a student or a teacher from any page.", { text: "New", starts: true }),
      look("Chat", "Send a message to a teacher, a staff member or a parent of your school.", { css: 'header a[href="/chat"]' }),
      look("Notifications", "The bell shows what happened in the school, like a new leave request. The number is how many you have not read.", { css: 'header [aria-label^="Notifications"]' }),
      click({ css: 'header [aria-label="Account menu"]' }, "Your account", "Click your name at the top right."),
      look("Settings and sign out", "From here you can open the school details, or click Sign out when you finish. Always sign out on a shared computer.", { text: "Sign out" }),
    ],
  },
];
