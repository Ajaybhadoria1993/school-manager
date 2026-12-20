/** The paper's rules, the same as the website's (FrontEnd-React/src/components/marksheet/marksheet.css): change both together. */
export const MARKSHEET_CSS = `
.marksheet {
width: 794px;
min-height: 1123px;
box-sizing: border-box;
padding: 36px 40px;
display: flex;
flex-direction: column;
background: #ffffff;
color: #111827;
font-size: 13px;
line-height: 1.45;
position: relative;
overflow: hidden;
}
.marksheet > :not(.ms-mark-name):not(.ms-mark-logo) { position: relative; z-index: 1; }
.marksheet .ms-mark-logo { position: absolute; left: 50%; top: 52%; width: 430px; height: 430px; transform: translate(-50%, -50%); object-fit: contain; opacity: 0.07; pointer-events: none; }
.marksheet .ms-mark-name { position: absolute; inset: 0; overflow: hidden; opacity: 0.05; font-size: 15px; font-weight: 800; line-height: 2.6; white-space: pre; text-transform: uppercase; color: var(--ms-color); pointer-events: none; }
.marksheet .ms-mark-name p { margin: 0; }
.marksheet .ms-session { margin: 8px 0 0; text-align: center; font-size: 1.05em; font-weight: 800; }
.marksheet.ms-small { font-size: 11.5px; }
.marksheet.ms-large { font-size: 15px; }
.marksheet .ms-head { display: flex; align-items: center; gap: 16px; text-align: center; }
.marksheet .ms-logo { width: 78px; height: 78px; object-fit: contain; }
.marksheet .ms-school { flex: 1; min-width: 0; }
.marksheet h1 { margin: 2px 0; font-size: 1.9em; font-weight: 800; color: var(--ms-color); text-transform: uppercase; }
.marksheet .ms-school p { margin: 0; font-size: 0.85em; }
.marksheet h2 { margin: 10px 0; padding: 5px; text-align: center; font-size: 1.1em; font-weight: 800; letter-spacing: 0.04em; }
.marksheet .ms-fields { display: flex; flex-wrap: wrap; gap: 6px 24px; margin-bottom: 14px; }
.marksheet .ms-field.ms-full { flex: 0 0 100%; }
.marksheet .ms-field.ms-half { flex: 0 0 calc(50% - 12px); }
.marksheet .ms-field.ms-small { flex: 1 1 auto; }
.marksheet .ms-field { display: flex; align-items: flex-end; gap: 6px; }
.marksheet .ms-field span:last-child { flex: 1; border-bottom: 1px dotted #6b7280; min-height: 1.3em; font-weight: 600; }
.marksheet table { width: 100%; border-collapse: collapse; }
.marksheet th, .marksheet td { padding: 4px 8px; border: 1px solid #6b7280; text-align: center; }
.marksheet th[scope="row"] { text-align: left; font-weight: 500; }
.marksheet .ms-total th, .marksheet .ms-total td { font-weight: 800; }
.marksheet .ms-after { margin-top: 12px; }
.marksheet .ms-sums td { width: 90px; }
.marksheet .ms-lines td { width: 24%; }
.marksheet .ms-foot { margin-top: auto; padding-top: 56px; }
.marksheet .ms-note { margin: 0 0 40px; font-size: 0.85em; }
.marksheet .ms-signs { display: flex; justify-content: space-between; gap: 24px; }
.ms-classic .ms-head { border-bottom: 2px solid var(--ms-color); padding-bottom: 8px; }
.ms-classic h2 { color: var(--ms-title); border-bottom: 1px solid #9ca3af; }
.ms-classic .ms-after { margin-top: -1px; }
.ms-classic thead th { background: var(--ms-color); color: #ffffff; border-color: var(--ms-color); }
.ms-modern .ms-head { background: var(--ms-color); color: #ffffff; border-radius: 12px; padding: 14px 18px; }
.ms-modern h1 { color: #ffffff; }
.ms-modern .ms-logo { background: #ffffff; border-radius: 8px; padding: 4px; }
.ms-modern h2 { color: var(--ms-title); }
.ms-modern th, .ms-modern td { border-width: 0 0 1px; border-color: #e5e7eb; }
.ms-modern thead th { border-bottom: 2px solid var(--ms-color); color: var(--ms-color); }
.ms-modern tbody tr:nth-child(even) { background: #f3f4f6; }
.marksheet.ms-compact { padding: 24px 28px; }
.ms-compact th, .ms-compact td { padding: 2px 6px; border-color: #111827; }
.ms-compact h1 { font-size: 1.5em; }
.ms-compact h2 { color: var(--ms-title); margin: 6px 0; border: 1px solid #111827; }
.ms-compact .ms-logo { width: 60px; height: 60px; }
.marksheet.ms-frame { padding: 42px 48px; outline: 6px double var(--ms-color); outline-offset: -22px; }
.ms-frame h1, .ms-frame h2 { font-family: Georgia, "Times New Roman", serif; }
.ms-frame .ms-head { border-bottom: 4px double var(--ms-color); padding-bottom: 8px; }
.ms-frame h2 { margin: 12px 60px; border-radius: 999px; background: var(--ms-title); color: #ffffff; }
.ms-frame th, .ms-frame td { border-color: var(--ms-color); }
.ms-frame thead th { background: color-mix(in srgb, var(--ms-color) 14%, #ffffff); color: var(--ms-color); }
.ms-frame .ms-after { margin-top: -1px; }
.marksheet.ms-stripe { border-left: 18px solid var(--ms-color); }
.ms-stripe .ms-head { text-align: left; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; }
.ms-stripe h2 { padding: 7px 12px; border-left: 6px solid var(--ms-color); background: color-mix(in srgb, var(--ms-color) 10%, #ffffff); color: var(--ms-title); text-align: left; }
.ms-stripe th, .ms-stripe td { border-color: #cbd5e1; }
.ms-stripe thead th { border-bottom: 3px solid var(--ms-color); background: color-mix(in srgb, var(--ms-color) 10%, #ffffff); color: var(--ms-color); }
.ms-stripe .ms-total th, .ms-stripe .ms-total td { background: color-mix(in srgb, var(--ms-color) 6%, #ffffff); }
.ms-stripe .ms-after { margin-top: -1px; }
.marksheet.ms-cream { background: #fdf8ec; font-family: Georgia, "Times New Roman", serif; }
.ms-cream .ms-head { border-bottom: 3px solid var(--ms-color); padding-bottom: 8px; }
.ms-cream h2 { border-top: 1px solid var(--ms-color); border-bottom: 1px solid var(--ms-color); color: var(--ms-title); }
.ms-cream th, .ms-cream td { border-color: #c2aa7a; }
.ms-cream thead th { background: color-mix(in srgb, var(--ms-color) 16%, #fdf8ec); color: var(--ms-color); }
.ms-cream .ms-after { margin-top: -1px; }
.marksheet.ms-fields-boxes .ms-fields { gap: 0; border-top: 1px solid #6b7280; border-left: 1px solid #6b7280; }
.marksheet.ms-fields-boxes .ms-field { box-sizing: border-box; align-items: center; padding: 3px 8px; border-right: 1px solid #6b7280; border-bottom: 1px solid #6b7280; }
.marksheet.ms-fields-boxes .ms-field.ms-half { flex-basis: 50%; }
.marksheet.ms-fields-boxes .ms-field span:last-child { border-bottom: 0; }
.marksheet .ms-sign-row th, .marksheet .ms-sign-row td { height: 30px; }
`;
