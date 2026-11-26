// Usage: node keygen.js [count]   (must use the same secret as renderer.js)
const SECRET = 'change-this-secret-before-you-sell';
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
const hex4 = () => Math.floor(Math.random() * 65536).toString(16).toUpperCase().padStart(4, '0');
for (let i = 0; i < (parseInt(process.argv[2]) || 1); i++) {
  const body = `UH-${hex4()}-${hex4()}-${hex4()}`;
  console.log(body + '-' + cyrb53(SECRET + body).toString(16).toUpperCase().slice(-4).padStart(4, '0'));
}