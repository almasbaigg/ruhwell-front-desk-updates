/* Emails: how a received email looks once open. Styles only. It lives here because the email sits in its own closed frame,
   which can't see the app's style files. (Kept as text so the frame has it at once and is measured right the first time.) */
const EMAIL_READ_CSS = [
  'html,body{margin:0;overflow:hidden}',
  'body{padding:4px 2px 8px;max-width:680px;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#102b2a}',
  'a{color:#005758}',
  'img{max-width:100%;height:auto}',
  '[data-row]{margin:0 0 10px}',
  'h1,h2,h3{font-size:16px;line-height:1.4;margin:12px 0 6px}',
  'table{max-width:100%;border-collapse:collapse;margin:8px 0}',
  'td,th{padding:5px 14px 5px 0;border-bottom:1px solid #e3dbcd;text-align:left;vertical-align:top;font-size:14px}',
  'blockquote,.gmail_quote blockquote{margin:6px 0 6px 4px!important;padding:0 0 0 10px!important;border-left:2px solid #d9e4e2!important;color:#4d6260}',
  '.rw-q{display:none}',
  '.rw-q.on{display:block}',
  '.rw-qbtn{display:inline-flex;align-items:center;gap:6px;margin:6px 0;padding:3px 10px;border:1px solid #d9e4e2;border-radius:999px;background:#f6f3ee;color:#005758;font:600 12px -apple-system,Segoe UI,sans-serif;cursor:pointer}',
].join('');
