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
        } else if (file.endsWith('.tsx') || file.endsWith('.ts') || file.endsWith('.jsx')) {
            results.push(file);
        }
    });
    return results;
}

const files = walk('./src');
let changedCount = 0;

files.forEach(file => {
    let content = fs.readFileSync(file, 'utf8');
    let newContent = content;

    // Replace deep dark backgrounds with the base CSS variable
    newContent = newContent.replace(/: ['"]#02040a['"]/g, ": 'var(--bg-base)'");
    newContent = newContent.replace(/background: ['"]#000['"]/g, "background: 'var(--bg-base)'");
    
    // Replace absolute white text with dynamic text-primary
    newContent = newContent.replace(/color: ['"]#fff['"]/g, "color: 'var(--text-primary)'");
    newContent = newContent.replace(/color: ['"]#ffffff['"]/gi, "color: 'var(--text-primary)'");
    
    // Replace hardcoded black text (usually on primary buttons) with dynamic text-inverse
    newContent = newContent.replace(/color: ['"]#000['"]/g, "color: 'var(--text-inverse)'");
    newContent = newContent.replace(/color: ['"]#000000['"]/g, "color: 'var(--text-inverse)'");

    if (content !== newContent) {
        fs.writeFileSync(file, newContent, 'utf8');
        changedCount++;
        console.log('Updated: ' + file);
    }
});

console.log(`Replaced colors in ${changedCount} files.`);
