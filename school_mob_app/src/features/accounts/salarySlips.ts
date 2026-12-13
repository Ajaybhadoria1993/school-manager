/**
 * Salary slips are paused (2026-12-07, owner: "salary ka abhi koi slip waghera generate nahi karo, abhi staff teacher ka salary daal do, jisse idea
 * rahe ki total monthly kharcha kitna hai"): Payroll shows each person's salary and what the school pays a month, nothing about slips. The server
 * refuses to make slips (SLIPS_PAUSED). To bring them back, set `paused` to false (and the server's and the website's switch). An object, so a
 * test can switch it.
 */
export const SALARY_SLIPS = { paused: true };
