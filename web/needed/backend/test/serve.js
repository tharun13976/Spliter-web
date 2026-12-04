// Serves Code.gs from memory on http://localhost:8787 for manual testing (the Android emulator reaches it at http://10.0.2.2:8787/exec).
// Data lives only in this process. Emails the script "sends" stay in memory: GET /debug/code?email=a@b.c and GET /debug/mails?to=a@b.c. Usage: node backend/test/serve.js [port]
const http = require('http');
const { build, codeFor } = require('./harness');
const port = Number(process.argv[2] || 8787);
const b = build(undefined, { url: 'http://localhost:' + port + '/exec' }); // like a deployed script, the tokens carry its own address
http.createServer((req, res) => {
  let body = '';
  req.on('data', d => (body += d));
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*'); // like script.googleusercontent.com, so the PWA spike page works from any origin
    if (req.method === 'GET') {
      // Test helper (not part of the real script): the newest emailed sign-in code for an address, and the emails the script "sent"
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/debug/code') { res.end(JSON.stringify({ code: codeFor(b, (u.searchParams.get('email') || '').toLowerCase()) })); return; }
      if (u.pathname === '/debug/mails') { res.end(JSON.stringify(b.mails.filter(m => !u.searchParams.get('to') || m.to === u.searchParams.get('to').toLowerCase()))); return; }
      res.end(b.ctx.doGet().t); return;
    }
    const out = b.ctx.doPost({ postData: { contents: body } }).t;
    const short = o => JSON.stringify(o).replace(/"(proof|salt|token|session|newProof|oldProof|ticket|code|invite)":"[^"]*"/g, '"$1":"…"').slice(0, 150);
    console.log(short(JSON.parse(body)), '=>', out.slice(0, 120));
    res.end(out);
  });
}).listen(port, '0.0.0.0', () => console.log('Spliter test backend on http://0.0.0.0:' + port));
