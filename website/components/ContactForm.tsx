"use client";

import { useState, type FormEvent } from "react";
import { SITE } from "@/lib/site";

const field = "w-full rounded-xl border border-line bg-white px-4 py-3 outline-none focus:border-blue focus:ring-3 focus:ring-blue/20";

/** Opens the visitor's own mail app with the message written: the site itself receives and stores nothing. */
export function ContactForm() {
  const [sent, setSent] = useState(false);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body = `Name: ${v.name}\nSchool: ${v.school}\nCity: ${v.city}\nPhone: ${v.phone}\nStudents (about): ${v.students}\n\n${v.message}`;
    window.location.href = `mailto:${SITE.email.contact}?subject=${encodeURIComponent(`${v.topic}: ${v.school}`)}&body=${encodeURIComponent(body)}`;
    setSent(true);
  }

  return (
    <form onSubmit={submit} className="card grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">Your name<input name="name" required maxLength={80} autoComplete="name" className={`${field} mt-1`} /></label>
      <label className="text-sm font-medium">School name<input name="school" required maxLength={120} autoComplete="organization" className={`${field} mt-1`} /></label>
      <label className="text-sm font-medium">City<input name="city" maxLength={60} autoComplete="address-level2" className={`${field} mt-1`} /></label>
      <label className="text-sm font-medium">Mobile number<input name="phone" type="tel" maxLength={15} autoComplete="tel" className={`${field} mt-1`} /></label>
      <label className="text-sm font-medium">About how many students?<input name="students" inputMode="numeric" maxLength={6} className={`${field} mt-1`} /></label>
      <label className="text-sm font-medium">
        What is it about?
        <select name="topic" className={`${field} mt-1`}>
          <option>Demo request</option>
          <option>Price enquiry</option>
          <option>Support</option>
          <option>Privacy or data request</option>
          <option>Security report</option>
        </select>
      </label>
      <label className="text-sm font-medium sm:col-span-2">Message<textarea name="message" required rows={4} maxLength={1500} className={`${field} mt-1`} /></label>
      <div className="sm:col-span-2">
        <button type="submit" className="btn btn-primary">Write email</button>
        <p className="mt-2 text-sm text-muted" aria-live="polite">
          {sent ? `Your email app should have opened. If it did not, write to ${SITE.email.contact}.` : "This opens your own email app with the message filled in. Nothing is stored on this website."}
        </p>
      </div>
    </form>
  );
}
