import { z } from "zod";

/**
 * A school's name as a visitor types it. The name is printed in mail the platform sends from its own address (the sign-up link), so it may not
 * carry a way to turn that mail into someone else's message: no new line (a mail header), no < or > (markup), and no web address (a link in
 * the body). QA 2026-12-03: the sign-up form could make the platform mail any address a text of the sender's choosing.
 */
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;
const WEB_ADDRESS = /(:\/\/|\bwww\.|\bhttps?:)/i;

export const schoolNameSchema = (message = "Enter the school name", max = 150) =>
  z
    .string({ required_error: message, invalid_type_error: message })
    .trim()
    .min(2, message)
    .max(max, `The school's name is up to ${max} letters`)
    .refine((v) => !CONTROL.test(v), "The school name must be on one line")
    .refine((v) => !/[<>]/.test(v), "The school name cannot contain < or >")
    .refine((v) => !WEB_ADDRESS.test(v), "The school name cannot contain a web address");
