import type { Step, Target } from "./types.ts";

/** A link of the left menu of the app. */
export const menu = (href: string, name: string, text = `In the menu on the left, click ${name}.`): Step => ({
  title: `Open ${name}`,
  text,
  target: { css: `aside a[href="${href}"]` },
  do: "click",
});

/** A group of the left menu that opens to show its pages (Fees, Transport, ...). */
export const group = (name: string): Step => ({
  title: `Open the ${name} menu`,
  text: `In the menu on the left, click ${name}. More choices open under it.`,
  target: { text: name, within: "aside" },
  do: "click",
});

export const click = (target: Target | string, title: string, text: string): Step => ({
  title,
  text,
  target: typeof target === "string" ? { text: target } : target,
  do: "click",
});

export const type = (label: Target | string, value: string, title: string, text: string): Step => ({
  title,
  text,
  target: typeof label === "string" ? { label } : label,
  do: "type",
  value,
});

export const pick = (label: Target | string, value: string, title: string, text: string): Step => ({
  title,
  text,
  target: typeof label === "string" ? { label } : label,
  do: "pick",
  value,
});

export const look = (title: string, text: string, target?: Target, more: Partial<Step> = {}): Step => ({ title, text, target, ...more });
