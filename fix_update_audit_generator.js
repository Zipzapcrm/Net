const fs = require('fs');
const path = 'C:\\Users\\Capito\\Downloads\\Fashion_CRM_V12_Complete (9)\\New folder\\update_audit_report.js';
let text = fs.readFileSync(path, 'utf8');
text = text.replace(/### `Code\.gs`/g, '### \\`Code.gs\\`')
           .replace(/### `DatabaseSetup\.gs`/g, '### \\`DatabaseSetup.gs\\`')
           .replace(/### `index\.html`/g, '### \\`index.html\\`');
fs.writeFileSync(path, text, 'utf8');
console.log('Escaped raw Markdown code ticks in generator.');
