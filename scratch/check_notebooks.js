const fs = require('fs');
const path = require('path');

const dir = 'notebooks';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.ipynb'));

for (const f of files) {
  const content = fs.readFileSync(path.join(dir, f), 'utf8');
  const nb = JSON.parse(content);
  const cells = nb.cells || [];
  let codeCells = 0;
  let outCells = 0;
  for (const c of cells) {
    if (c.cell_type === 'code') {
      codeCells++;
      if (c.outputs && c.outputs.length > 0) {
        outCells++;
      }
    }
  }
  console.log(`${f}: total cells = ${cells.length}, code cells = ${codeCells}, cells with outputs = ${outCells}`);
}
