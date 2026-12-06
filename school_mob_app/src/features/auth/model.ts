/** What the sign-in boxes must hold before the server is asked. */
export function loginProblems(identifier: string, password: string) {
  return {
    identifier: identifier.trim() ? null : 'Enter your email or username',
    password: password ? null : 'Password is required',
  };
}

export const emailProblem = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ? null
    : 'Enter a valid email address';
