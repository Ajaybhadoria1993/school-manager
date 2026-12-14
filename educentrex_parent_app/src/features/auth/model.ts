/** An Indian mobile number, as the server takes it (backend utils/formFields INDIAN_MOBILE). */
export const MOBILE_LENGTH = 10;
export const OTP_LENGTH = 6;

/** Digits only; a pasted "+91 98765 43210" keeps its last ten. */
export function cleanMobile(text: string): string {
  const digits = text.replace(/\D/g, '');
  return digits.length > MOBILE_LENGTH ? digits.slice(-MOBILE_LENGTH) : digits;
}

export const isMobile = (text: string) => /^[6-9]\d{9}$/.test(text);
