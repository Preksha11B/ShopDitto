const fs = require('fs');
const content = fs.readFileSync('audit-report.json', 'utf16le');
try {
  const data = JSON.parse(content);
  console.log('Keys:', Object.keys(data));
  console.log(JSON.stringify(data, null, 2).slice(0, 1500));
} catch(e) {
  console.log('Error parsing:', e.message);
  console.log(content.slice(0, 500));
}
