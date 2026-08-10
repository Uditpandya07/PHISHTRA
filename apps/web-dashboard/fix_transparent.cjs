const fs = require('fs');
const path = require('path');

function walk(dir) {
    let results = [];
    const list = fs.readdirSync(dir);
    list.forEach(file => {
        file = path.join(dir, file);
        const stat = fs.statSync(file);
        if (stat && stat.isDirectory()) {
            results = results.concat(walk(file));
        } else if (file.endsWith('.tsx')) {
            results.push(file);
        }
    });
    return results;
}

const files = walk('./src');
let changed = 0;
files.forEach(file => {
    let content = fs.readFileSync(file, 'utf8');
    // Replace solid bg-base backgrounds in inline styles with transparent
    // so the aurora-bg underneath becomes visible.
    let newContent = content.replace(/background: 'var\(--bg-base\)'/g, "background: 'transparent'");
    if (content !== newContent) {
        fs.writeFileSync(file, newContent, 'utf8');
        changed++;
        console.log('Fixed transparency in: ' + file);
    }
});
console.log('Updated ' + changed + ' files.');
